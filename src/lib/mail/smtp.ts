// SMTP ile e-posta gönderimi. Yerelde Mailpit'e (http://localhost:8025) gider;
// canlı ortamda SMTP_USER / SMTP_PASS ile gerçek bir sunucu kullanılır.
// Canlıda (APP_URL https) demo adreslerine (gamejam.local) hiçbir yoldan gönderilmez (bkz. demo-address.ts).

import nodemailer from "nodemailer";
import { appUrl } from "@/lib/app-url";
import { env } from "@/lib/env";
import { DEMO_ADDRESS_NOT_SENT, isDemoAddress } from "./demo-address";
import type { Mailer } from "./mailer";

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? "" } : undefined,
});

export const smtpMailer: Mailer = {
  async send(message) {
    if (isDemoAddress(message.to, appUrl())) throw new Error(DEMO_ADDRESS_NOT_SENT);
    await transport.sendMail({ from: env.MAIL_FROM, ...message });
  },
};
