// Kuyruğu, cevabı geciktirmeden arka planda işletir.
// Form işlemi biter bitmez kullanıcıya cevap döner; e-postalar hemen ardından gönderilir.
// Gönderilemeyenler zamanlanmış iş (/api/cron/jobs) ile yeniden denenir.
// BACKGROUND_JOBS="cron" ise cevaptan sonra gönderim yapılmaz: e-posta kuyrukta kalır ve zamanlanmış iş
// gönderir (davet, rol isteği ve doğrulama e-postaları dahil; bkz. lib/background.ts).

import { after } from "next/server";
import { backgroundMode } from "@/lib/background";
import { mailEnabled } from "./status";
import { sendQueuedEmails } from "./queue";
import { smtpMailer } from "./smtp";

export function flushEmailsAfterResponse(): void {
  // E-posta gönderimi kapalıysa (SMTP yok) kuyruk beklemede kalır; deneme hakkı harcanmaz.
  if (backgroundMode() === "cron" || !mailEnabled()) return;
  after(async () => {
    try {
      await sendQueuedEmails(smtpMailer);
    } catch (err) {
      console.error("E-posta kuyruğu işlenemedi:", err);
    }
  });
}
