// SMTP ile e-posta gönderimi. Yerelde Mailpit'e (http://localhost:8025) gider;
// canlı ortamda SMTP_USER / SMTP_PASS ile gerçek bir sunucu kullanılır.

import nodemailer from "nodemailer";
import { env } from "@/lib/env";
import type { Mailer } from "./mailer";

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? "" } : undefined,
});

export const smtpMailer: Mailer = {
  async send(message) {
    await transport.sendMail({ from: env.MAIL_FROM, ...message });
  },
};
