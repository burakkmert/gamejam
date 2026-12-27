// Kabul, yedek, ret ve katılım onayı (sunucu).
//
// Kabul testi 02 — kontenjan koruması: kabul işlemi transaction içinde etkinlik ayarları
// satırını kilitler (SELECT ... FOR UPDATE) ve dolu yerleri ondan sonra sayar. İki organizatör
// aynı anda son yeri verirse ikinci işlem birincinin bitmesini bekler, sonra kontenjanı dolu bulur.
//
// Kabul testi 05 — davet bağlantısı tek kullanımlıktır: cevap verilince token özeti silinir.
//
// Kişisel e-postayla açılmış hesabın başvurusu, organizatör öğrenciliği doğrulamadan kabul edilemez, asil ya da
// yedek yapılamaz. Kural burada, her kararın geçtiği applyDecision içinde uygulanır (arayüz atlansa da geçerli).

import type { ApplicationCategory, ApplicationStatus, Prisma } from "@/generated/prisma/client";
import { auditData } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { emailData } from "@/lib/mail/queue";
import { needsStudentCheck, STUDENT_NOT_VERIFIED, studentCheckBlocksDecision } from "@/modules/accounts/personal-email-rules";
import { loadEvaluation } from "./evaluation";
import { inviteDeadline, planSelection, requiresReason, type PlannedDecision } from "./selection";

type Tx = Prisma.TransactionClient;

export const QUOTA_FULL = "Bu kategoride kontenjan dolu. Önce bir adayın kabulünü geri alın ya da kontenjanı artırın.";

function quotaFor(settings: { programmerQuota: number; designerQuota: number }, category: ApplicationCategory) {
  return category === "PROGRAMMER" ? settings.programmerQuota : settings.designerQuota;
}

/** Etkinliğin ayar satırını kilitler; aynı etkinlikteki diğer kabul işlemleri sırayla bekler. */
async function lockEventSettings(tx: Tx, eventId: string) {
  await tx.$queryRaw`SELECT "eventId" FROM "EventSettings" WHERE "eventId" = ${eventId} FOR UPDATE`;
  return tx.eventSettings.findUniqueOrThrow({ where: { eventId } });
}

function decisionMail(kind: "accepted" | "reserve" | "rejected", p: { to: string; name: string; eventName: string; link?: string; deadline?: Date }) {
  const texts = {
    accepted: {
      subject: `${p.eventName}: kabul edildiniz`,
      body: `Tebrikler! ${p.eventName} etkinliğine kabul edildiniz. Katılımınızı ${p.deadline ? formatDateTime(p.deadline) : ""} tarihine kadar onaylamanız gerekiyor; onaylanmayan yer yedek adaya verilir.`,
    },
    reserve: {
      subject: `${p.eventName}: yedek listedesiniz`,
      body: `${p.eventName} için yedek listedesiniz. Bir yer boşalırsa size e-postayla haber verilecek.`,
    },
    rejected: {
      subject: `${p.eventName}: başvuru sonucu`,
      body: `${p.eventName} için yaptığınız başvuru bu dönem kabul edilmedi. İlginiz için teşekkür ederiz; sonraki etkinliklerde başvurunuz öncelikli değerlendirilir.`,
    },
  }[kind];
  return {
    kind: `application.${kind}`,
    to: p.to,
    subject: texts.subject,
    text: [`Merhaba ${p.name},`, "", texts.body, ...(p.link ? ["", `Cevabınızı buradan verin: ${p.link}`] : [])].join("\n"),
  };
}

interface DecisionContext {
  actorId: string | null;
  appUrl: string;
  reason?: string | null;
  reserveRank?: number | null;
}

/**
 * Tek bir başvuruya karar uygular (transaction içinde). Kabulde kontenjan kilitli olarak kontrol
 * edilir, davet token'ı üretilir ve e-posta kuyruğa eklenir.
 */
