// SMTP ile e-posta gönderimi. Yerelde Mailpit'e (http://localhost:8025) gider;
// canlı ortamda SMTP_USER / SMTP_PASS ile gerçek bir sunucu kullanılır.
// Canlıda (APP_URL https) demo adreslerine (gamejam.local) hiçbir yoldan gönderilmez (bkz. demo-address.ts).
// SMTP ayarı yoksa (lib/mail/status.ts) bağlantı kurulmaz; kuyruk işlenmez, e-postalar bekler.

import nodemailer, { type Transporter } from "nodemailer";
import { appUrl } from "@/lib/app-url";
import { finalizeMail } from "./compose";
import { DEMO_ADDRESS_NOT_SENT, isDemoAddress } from "./demo-address";
import type { Mailer } from "./mailer";
import { mailSettings } from "./status";

export const MAIL_DISABLED_ERROR = "E-posta gönderimi açık değil (SMTP ayarı yok).";

let cached: { key: string; transport: Transporter } | null = null;

function transport(): { transport: Transporter; from: string } {
  const settings = mailSettings();
  if (!settings) throw new Error(MAIL_DISABLED_ERROR);
  const key = `${settings.host}:${settings.port}:${settings.user}`;
  if (!cached || cached.key !== key) {
    cached = {
      key,
      transport: nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.port === 465,
        auth: settings.user ? { user: settings.user, pass: settings.pass } : undefined,
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
      }),
    };
  }
  return { transport: cached.transport, from: settings.from };
}

export const smtpMailer: Mailer = {
  async send(message) {
    if (isDemoAddress(message.to, appUrl())) throw new Error(DEMO_ADDRESS_NOT_SENT);
    const { transport: t, from } = transport();
    // Konu, gönderen bilgisi ve HTML sürümü tek yerde üretilir (compose.ts); HTML metinle aynı içeriği taşır.
    const mail = finalizeMail(message, appUrl());
    await t.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
  },
};
