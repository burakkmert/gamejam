// Kuyruğu, cevabı geciktirmeden arka planda işletir.
// Form işlemi biter bitmez kullanıcıya cevap döner; e-postalar hemen ardından gönderilir.
// Gönderilemeyenler zamanlanmış iş (/api/cron/jobs) ile yeniden denenir.

import { after } from "next/server";
import { sendQueuedEmails } from "./queue";
import { smtpMailer } from "./smtp";

export function flushEmailsAfterResponse(): void {
  after(async () => {
    try {
      await sendQueuedEmails(smtpMailer);
    } catch (err) {
      console.error("E-posta kuyruğu işlenemedi:", err);
    }
  });
}