async function applyDecision(tx: Tx, applicationId: string, decision: PlannedDecision, ctx: DecisionContext) {
  const application = await tx.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { event: { select: { id: true, name: true } }, user: { select: { email: true, schoolEmail: true } } },
  });
  const settings = await lockEventSettings(tx, application.eventId);
  if (studentCheckBlocksDecision(decision, needsStudentCheck(application.user, application))) {
    throw new ConflictError(STUDENT_NOT_VERIFIED);
  }
  const now = new Date();
  const allowedFrom: ApplicationStatus[] = ["SUBMITTED", "RESERVE"];
  if (decision !== "ACCEPT") allowedFrom.push("ACCEPTED");
  if (!allowedFrom.includes(application.status)) {
    throw new ConflictError("Bu başvurunun durumu bu karar için uygun değil (aday zaten cevap vermiş olabilir).");
  }

  let data: Prisma.ApplicationUncheckedUpdateInput;
  let mail: ReturnType<typeof decisionMail>;
  const base = { to: application.user.email, name: application.fullName, eventName: application.event.name };

  if (decision === "ACCEPT") {
    const occupied = await tx.application.count({
      where: { eventId: application.eventId, category: application.category, status: { in: ["ACCEPTED", "CONFIRMED"] } },
    });
    if (occupied >= quotaFor(settings, application.category)) throw new ConflictError(QUOTA_FULL);

    const token = generateToken();
    const deadline = inviteDeadline(now, settings.inviteResponseDays);
    data = {
      status: "ACCEPTED",
      selectionRank: null,
      invitedAt: now,
      inviteExpiresAt: deadline,
      inviteTokenHash: hashToken(token),
    };
    mail = decisionMail("accepted", { ...base, deadline, link: `${ctx.appUrl}/davet?token=${encodeURIComponent(token)}` });
  } else if (decision === "RESERVE") {
    data = { status: "RESERVE", selectionRank: ctx.reserveRank ?? null, inviteTokenHash: null, inviteExpiresAt: null };
    mail = decisionMail("reserve", base);
  } else {
    data = { status: "REJECTED", selectionRank: null, inviteTokenHash: null, inviteExpiresAt: null };
    mail = decisionMail("rejected", base);
  }

  // Koşullu güncelleme: bu sırada başka bir işlem durumu (ya da öğrenci onayını) değiştirdiyse hiçbir şey yazılmaz.
  const updated = await tx.application.updateMany({
    where: { id: application.id, status: application.status, studentVerifiedAt: application.studentVerifiedAt },
    data: { ...data, decidedAt: now, decidedById: ctx.actorId, decisionReason: ctx.reason ?? null } as Prisma.ApplicationUncheckedUpdateManyInput,
  });
  if (updated.count !== 1) throw new ConflictError("Başvuru bu sırada başka biri tarafından güncellendi. Sayfayı yenileyin.");

  // Kabul e-postasındaki onay bağlantısı son onay gününe kadar geçerlidir; sonra gönderilmez.
  await tx.emailMessage.create({
    data: emailData({ ...mail, eventId: application.eventId, expiresAt: (data as { inviteExpiresAt?: Date | null }).inviteExpiresAt ?? null }),
  });
  await tx.auditLog.create({
    data: auditData({
      actorId: ctx.actorId,
      eventId: application.eventId,
      action: `application.${decision.toLowerCase()}`,
      entityType: "Application",
      entityId: application.id,
      before: { status: application.status },
      after: { status: data.status, reason: ctx.reason ?? null },
    }),
  });
}

/** Sıralamaya göre bütün kararları uygular. Her karar ayrı transaction'dır; biri başarısız olursa diğerleri etkilenmez. */
export async function applyRankingResults(actor: EventActor, appUrl: string) {
  const { settings, rows } = await loadEvaluation(actor.eventId);
  const plan = planSelection(
    rows.map((r) => ({ ...r.score, status: r.application.status, studentCheckPending: r.studentCheckPending })),
    {
      PROGRAMMER: { main: settings.programmerQuota, reserve: settings.reserveCount },
      DESIGNER: { main: settings.designerQuota, reserve: settings.reserveCount },
    },
  );
  const summary = { accepted: 0, reserve: 0, rejected: 0, failed: [] as string[] };
  for (const item of plan) {
    try {
      await prisma.$transaction((tx) =>
        applyDecision(tx, item.applicationId, item.decision, { actorId: actor.userId, appUrl, reserveRank: item.reserveRank }),
      );
      if (item.decision === "ACCEPT") summary.accepted++;
      else if (item.decision === "RESERVE") summary.reserve++;
      else summary.rejected++;
    } catch (err) {
      summary.failed.push(err instanceof Error ? err.message : String(err));
    }
  }
  return summary;
}

