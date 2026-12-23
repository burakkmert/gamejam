// Sertifika şablonları, otomatik tanımlama, PDF üretim kuyruğu, iptal ve doğrulama (sunucu).

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { CertificateType } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { formatDate } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { pageWindow } from "@/lib/pagination";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { isFilled, storeUpload } from "@/lib/storage/files";
import { getObject, putObject } from "@/lib/storage/s3";
import { areResultsVisible } from "@/modules/jury/rules";
import { computeResults, resultsAt } from "@/modules/jury/service";
import { notify, queueTemplatedEmail } from "@/modules/notify/service";
import { attendanceOverview } from "@/modules/trainings/service";
import { renderCertificatePdf } from "./pdf";
import {
  certificateKey,
  CERTIFICATE_TYPE_LABELS,
  DEFAULT_CERTIFICATE_TEXT,
  fillCertificateText,
  formatCertificateNumber,
  participantEligible,
} from "./rules";

const TYPES = Object.keys(CERTIFICATE_TYPE_LABELS) as CertificateType[];
const MAX_ATTEMPTS = 3;

export async function listTemplates(eventId: string) {
  const saved = await prisma.certificateTemplate.findMany({ where: { eventId } });
  return TYPES.map((type) => {
    const t = saved.find((x) => x.type === type);
    return {
      type,
      title: t?.title ?? DEFAULT_CERTIFICATE_TEXT[type].title,
      body: t?.body ?? DEFAULT_CERTIFICATE_TEXT[type].body,
      backgroundFileId: t?.backgroundFileId ?? null,
      signer1Name: t?.signer1Name ?? "",
      signer1Title: t?.signer1Title ?? "",
      signer2Name: t?.signer2Name ?? "",
      signer2Title: t?.signer2Title ?? "",
    };
  });
}

export async function saveTemplate(
  actor: EventActor,
  type: CertificateType,
  input: { title: string; body: string; signer1Name: string; signer1Title: string; signer2Name: string; signer2Title: string },
  background: FormDataEntryValue | null,
) {
  let backgroundFileId: string | undefined;
  if (isFilled(background)) {
    const file = await storeUpload({ file: background, kind: "image", bucket: "PRIVATE", field: "background", uploadedById: actor.userId, eventId: actor.eventId });
    if (file.mimeType === "image/webp") throw new ValidationError("Arka plan PNG ya da JPG olmalı.", { background: ["PNG ya da JPG seçin."] });
    backgroundFileId = file.id;
  }
  await prisma.certificateTemplate.upsert({
    where: { eventId_type: { eventId: actor.eventId, type } },
    update: { ...input, ...(backgroundFileId ? { backgroundFileId } : {}) },
    create: { eventId: actor.eventId, type, ...input, backgroundFileId },
  });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "certificates.template_saved", entityType: "CertificateTemplate", entityId: type, after: input });
}

export async function setRequiresSubmission(actor: EventActor, value: boolean) {
  await prisma.eventSettings.update({ where: { eventId: actor.eventId }, data: { certificateRequiresSubmission: value } });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "certificates.settings_saved", entityType: "EventSettings", entityId: actor.eventId, after: { certificateRequiresSubmission: value } });
}

function newNumber(year: number) {
  return formatCertificateNumber(year, randomBytes(8));
}

/**
 * Koşulları sağlayanlara belge tanımlar (PDF'ler kuyrukta üretilir). Aynı belge iki kez tanımlanmaz.
 * - Katılımcı: devam eşiği + (ayara göre) takımının oyun teslimi.
 * - Eğitmen / yardımcı eğitmen: en az bir oturumda görev.
 * - Jüri: en az bir onaylanmış değerlendirme.
 * - Ödül: sonuçlar açıklandıktan sonra, kazanan oyunun takım üyeleri.
 */
