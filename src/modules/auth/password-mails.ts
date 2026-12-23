import { escapeHtml, type MailMessage } from "@/lib/mail/mailer";

export function passwordResetMail(input: {
  to: string;
  name: string;
  link: string;
  validMinutes: number;
}): MailMessage {
  const subject = "Şifre sıfırlama bağlantınız";
  const text = [
    `Merhaba ${input.name},`,
    "",
    "Game Jam Platformu hesabınız için şifre sıfırlama isteği aldık.",
    `Yeni şifrenizi belirlemek için aşağıdaki bağlantıyı açın (${input.validMinutes} dakika geçerlidir, tek kullanımlıktır):`,
    "",
    input.link,
    "",
    "Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın; şifreniz değişmez.",
  ].join("\n");

  const html = `<p>Merhaba ${escapeHtml(input.name)},</p>
<p>Game Jam Platformu hesabınız için şifre sıfırlama isteği aldık.</p>
<p><a href="${escapeHtml(input.link)}">Yeni şifremi belirle</a></p>
<p>Bağlantı ${input.validMinutes} dakika geçerlidir ve yalnızca bir kez kullanılabilir.</p>
<p>Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın; şifreniz değişmez.</p>`;

  return { to: input.to, subject, text, html };
}
