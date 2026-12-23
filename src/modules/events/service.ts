// Etkinlik değiştirme işlemleri (sunucu). Her fonksiyon, yetkisi önceden
// kontrol edilmiş bir "actor" alır ve yaptığı değişikliği işlem kaydına yazar.

import type { EventRole, EventStatus, Prisma } from "@/generated/prisma/client";
import { audit, auditData } from "@/lib/audit";
import type { EventActor, SystemActor } from "@/lib/authz/permissions";
import { addYears } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { DEFAULT_SCORING_CONFIG } from "@/modules/applications/scoring/types";
import type { CreateEventInput, EventInfoInput, SettingsInput } from "./event.schema";
import { validatePhases, type PhaseRange } from "./phases";
import { slugify } from "./slug";
import { assertTransition, publishBlockers } from "./status";
import { DEFAULT_HOME_LAYOUT, parseHomeLayout, type HomeBlock } from "./theme";

/** Yeni etkinliğin varsayılan öğrenci e-posta alan adı; ayarlardan değiştirilebilir. */
export const DEFAULT_EMAIL_DOMAIN = "ogr.balikesir.edu.tr";

const DEFAULT_THEME = { primaryColor: "#6D28D9", secondaryColor: "#F59E0B", fontFamily: "Inter" };

function infoData(input: EventInfoInput) {
  return {
    name: input.name,
    year: input.year,
    description: input.description,
    location: input.location,
    contactEmail: input.contactEmail || null,
    rules: input.rules,
  };
}

/**
 * Yeni etkinlik. "Önceki etkinlikten kopyala" seçilirse ayarlar, takvim (yıl farkı kadar
 * kaydırılarak), aktif tema, sponsorlar ve SSS kopyalanır. Başvurular, kullanıcılar ve
 * puanlar kopyalanmaz.
 */
export async function createEvent(actor: SystemActor, input: CreateEventInput): Promise<{ slug: string }> {
  const slug = input.slug || slugify(`${input.name} ${input.year}`);
  if (await prisma.event.findUnique({ where: { slug }, select: { id: true } })) {
    throw new ValidationError("Bu adres başka bir etkinlikte kullanılıyor.", {
      slug: ["Bu adres başka bir etkinlikte kullanılıyor."],
    });
  }

  const source = input.copyFromId
    ? await prisma.event.findUnique({
        where: { id: input.copyFromId },
        include: {
          settings: true,
          phases: true,
          activeTheme: true,
          sponsors: true,
          faqs: true,
          formFields: { where: { isActive: true } },
        },
      })
    : null;
  if (input.copyFromId && !source) throw new NotFoundError("Kopyalanacak etkinlik bulunamadı.");

  const yearShift = source ? input.year - source.year : 0;

  const event = await prisma.$transaction(async (tx) => {
    const created = await tx.event.create({
      data: { ...infoData(input), slug, status: "DRAFT", copiedFromId: source?.id ?? null },
    });

    const s = source?.settings;
    await tx.eventSettings.create({
      data: s
        ? {
            eventId: created.id,
            allowedEmailDomain: s.allowedEmailDomain,
            programmerQuota: s.programmerQuota,
            designerQuota: s.designerQuota,
            reserveCount: s.reserveCount,
            priorityGrades: s.priorityGrades,
            gradeBonus: s.gradeBonus,
            previouslyRejectedBonus: s.previouslyRejectedBonus,
            disagreementThreshold: s.disagreementThreshold,
            inviteResponseDays: s.inviteResponseDays,
            attendanceThreshold: s.attendanceThreshold,
            lateAfterMinutes: s.lateAfterMinutes,
            checkInBeforeMinutes: s.checkInBeforeMinutes,
            checkInAfterMinutes: s.checkInAfterMinutes,
            teamCount: s.teamCount,
            programmersPerTeam: s.programmersPerTeam,
            designersPerTeam: s.designersPerTeam,
            scoringWeights: s.scoringWeights as Prisma.InputJsonValue,
          }
        : {
            eventId: created.id,
            allowedEmailDomain: DEFAULT_EMAIL_DOMAIN,
            scoringWeights: DEFAULT_SCORING_CONFIG.weights,
          },
    });

    if (source) {
      for (const p of source.phases) {
        await tx.eventPhase.create({
          data: {
            eventId: created.id,
            type: p.type,
            startsAt: addYears(p.startsAt, yearShift),
            endsAt: addYears(p.endsAt, yearShift),
          },
        });
      }
      for (const sp of source.sponsors) {
        await tx.eventSponsor.create({
          data: { eventId: created.id, name: sp.name, url: sp.url, tier: sp.tier, order: sp.order },
        });
      }
      for (const field of source.formFields) {
        await tx.applicationFormField.create({
          data: {
            eventId: created.id,
            label: field.label,
            type: field.type,
            required: field.required,
            options: field.options,
            order: field.order,
          },
        });
      }
      for (const f of source.faqs) {
        await tx.eventFaq.create({
          data: { eventId: created.id, question: f.question, answer: f.answer, order: f.order },
        });
      }
    }

    const t = source?.activeTheme;
    const theme = await tx.eventTheme.create({
      data: {
        eventId: created.id,
        version: 1,
        primaryColor: t?.primaryColor ?? DEFAULT_THEME.primaryColor,
        secondaryColor: t?.secondaryColor ?? DEFAULT_THEME.secondaryColor,
        fontFamily: t?.fontFamily ?? DEFAULT_THEME.fontFamily,
        homeLayout: t ? parseHomeLayout(t.homeLayout) : DEFAULT_HOME_LAYOUT,
        logoFileId: t?.logoFileId ?? null,
        coverFileId: t?.coverFileId ?? null,
        backgroundFileId: t?.backgroundFileId ?? null,
        createdById: actor.userId,
        publishedAt: new Date(),
      },
    });
    await tx.event.update({ where: { id: created.id }, data: { activeThemeId: theme.id } });

    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: created.id,
        action: source ? "event.copied" : "event.created",
        entityType: "Event",
        entityId: created.id,
        after: { slug, name: input.name, copiedFrom: source?.slug ?? null },
      }),
    });
    return created;
  });

  return { slug: event.slug };
}