export async function defineCertificates(actor: EventActor): Promise<{ created: number; awardsSkipped: boolean }> {
  const eventId = actor.eventId;
  const [event, settings, { rows }, staff, jurors, gamesWithVersions, announceAt] = await Promise.all([
    prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { year: true } }),
    prisma.eventSettings.findUnique({ where: { eventId }, select: { certificateRequiresSubmission: true } }),
    attendanceOverview(eventId),
    prisma.trainingStaff.findMany({ where: { session: { eventId } }, select: { userId: true, role: true } }),
    prisma.juryEvaluation.findMany({ where: { eventId, status: "SUBMITTED" }, select: { juryUserId: true } }),
    prisma.team.findMany({ where: { eventId, game: { versions: { some: {} } } }, select: { members: { select: { userId: true } } } }),
    resultsAt(eventId),
  ]);
  const submitted = new Set(gamesWithVersions.flatMap((t) => t.members.map((m) => m.userId)));
  const wanted: { userId: string; type: CertificateType; detail: string }[] = [];

  for (const r of rows) {
    if (participantEligible({ meetsAttendance: r.summary.meetsThreshold, hasSubmission: submitted.has(r.user.id), requiresSubmission: settings?.certificateRequiresSubmission ?? true })) {
      wanted.push({ userId: r.user.id, type: "PARTICIPANT", detail: "" });
    }
  }
  for (const s of staff) wanted.push({ userId: s.userId, type: s.role === "INSTRUCTOR" ? "INSTRUCTOR" : "ASSISTANT", detail: "" });
  for (const j of jurors) wanted.push({ userId: j.juryUserId, type: "JURY", detail: "" });

  const awardsVisible = areResultsVisible(announceAt, new Date(), false);
  if (awardsVisible) {
    const { winners } = await computeResults(eventId);
    for (const { award, winner } of winners) {
      if (!winner) continue;
      const team = await prisma.game.findUnique({ where: { id: winner.gameId }, select: { team: { select: { members: { select: { userId: true } } } } } });
      for (const m of team?.team.members ?? []) wanted.push({ userId: m.userId, type: "AWARD", detail: award.name });
    }
  }

  const result = await prisma.certificate.createMany({
    data: wanted.map((w) => ({
      eventId,
      userId: w.userId,
      type: w.type,
      detail: w.detail,
      key: certificateKey(eventId, w.userId, w.type, w.detail),
      number: newNumber(event.year),
    })),
    skipDuplicates: true,
  });
  await audit({ actorId: actor.userId, eventId, action: "certificates.defined", entityType: "Certificate", entityId: eventId, after: { created: result.count } });
  return { created: result.count, awardsSkipped: !awardsVisible };
}

