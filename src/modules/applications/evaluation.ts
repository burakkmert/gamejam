// Aday değerlendirme (sunucu): puanlar, sıralama, organizatör puanları, GitHub önbelleği.

import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { computeApplicantScore, type ApplicantInput, type GithubStatus } from "./scoring/application-score";
import { fetchGithubProfile, parseGithubUsername } from "./scoring/github-client";
import { scoreGithub } from "./scoring/github-score";
import { dictionaryFromSettings, scoringConfigFromSettings, wasPreviouslyRejected, type ReviewInput } from "./selection";

/** Önbellekteki GitHub özeti bu süreden eskiyse yeniden çekilir. */
export const GITHUB_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function githubUsernameOf(githubUrl: string | null): string | null {
  return githubUrl ? (parseGithubUsername(githubUrl)?.toLowerCase() ?? null) : null;
}

/**
 * GitHub özetini çeker ve önbelleğe yazar. GitHub'a ulaşılamazsa hata fırlatmaz;
 * önbellekte "unavailable" olarak kalır ve aday puanında GitHub "bekliyor" görünür (kabul testi 21).
 */
export async function refreshGithubProfile(username: string, eventId?: string): Promise<void> {
  const settings = eventId
    ? await prisma.eventSettings.findUnique({ where: { eventId }, select: { gameKeywords: true } })
    : null;
  const result = await fetchGithubProfile(username, { token: process.env.GITHUB_TOKEN || undefined });
  const key = username.toLowerCase();
  const data =
    result.status === "ok"
      ? (() => {
          const breakdown = scoreGithub(result.data, dictionaryFromSettings(settings?.gameKeywords));
          return {
            status: "ok",
            score: Math.round(breakdown.total),
            breakdown: breakdown as unknown as Prisma.InputJsonValue,
            error: null,
          };
        })()
      : { status: result.status, score: null, error: result.status === "unavailable" ? result.reason : null };
  await prisma.githubProfile.upsert({
    where: { username: key },
    update: { ...data, fetchedAt: new Date() },
    create: { username: key, ...data },
  });
}

/** Cevabı geciktirmeden, eksik ya da eskimiş GitHub özetlerini arka planda yeniler. */
export function refreshGithubAfterResponse(usernames: string[], eventId: string): void {
  if (usernames.length === 0) return;
  after(async () => {
    const fresh = await prisma.githubProfile.findMany({
      where: { username: { in: usernames }, status: { not: "unavailable" }, fetchedAt: { gt: new Date(Date.now() - GITHUB_CACHE_TTL_MS) } },
      select: { username: true },
    });
    const skip = new Set(fresh.map((f) => f.username));
    for (const username of usernames.filter((u) => !skip.has(u)).slice(0, 20)) {
      try {
        await refreshGithubProfile(username, eventId);
      } catch (err) {
        console.error("GitHub özeti alınamadı:", username, err);
      }
    }
  });
}

/** Bir etkinliğin bütün başvurularını puanlarıyla birlikte yükler. */
export async function loadEvaluation(eventId: string) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { settings: true } });
  if (!event.settings) throw new NotFoundError("Etkinlik ayarları bulunamadı.");
  const config = scoringConfigFromSettings(event.settings);

  const applications = await prisma.application.findMany({
    where: { eventId },
    include: {
      faculty: { select: { name: true } },
      department: { select: { name: true } },
      reviews: { include: { reviewer: { select: { id: true, name: true } } } },
    },
    orderBy: { submittedAt: "asc" },
  });

  const usernames = [...new Set(applications.map((a) => githubUsernameOf(a.githubUrl)).filter((u): u is string => Boolean(u)))];
  const [github, history] = await Promise.all([
    prisma.githubProfile.findMany({ where: { username: { in: usernames } } }),
    prisma.application.findMany({
      where: { studentNumber: { in: applications.map((a) => a.studentNumber) }, eventId: { not: eventId } },
      select: { studentNumber: true, status: true, event: { select: { year: true } } },
    }),
  ]);
  const githubByUser = new Map(github.map((g) => [g.username, g]));
  const historyFlat = history.map((h) => ({ studentNumber: h.studentNumber, status: h.status, year: h.event.year }));

  const rows = applications.map((a) => {
    const username = githubUsernameOf(a.githubUrl);
    const cached = username ? githubByUser.get(username) : undefined;
    const githubStatus: GithubStatus = !username
      ? { status: "none" }
      : cached?.status === "ok" && cached.score !== null
        ? { status: "scored", score: cached.score }
        : cached?.status === "not_found"
          ? { status: "none" }
          : { status: "pending" };

    const previouslyRejected = wasPreviouslyRejected(a.studentNumber, event.year, historyFlat);
    const input: ApplicantInput = {
      applicationId: a.id,
      category: a.category,
      gpa: Number(a.gpa),
      grade: a.grade,
      previouslyRejected,
      submittedAt: a.submittedAt,
      github: githubStatus,
      reviews: a.reviews.map((r) => ({
        reviewerId: r.reviewerId,
        rubric: { portfolio: r.portfolio, experience: r.experience, tech: r.tech, motivation: r.motivation },
        githubOverride: r.githubOverride,
      })),
    };
    return { application: a, username, github: cached ?? null, previouslyRejected, score: computeApplicantScore(input, config) };
  });

  return { event, settings: event.settings, config, rows, usernames };
}

export type EvaluationRow = Awaited<ReturnType<typeof loadEvaluation>>["rows"][number];

async function findOwnedApplication(actor: EventActor, applicationId: string) {
  // Başka etkinliğin başvurusuna erişim denemesi "bulunamadı" ile karşılanır (IDOR koruması).
  const application = await prisma.application.findFirst({ where: { id: applicationId, eventId: actor.eventId } });
  if (!application) throw new NotFoundError("Başvuru bulunamadı.");
  return application;
}

/** Organizatör yalnızca kendi puanını oluşturur ya da değiştirir. */
export async function saveReview(actor: EventActor, applicationId: string, input: ReviewInput): Promise<void> {
  await findOwnedApplication(actor, applicationId);
  const data = {
    portfolio: input.portfolio,
    experience: input.experience,
    tech: input.tech,
    motivation: input.motivation,
    githubOverride: input.githubOverride,
    githubOverrideReason: input.githubOverride === null ? null : input.githubOverrideReason,
    privateNote: input.privateNote,
  };
  const review = await prisma.applicationReview.upsert({
    where: { applicationId_reviewerId: { applicationId, reviewerId: actor.userId } },
    update: data,
    create: { applicationId, reviewerId: actor.userId, ...data },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "application.reviewed",
    entityType: "ApplicationReview",
    entityId: review.id,
    after: { ...data, privateNote: data.privateNote ? "(not)" : "" },
  });
}

export async function verifyStudent(actor: EventActor, applicationId: string, verified: boolean): Promise<void> {
  await findOwnedApplication(actor, applicationId);
  await prisma.application.update({ where: { id: applicationId }, data: { studentVerifiedAt: verified ? new Date() : null } });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: verified ? "application.student_verified" : "application.student_unverified",
    entityType: "Application",
    entityId: applicationId,
  });
}
