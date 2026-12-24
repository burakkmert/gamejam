// Zamanlanmış işleri elle çalıştırır (yerelde deneme için):  npm run jobs:run
// /api/cron/jobs ile aynı işler (modules/jobs/scheduled.ts).
import "dotenv/config";
import { appUrl } from "../src/lib/app-url";
import { smtpMailer } from "../src/lib/mail/smtp";
import { runScheduledJobs } from "../src/modules/jobs/scheduled";

runScheduledJobs(appUrl(), smtpMailer)
  .then((result) => {
    console.log(JSON.stringify(result, null, 2));
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