/** Sıralama dışı (elle) karar. Planla aynı değilse gerekçe zorunludur. */
export async function manualDecision(
  actor: EventActor,
  applicationId: string,
  decision: PlannedDecision,
  reason: string,
  appUrl: string,
) {
  const { settings, rows } = await loadEvaluation(actor.eventId);
  const row = rows.find((r) => r.application.id === applicationId);
  if (!row) throw new NotFoundError("Başvuru bulunamadı.");
  const plan = planSelection(
    rows.map((r) => ({ ...r.score, status: r.application.status, studentCheckPending: r.studentCheckPending })),
    {
      PROGRAMMER: { main: settings.programmerQuota, reserve: settings.reserveCount },
      DESIGNER: { main: settings.designerQuota, reserve: settings.reserveCount },
    },
  );
  const planned = plan.find((p) => p.applicationId === applicationId);
  if (requiresReason(decision, planned?.decision) && reason.trim().length < 10) {
    throw new ValidationError("Bu karar puan sıralamasından farklı; gerekçe yazmanız zorunlu.", {
      reason: ["En az 10 karakterlik bir gerekçe yazın."],
    });
  }
  const lastReserveRank = Math.max(0, ...rows.map((r) => r.application.selectionRank ?? 0));
  await prisma.$transaction((tx) =>
    applyDecision(tx, applicationId, decision, {
      actorId: actor.userId,
      appUrl,
      reason: reason.trim() || null,
      reserveRank: decision === "RESERVE" ? (planned?.reserveRank ?? lastReserveRank + 1) : null,
    }),
  );
}

/**
 * Organizatör transkripti inceledi, öğrencilik doğrulanamadı: başvuru reddedilir (ret e-postası gider) ve
 * ayrı bir denetim kaydı yazılır. Yalnızca öğrenciliği doğrulanmayı bekleyen başvuruda kullanılır.
 */
export async function rejectStudent(actor: EventActor, applicationId: string, appUrl: string): Promise<void> {
  const application = await prisma.application.findFirst({
    where: { id: applicationId, eventId: actor.eventId },
    include: { user: { select: { schoolEmail: true } } },
  });
  if (!application) throw new NotFoundError("Başvuru bulunamadı.");
  if (!needsStudentCheck(application.user, application) || application.status !== "SUBMITTED") {
    throw new ConflictError("Bu başvuruda doğrulanmayı bekleyen bir öğrencilik yok (öğrencilik doğrulanmış ya da başvuru karara bağlanmış).");
  }
  await prisma.$transaction(async (tx) => {
    await applyDecision(tx, applicationId, "REJECT", { actorId: actor.userId, appUrl, reason: "Öğrencilik doğrulanamadı (transkript incelendi)." });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "application.student_rejected",
        entityType: "Application",
        entityId: applicationId,
        after: { personalEmailAccount: true },
      }),
    });
  });
}

export const INVALID_INVITE = "Davet bağlantısı geçersiz, daha önce kullanılmış ya da süresi dolmuş.";

export const INVITE_ACCEPTED_MESSAGE = "Katılımınız onaylandı. Etkinlikte görüşmek üzere! Panelinizden programı takip edebilirsiniz.";
export const INVITE_DECLINED_MESSAGE = "Cevabınız kaydedildi. Yeriniz yedek listedeki adaya verilecek.";

/** Cevaplanmış davetin bağlantısı yeniden açılınca ya da ikinci kez cevap gönderilince. */
export function alreadyAnsweredMessage(eventName: string, accepted: boolean): string {
  return accepted
    ? `Bu davet zaten cevaplandı: ${eventName} etkinliğine katılımınızı onayladınız. Cevap değiştirilemez.`
    : `Bu davet zaten cevaplandı: ${eventName} etkinliğine katılamayacağınızı bildirdiniz. Cevap değiştirilemez.`;
}

export type InvitationView =
  | { state: "open"; eventName: string; expiresAt: Date | null }
  | { state: "answered"; eventName: string; accepted: boolean }
  | { state: "invalid" };

/**
 * Davet sayfası için bağlantının durumu. Cevap verildikten sonra token'ın özeti saklanır (yalnızca
 * "zaten cevaplandı" diyebilmek için); başvuru artık ACCEPTED olmadığından bağlantı ikinci cevabı kabul etmez.
 */
export async function findInvitation(token: string): Promise<InvitationView> {
  const application = await prisma.application.findUnique({
    where: { inviteTokenHash: hashToken(token) },
    select: { status: true, inviteExpiresAt: true, event: { select: { name: true } } },
  });
  if (!application) return { state: "invalid" };
  if (application.status === "CONFIRMED" || application.status === "DECLINED") {
    return { state: "answered", eventName: application.event.name, accepted: application.status === "CONFIRMED" };
  }
  if (application.status !== "ACCEPTED") return { state: "invalid" };
  if (application.inviteExpiresAt && application.inviteExpiresAt < new Date()) return { state: "invalid" };
  return { state: "open", eventName: application.event.name, expiresAt: application.inviteExpiresAt };
}

/**
 * Öğrencinin katılım cevabı. Tek kullanım: yalnızca ACCEPTED (cevap bekleyen) başvuru cevaplanabilir; cevaptan sonra
 * aynı bağlantıyla gelen ikinci cevap "zaten cevaplandı" hatasıyla reddedilir ve hiçbir şey değişmez.
 */