export async function updateEventInfo(actor: EventActor, input: EventInfoInput): Promise<void> {
  const before = await prisma.event.findUniqueOrThrow({ where: { id: actor.eventId } });
  const data = infoData(input);
  await prisma.event.update({ where: { id: actor.eventId }, data });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.updated",
    entityType: "Event",
    entityId: actor.eventId,
    before: { name: before.name, year: before.year, location: before.location, contactEmail: before.contactEmail },
    after: data,
  });
}

export async function changeEventStatus(actor: EventActor, to: EventStatus): Promise<void> {
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: actor.eventId },
    include: { settings: { select: { eventId: true } }, phases: { select: { type: true } } },
  });
  assertTransition(event.status, to, { isSystemAdmin: actor.isSystemAdmin });

  if (to === "PUBLISHED") {
    const blockers = publishBlockers({
      hasSettings: Boolean(event.settings),
      phaseTypes: event.phases.map((p) => p.type),
      hasActiveTheme: Boolean(event.activeThemeId),
    });
    if (blockers.length > 0) throw new ValidationError(`Etkinlik yayınlanamaz: ${blockers.join(" ")}`);
  }

  // Koşullu güncelleme: iki kişi aynı anda durum değiştirirse yalnızca biri başarılı olur.
  const result = await prisma.event.updateMany({
    where: { id: event.id, status: event.status },
    data: {
      status: to,
      archivedAt: to === "ARCHIVED" ? new Date() : event.status === "ARCHIVED" ? null : event.archivedAt,
    },
  });
  if (result.count !== 1) throw new ConflictError("Etkinliğin durumu bu sırada değişti. Sayfayı yenileyin.");

  await audit({
    actorId: actor.userId,
    eventId: event.id,
    action: "event.status_changed",
    entityType: "Event",
    entityId: event.id,
    before: { status: event.status },
    after: { status: to },
  });
}

export async function updateSettings(actor: EventActor, input: SettingsInput): Promise<void> {
  const { attendancePercent, ...rest } = input;
  const data = { ...rest, attendanceThreshold: attendancePercent / 100 };
  const before = await prisma.eventSettings.findUnique({ where: { eventId: actor.eventId } });
  await prisma.eventSettings.upsert({
    where: { eventId: actor.eventId },
    update: data,
    create: { eventId: actor.eventId, ...data, scoringWeights: DEFAULT_SCORING_CONFIG.weights },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.settings_updated",
    entityType: "EventSettings",
    entityId: actor.eventId,
    before,
    after: data,
  });
}

export async function updatePhases(actor: EventActor, phases: PhaseRange[]): Promise<void> {
  const errors = validatePhases(phases);
  if (Object.keys(errors).length > 0) throw new ValidationError("Takvimde hatalar var.", errors);

  await prisma.$transaction(async (tx) => {
    for (const p of phases) {
      await tx.eventPhase.upsert({
        where: { eventId_type: { eventId: actor.eventId, type: p.type } },
        update: { startsAt: p.startsAt, endsAt: p.endsAt },
        create: { eventId: actor.eventId, type: p.type, startsAt: p.startsAt, endsAt: p.endsAt },
      });
    }
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "event.phases_updated",
        entityType: "Event",
        entityId: actor.eventId,
        after: phases,
      }),
    });
  });
}

export async function assignRole(actor: EventActor, email: string, role: EventRole): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, isActive: true } });
  if (!user || !user.isActive) {
    throw new ValidationError("Bu e-postayla kayıtlı aktif bir kullanıcı yok.", {
      email: ["Bu e-postayla kayıtlı aktif bir kullanıcı yok."],
    });
  }
  const existing = await prisma.eventRoleAssignment.findUnique({
    where: { eventId_userId_role: { eventId: actor.eventId, userId: user.id, role } },
  });
  if (existing) throw new ConflictError("Bu kişi bu etkinlikte zaten bu role sahip.");

  const created = await prisma.eventRoleAssignment.create({
    data: { eventId: actor.eventId, userId: user.id, role, createdById: actor.userId },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.role_assigned",
    entityType: "EventRoleAssignment",
    entityId: created.id,
    after: { userId: user.id, role },
  });
}

