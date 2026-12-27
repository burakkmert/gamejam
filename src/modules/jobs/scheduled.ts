// Zamanlanmış işlerin tamamı (/api/cron/jobs bunu çağırır). Testler sahte e-posta göndericisiyle çağırır.
//
// İşler üst üste ya da arka arkaya çalışsa da bir şey iki kez yapılmaz: her iş kaydı önce koşullu bir
// güncellemeyle sahiplenilir (e-posta "SENDING", duyuru publishedAt, jam teması notifiedAt, hatırlatma
// ReminderLog'daki benzersiz anahtar, davet durumu). Sahiplenemeyen çalıştırma o kaydı atlar.

import { backgroundMode } from "@/lib/background";
import type { Mailer } from "@/lib/mail/mailer";
import { sendQueuedEmails } from "@/lib/mail/queue";
import { pruneRateLimitHits } from "@/lib/rate-limit";
import { sweepPendingUploads } from "@/lib/storage/direct-upload";
import { refreshStaleGithubProfiles } from "@/modules/applications/evaluation";
import { expireInvitations } from "@/modules/applications/selection-service";
import { processCertificateQueue } from "@/modules/certificates/service";
import { processThumbnails } from "@/modules/gallery/jobs";
import { notifyRevealedThemes } from "@/modules/jam/service";
import { sendReminders } from "@/modules/notify/reminders";
import { publishDueAnnouncements } from "@/modules/notify/service";
import { purgeExpiredData } from "@/modules/retention/service";

export async function runScheduledJobs(appUrl: string, mailer: Mailer) {
  const invitations = await expireInvitations(appUrl);
  const themeEmails = await notifyRevealedThemes(appUrl);
  const announcements = await publishDueAnnouncements(appUrl);
  const reminders = await sendReminders(appUrl);
  const certificates = await processCertificateQueue(appUrl);
  const thumbnails = await processThumbnails();
  // BACKGROUND_JOBS="cron": GitHub yenilemesi cevaptan sonra değil burada yapılır.
  const github = backgroundMode() === "cron" ? await refreshStaleGithubProfiles() : undefined;
  const emails = await sendQueuedEmails(mailer, { limit: 100 });
  const rateLimitPruned = await pruneRateLimitHits();
  const retention = await purgeExpiredData();
  // Tarayıcının doğrudan yüklediği ama kullanılmayan geçici dosyalar (lib/storage/direct-upload.ts).
  const pendingUploads = await sweepPendingUploads();
  return { rateLimitPruned, retention, pendingUploads, invitations, themeEmails, announcements, reminders, certificates, thumbnails, emails, ...(github === undefined ? {} : { github }) };
}
