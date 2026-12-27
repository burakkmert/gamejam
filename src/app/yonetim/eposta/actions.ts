"use server";

import { requireUser } from "@/lib/auth/server";
import { audit } from "@/lib/audit";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { smtpMailer } from "@/lib/mail/smtp";
import { mailEnabled } from "@/lib/mail/status";
import { consumeRateLimit } from "@/lib/rate-limit";

/**
 * Yalnızca sistem yöneticisi: SMTP ayarını denemek için yöneticinin kendi adresine kuyruğa girmeden bir e-posta
 * gönderir. Hata metni gösterilir (şifre içermez); ayarın kendisi değiştirilemez, ortam değişkenlerindedir.
 */
export async function sendTestMailAction(): Promise<FormState> {
  try {
    const user = await requireUser();
    if (!user.isSystemAdmin) throw new ForbiddenError();
    if (!mailEnabled()) throw new ValidationError("E-posta gönderimi açık değil: SMTP_HOST ve MAIL_FROM tanımlı değil.");
    await consumeRateLimit(`mail:test:${user.id}`, { limit: 5, windowMs: 60 * 60 * 1000 });
    try {
      await smtpMailer.send({
        to: user.email,
        subject: "Game Jam Platformu: deneme e-postası",
        text: "Bu e-posta yönetim panelindeki “Test maili gönder” düğmesiyle gönderildi. SMTP ayarı çalışıyor.",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata";
      await audit({ actorId: user.id, action: "mail.test_failed", entityType: "User", entityId: user.id });
      return { message: `Deneme e-postası gönderilemedi: ${message}` };
    }
    await audit({ actorId: user.id, action: "mail.test_sent", entityType: "User", entityId: user.id });
    return { done: true, message: `Deneme e-postası ${user.email} adresine gönderildi.` };
  } catch (err) {
    return errorToFormState(err);
  }
}