export async function removeRole(actor: EventActor, assignmentId: string): Promise<void> {
  // Atama bu etkinliğe ait değilse "bulunamadı" denir (başka etkinliğin kaydına erişim engellenir).
  const assignment = await prisma.eventRoleAssignment.findFirst({
    where: { id: assignmentId, eventId: actor.eventId },
  });
  if (!assignment) throw new NotFoundError("Rol ataması bulunamadı.");

  if (assignment.role === "ORGANIZER") {
    const organizers = await prisma.eventRoleAssignment.count({
      where: { eventId: actor.eventId, role: "ORGANIZER" },
    });
    if (organizers <= 1) throw new ConflictError("Etkinliğin son organizatörü kaldırılamaz.");
  }

  await prisma.eventRoleAssignment.delete({ where: { id: assignment.id } });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.role_removed",
    entityType: "EventRoleAssignment",
    entityId: assignment.id,
    before: { userId: assignment.userId, role: assignment.role },
  });
}

/** Tema her kaydedişte yeni sürüm olarak eklenir; eski sürümler silinmez. */
export async function saveTheme(
  actor: EventActor,
  input: { primaryColor: string; secondaryColor: string; fontFamily: string; homeLayout: HomeBlock[]; publish: boolean },
): Promise<{ version: number }> {
  return prisma.$transaction(async (tx) => {
    const latest = await tx.eventTheme.findFirst({
      where: { eventId: actor.eventId },
      orderBy: { version: "desc" },
    });
    const version = (latest?.version ?? 0) + 1;
    const theme = await tx.eventTheme.create({
      data: {
        eventId: actor.eventId,
        version,
        primaryColor: input.primaryColor,
        secondaryColor: input.secondaryColor,
        fontFamily: input.fontFamily,
        homeLayout: input.homeLayout,
        // Görseller (logo, kapak, arka plan) bir önceki sürümden aynen taşınır.
        logoFileId: latest?.logoFileId ?? null,
        coverFileId: latest?.coverFileId ?? null,
        backgroundFileId: latest?.backgroundFileId ?? null,
        createdById: actor.userId,
        publishedAt: input.publish ? new Date() : null,
      },
    });
    if (input.publish) {
      await tx.event.update({ where: { id: actor.eventId }, data: { activeThemeId: theme.id } });
    }
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: input.publish ? "event.theme_published" : "event.theme_saved",
        entityType: "EventTheme",
        entityId: theme.id,
        after: { version, ...input },
      }),
    });
    return { version };
  });
}

/** Daha önce kaydedilmiş bir sürümü (taslak ya da eski sürüm) yayına alır. */
export async function publishThemeVersion(actor: EventActor, themeId: string): Promise<void> {
  const theme = await prisma.eventTheme.findFirst({ where: { id: themeId, eventId: actor.eventId } });
  if (!theme) throw new NotFoundError("Tema sürümü bulunamadı.");
  await prisma.$transaction([
    prisma.eventTheme.update({ where: { id: theme.id }, data: { publishedAt: theme.publishedAt ?? new Date() } }),
    prisma.event.update({ where: { id: actor.eventId }, data: { activeThemeId: theme.id } }),
  ]);
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.theme_published",
    entityType: "EventTheme",
    entityId: theme.id,
    after: { version: theme.version },
  });
}

export async function addSponsor(actor: EventActor, input: { name: string; url: string; tier: string }) {
  const order = await prisma.eventSponsor.count({ where: { eventId: actor.eventId } });
  const sponsor = await prisma.eventSponsor.create({
    data: { eventId: actor.eventId, name: input.name, url: input.url || null, tier: input.tier, order },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.sponsor_added",
    entityType: "EventSponsor",
    entityId: sponsor.id,
    after: input,
  });
}

export async function removeSponsor(actor: EventActor, sponsorId: string) {
  const result = await prisma.eventSponsor.deleteMany({ where: { id: sponsorId, eventId: actor.eventId } });
  if (result.count === 0) throw new NotFoundError("Sponsor bulunamadı.");
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.sponsor_removed",
    entityType: "EventSponsor",
    entityId: sponsorId,
  });
}

export async function addFaq(actor: EventActor, input: { question: string; answer: string }) {
  const order = await prisma.eventFaq.count({ where: { eventId: actor.eventId } });
  const faq = await prisma.eventFaq.create({ data: { eventId: actor.eventId, ...input, order } });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.faq_added",
    entityType: "EventFaq",
    entityId: faq.id,
    after: input,
  });
}

export async function removeFaq(actor: EventActor, faqId: string) {
  const result = await prisma.eventFaq.deleteMany({ where: { id: faqId, eventId: actor.eventId } });
  if (result.count === 0) throw new NotFoundError("Soru bulunamadı.");
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "event.faq_removed",
    entityType: "EventFaq",
    entityId: faqId,
  });
}
