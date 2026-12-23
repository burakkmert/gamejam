// Veri saklama işi: süresi dolan kişisel veriyi siler. Zamanlanmış işle (api/cron/jobs) her çalıştırmada
// çağrılır; idempotenttir (işaretlenen kayıt bir daha işlenmez) ve her çalıştırma denetim kaydına yazılır.
// Kurallar ve süreler: rules.ts, docs/data-retention.md.

import { auditData } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { deleteObject } from "@/lib/storage/s3";
import { cutoff, personalDataExpired, PURGED_APPLICATION_FIELDS, PURGED_REVIEW_FIELDS, RETENTION_DAYS } from "./rules";

export interface RetentionResult {
  applications: number;
  transcriptsPurged: number;
  deletedFilesPurged: number;
  emailMessages: number;
  authTokens: number;
  sessions: number;
  notifications: number;
  storageErrors: number;
}

const BATCH = 200;

/** Depodan siler; depo erişilemezse kaydı işaretlemez, sonraki çalıştırmada yeniden denenir. */
async function purgeStoredFile(file: { id: string; bucket: "PUBLIC" | "PRIVATE"; storageKey: string }, now: Date): Promise<boolean> {
  try {
    await deleteObject(file.bucket, file.storageKey);
  } catch {
    return false;
  }
  await prisma.fileObject.update({ where: { id: file.id }, data: { purgedAt: now, deletedAt: now } });
  return true;
}

export async function purgeExpiredData(now: Date = new Date()): Promise<RetentionResult> {
  const result: RetentionResult = {
    applications: 0,
    transcriptsPurged: 0,
    deletedFilesPurged: 0,
    emailMessages: 0,
    authTokens: 0,
    sessions: 0,
    notifications: 0,
    storageErrors: 0,
  };

  // 1) Bitişinden 180 gün geçen etkinliklerin başvuruları: transkript, telefon, özel notlar.
  const candidates = await prisma.event.findMany({
    where: { applications: { some: { personalDataPurgedAt: null } } },
    select: { id: true, phases: { select: { endsAt: true } } },
  });
  for (const event of candidates.filter((e) => personalDataExpired(e.phases, now))) {
    for (;;) {
      const apps = await prisma.application.findMany({
        where: { eventId: event.id, personalDataPurgedAt: null },
        select: { id: true, transcriptFile: { select: { id: true, bucket: true, storageKey: true, purgedAt: true } } },
        take: BATCH,
      });
      if (!apps.length) break;
      for (const app of apps) {
        if (!app.transcriptFile.purgedAt) {
          if (await purgeStoredFile(app.transcriptFile, now)) result.transcriptsPurged += 1;
          else {
            result.storageErrors += 1;
            continue;
          }
        }
        await prisma.$transaction([
          prisma.application.update({ where: { id: app.id }, data: { ...PURGED_APPLICATION_FIELDS, personalDataPurgedAt: now } }),
          prisma.applicationReview.updateMany({ where: { applicationId: app.id }, data: PURGED_REVIEW_FIELDS }),
        ]);
        result.applications += 1;
      }
      if (result.storageErrors) break;
    }
    if (result.storageErrors) break;
  }

  // 2) Kullanıcının sildiği dosyalar, geri alma payından sonra depodan da silinir.
  const deleted = await prisma.fileObject.findMany({
    where: { deletedAt: { lt: cutoff(now, RETENTION_DAYS.deletedFiles) }, purgedAt: null },
    select: { id: true, bucket: true, storageKey: true },
    take: BATCH,
  });
  for (const file of deleted) {
    if (await purgeStoredFile(file, now)) result.deletedFilesPurged += 1;
    else result.storageErrors += 1;
  }

  // 3) Kayıtlar: e-posta geçmişi, tek kullanımlık bağlantılar, oturumlar, okunmuş bildirimler.
  result.emailMessages = (
    await prisma.emailMessage.deleteMany({
      where: { status: { in: ["SENT", "FAILED", "SENDING"] }, createdAt: { lt: cutoff(now, RETENTION_DAYS.emailMessages) } },
    })
  ).count;
  const tokenCutoff = cutoff(now, RETENTION_DAYS.authTokens);
  result.authTokens = (
    await prisma.authToken.deleteMany({ where: { OR: [{ usedAt: { lt: tokenCutoff } }, { expiresAt: { lt: tokenCutoff } }] } })
  ).count;
  result.sessions = (await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } })).count;
  result.notifications = (
    await prisma.notification.deleteMany({ where: { readAt: { lt: cutoff(now, RETENTION_DAYS.readNotifications) } } })
  ).count;

  const touched = Object.entries(result).some(([k, v]) => k !== "sessions" && v > 0);
  if (touched) {
    await prisma.auditLog.create({
      data: auditData({ actorId: null, action: "retention.purged", entityType: "System", entityId: "retention", after: result }),
    });
  }
  return result;
}
