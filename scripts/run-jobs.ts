// Zamanlanmış işleri elle çalıştırır (yerelde deneme için):  npm run jobs:run
import "dotenv/config";
import { appUrl } from "../src/lib/app-url";
import { sendQueuedEmails } from "../src/lib/mail/queue";
import { smtpMailer } from "../src/lib/mail/smtp";
import { expireInvitations } from "../src/modules/applications/selection-service";
import { processCertificateQueue } from "../src/modules/certificates/service";
import { processThumbnails } from "../src/modules/gallery/jobs";
import { notifyRevealedThemes } from "../src/modules/jam/service";
import { sendReminders } from "../src/modules/notify/reminders";
import { publishDueAnnouncements } from "../src/modules/notify/service";
import { purgeExpiredData } from "../src/modules/retention/service";

async function main() {
  console.log("Süresi dolan davetler:", await expireInvitations(appUrl()));
  console.log("Tema bildirimi gönderilen kişi:", await notifyRevealedThemes(appUrl()));
  console.log("Yayınlanan duyuru:", await publishDueAnnouncements(appUrl()));
  console.log("Gönderilen hatırlatma:", await sendReminders(appUrl()));
  console.log("Sertifika kuyruğu:", await processCertificateQueue(appUrl()));
  console.log("Küçük görsel üretildi:", await processThumbnails());
  console.log("E-posta kuyruğu:", await sendQueuedEmails(smtpMailer, { limit: 100 }));
  console.log("Veri saklama:", await purgeExpiredData());
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