/** PDF üretim kuyruğu: bekleyen (ve birkaç kez denenip başarısız olan) belgeleri üretir. */
export async function processCertificateQueue(appUrl: string, limit = 20): Promise<{ issued: number; failed: number }> {
  const pending = await prisma.certificate.findMany({
    where: { OR: [{ status: "PENDING" }, { status: "FAILED", attempts: { lt: MAX_ATTEMPTS } }] },
    include: { user: { select: { id: true, name: true, email: true } }, event: { select: { id: true, name: true, year: true } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let issued = 0;
  let failed = 0;
  for (const c of pending) {
    // Başka bir iş aynı belgeyi almasın.
    const claimed = await prisma.certificate.updateMany({ where: { id: c.id, status: c.status, attempts: c.attempts }, data: { attempts: { increment: 1 } } });
    if (claimed.count !== 1) continue;
    try {
      const template = await prisma.certificateTemplate.findUnique({ where: { eventId_type: { eventId: c.eventId, type: c.type } }, include: { backgroundFile: true } });
      const text = template ?? DEFAULT_CERTIFICATE_TEXT[c.type];
      const background = template?.backgroundFile ? await getObject(template.backgroundFile.bucket, template.backgroundFile.storageKey) : null;
      const issuedAt = new Date();
      const verifyUrl = `${appUrl}/belge-dogrula/${c.number}`;
      const pdf = await renderCertificatePdf({
        title: text.title,
        body: fillCertificateText(text.body, { ad: c.user.name, etkinlik: c.event.name, odul: c.detail }),
        recipient: c.user.name,
        eventName: c.event.name,
        number: c.number,
        issuedAt: formatDate(issuedAt),
        verifyUrl,
        signers: template
          ? [
              { name: template.signer1Name, title: template.signer1Title },
              { name: template.signer2Name, title: template.signer2Title },
            ]
          : [],
        background: background && template?.backgroundFile ? { bytes: background, mime: template.backgroundFile.mimeType } : null,
      });
      const key = `certificate/${issuedAt.getUTCFullYear()}/${randomUUID()}.pdf`;
      await putObject("PRIVATE", key, pdf, "application/pdf");
      await prisma.$transaction(async (tx) => {
        const file = await tx.fileObject.create({
          data: {
            bucket: "PRIVATE",
            storageKey: key,
            originalName: `belge-${c.number}.pdf`,
            mimeType: "application/pdf",
            sizeBytes: pdf.length,
            sha256: createHash("sha256").update(pdf).digest("hex"),
            // Belge sahibi indirebilsin diye dosya ona aittir.
            uploadedById: c.userId,
            eventId: c.eventId,
          },
        });
        const done = await tx.certificate.updateMany({
          where: { id: c.id, status: { in: ["PENDING", "FAILED"] } },
          data: { status: "ISSUED", fileId: file.id, issuedAt, lastError: null },
        });
        if (done.count !== 1) return;
        await notify(tx, [c.userId], { eventId: c.eventId, title: `${CERTIFICATE_TYPE_LABELS[c.type]} düzenlendi`, body: c.event.name, link: "/belgelerim" });
        await queueTemplatedEmail(tx, c.eventId, "certificate.issued", c.user, {
          etkinlik: c.event.name,
          baslik: CERTIFICATE_TYPE_LABELS[c.type],
          belge_no: c.number,
          baglanti: `${appUrl}/belgelerim`,
        });
      });
      issued++;
    } catch (err) {
      console.error("Belge üretilemedi", c.id, err);
      await prisma.certificate.updateMany({
        where: { id: c.id, status: { in: ["PENDING", "FAILED"] } },
        data: { status: "FAILED", lastError: err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata" },
      });
      failed++;
    }
  }
  return { issued, failed };
}

/** İptal (kabul testi 22): iptal edilen belge doğrulama sayfasında geçersiz görünür; geri alınamaz. */
export async function revokeCertificate(actor: EventActor, certificateId: string, reason: string) {
  if (reason.trim().length < 10) throw new ValidationError("İptal gerekçesini en az 10 karakterle yazın.", { reason: ["Gerekçe yazın."] });
  const result = await prisma.certificate.updateMany({
    where: { id: certificateId, eventId: actor.eventId, status: { not: "REVOKED" } },
    data: { status: "REVOKED", revokedAt: new Date(), revokedById: actor.userId, revokeReason: reason.trim() },
  });
  if (result.count !== 1) {
    const exists = await prisma.certificate.findFirst({ where: { id: certificateId, eventId: actor.eventId } });
    if (!exists) throw new NotFoundError("Belge bulunamadı.");
    throw new ConflictError("Belge zaten iptal edilmiş.");
  }
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "certificates.revoked", entityType: "Certificate", entityId: certificateId, after: { reason } });
}

export const CERTIFICATES_PAGE_SIZE = 50;

/** Etkinliğin belgeleri sayfa sayfa; bekleyen/başarısız sayısı bütün belgeler üzerinden. */
export async function listCertificates(eventId: string, page = 1) {
  const [total, waiting] = await Promise.all([
    prisma.certificate.count({ where: { eventId } }),
    prisma.certificate.count({ where: { eventId, status: { in: ["PENDING", "FAILED"] } } }),
  ]);
  const win = pageWindow(total, page, CERTIFICATES_PAGE_SIZE);
  const items = await prisma.certificate.findMany({
    where: { eventId },
    include: { user: { select: { name: true } } },
    orderBy: [{ type: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    skip: win.skip,
    take: win.take,
  });
  return { items, total, waiting, page: win.current, pages: win.pages };
}

export function myCertificates(userId: string) {
  return prisma.certificate.findMany({
    where: { userId },
    include: { event: { select: { name: true, year: true } } },
    orderBy: { createdAt: "desc" },
  });
}

/** Herkese açık doğrulama: yalnızca ad, etkinlik, belge türü ve durum. Kişisel veri dönmez. */
export function findForVerification(number: string) {
  return prisma.certificate.findUnique({
    where: { number },
    select: {
      number: true,
      type: true,
      detail: true,
      status: true,
      issuedAt: true,
      revokedAt: true,
      user: { select: { name: true } },
      event: { select: { name: true, year: true } },
    },
  });
}
