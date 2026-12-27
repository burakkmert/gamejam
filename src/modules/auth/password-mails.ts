import type { MailMessage } from "@/lib/mail/mailer";

// Düz metin; HTML sürümü, gönderen bilgisi ve konu ön eki gönderimde eklenir (lib/mail/compose.ts).
export function passwordResetMail(input: {
  to: string;
  name: string;
  link: string;
  validMinutes: number;
}): MailMessage {
  const subject = "Game Jam Platformu: şifre sıfırlama bağlantınız";
  const text = [
    `Merhaba ${input.name},`,
    "",
    `Bu e-postayı, Game Jam Platformu'nda (${new URL(input.link).origin}) bu e-posta adresiyle kayıtlı hesabınız için şifre sıfırlama istendiği için aldınız.`,
    `Yeni şifrenizi belirlemek için aşağıdaki bağlantıyı açın. Bağlantı ${input.validMinutes} dakika geçerlidir ve yalnızca bir kez kullanılabilir:`,
    "",
    input.link,
    "",
    "Birden fazla sıfırlama e-postası aldıysanız en sonuncusundaki bağlantıyı kullanın; önceki bağlantılar çalışmaz.",
    "Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın; şifreniz değişmez.",
  ].join("\n");

  return { to: input.to, subject, text };
}