export async function respondToInvitation(token: string, accept: boolean, appUrl: string): Promise<void> {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const application = await tx.application.findUnique({
      where: { inviteTokenHash: hashToken(token) },
      include: { event: { select: { name: true } } },
    });
    if (!application) return null;
    if (application.status === "CONFIRMED" || application.status === "DECLINED") {
      throw new ConflictError(alreadyAnsweredMessage(application.event.name, application.status === "CONFIRMED"));
    }
    // Özet silinmez: bağlantı yeniden açılınca "zaten cevaplandı" yazabilmek için. Durum ACCEPTED'dan çıktığı için
    // aynı bağlantı ikinci cevabı kabul etmez (eşzamanlı iki cevaptan yalnızca biri bu koşulu geçer).
    const updated = await tx.application.updateMany({
      where: { id: application.id, status: "ACCEPTED", inviteTokenHash: application.inviteTokenHash, inviteExpiresAt: { gt: now } },
      data: { status: accept ? "CONFIRMED" : "DECLINED", respondedAt: now },
    });
    if (updated.count !== 1) {
      const current = await tx.application.findUniqueOrThrow({ where: { id: application.id }, select: { status: true } });
      if (current.status === "CONFIRMED" || current.status === "DECLINED") {
        throw new ConflictError(alreadyAnsweredMessage(application.event.name, current.status === "CONFIRMED"));
      }
      return null;
    }
    if (accept) {
      await tx.eventRoleAssignment.upsert({
        where: { eventId_userId_role: { eventId: application.eventId, userId: application.userId, role: "PARTICIPANT" } },
        update: {},
        create: { eventId: application.eventId, userId: application.userId, role: "PARTICIPANT" },
      });
    }
    await tx.auditLog.create({
      data: auditData({
        actorId: application.userId,
        eventId: application.eventId,
        action: accept ? "application.confirmed" : "application.declined",
        entityType: "Application",
        entityId: application.id,
      }),
    });
    return application;
  });
  if (!result) throw new ValidationError(INVALID_INVITE);
  // Katılmayan adayın yeri sıradaki yedeğe verilir.
  if (!accept) await inviteNextReserve(result.eventId, result.category, appUrl);
}

/** Yedek listesinden sıradaki adayı davet eder. Kontenjan doluysa ya da yedek yoksa bir şey yapmaz. */
export async function inviteNextReserve(eventId: string, category: ApplicationCategory, appUrl: string): Promise<boolean> {
  // Zamanlanmış iş üst üste çalışırsa iki çalıştırma aynı yedeği seçebilir; biri kazanır, diğeri
  // çakışma alır ve sıradaki yedeği dener. Böylece boşalan yer davetsiz kalmaz, kimse iki kez davet edilmez.
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = await prisma.application.findFirst({
      // Öğrenciliği doğrulanmayı bekleyen başvuru yedekte olamaz; yine de kural gereği atlanır.
      where: { eventId, category, status: "RESERVE", OR: [{ studentVerifiedAt: { not: null } }, { user: { schoolEmail: null } }] },
      orderBy: [{ selectionRank: { sort: "asc", nulls: "last" } }, { submittedAt: "asc" }],
    });
    if (!next) return false;
    try {
      await prisma.$transaction((tx) => applyDecision(tx, next.id, "ACCEPT", { actorId: null, appUrl, reason: "Boşalan yere yedekten otomatik davet" }));
      return true;
    } catch (err) {
      if (!(err instanceof ConflictError)) throw err;
      if (err.message === QUOTA_FULL) return false;
    }
  }
  return false;
}

/** Zamanlanmış iş: onay süresi dolan davetleri EXPIRED yapar ve yerine yedek çağırır. */
export async function expireInvitations(appUrl: string, now: Date = new Date()): Promise<{ expired: number; invited: number }> {
  const due = await prisma.application.findMany({
    where: { status: "ACCEPTED", inviteExpiresAt: { lt: now } },
    select: { id: true, eventId: true, category: true },
  });
  let expired = 0;
  let invited = 0;
  for (const a of due) {
    const updated = await prisma.application.updateMany({
      where: { id: a.id, status: "ACCEPTED", inviteExpiresAt: { lt: now } },
      data: { status: "EXPIRED", inviteTokenHash: null },
    });
    if (updated.count !== 1) continue;
    expired++;
    await prisma.auditLog.create({
      data: auditData({ actorId: null, eventId: a.eventId, action: "application.expired", entityType: "Application", entityId: a.id }),
    });
    if (await inviteNextReserve(a.eventId, a.category, appUrl)) invited++;
  }
  return { expired, invited };
}
