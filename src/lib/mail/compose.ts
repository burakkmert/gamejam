// Gönderilen her e-postanın son biçimi (saf fonksiyonlar, birim testli). SMTP'ye giden her ileti buradan geçer:
// - Konuda "Game Jam Platformu" geçer; alıcı e-postanın kimden geldiğini konudan anlar.
// - Metnin sonuna kimin gönderdiği, sitenin adresi ve e-postanın neden geldiği eklenir.
// - HTML sürümü düz metinden üretilir: iki sürüm her zaman aynı içeriği taşır. Bağlantılar HTML'de de tam
//   adresiyle görünür ("buraya tıklayın" gibi gizli bağlantı yoktur). Metindeki her şey HTML'e kaçışlanarak
//   yazılır; kullanıcı verisi (ad, etkinlik adı...) etiket ya da betik olarak yorumlanmaz.
// Spam filtreleri; konusu gönderenle eşleşmeyen, HTML'i metinden farklı ya da bağlantısı gizli e-postaları
// daha şüpheli bulur. Gönderen adres (MAIL_FROM) SMTP hesabıyla aynı kalır (docs/deployment.md).

import { escapeHtml, type MailMessage } from "./mailer";

export const PLATFORM_NAME = "Game Jam Platformu";
export const PLATFORM_OWNER = "Balıkesir Üniversitesi Bilgisayar Mühendisliği";

export interface FinalMail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Konu "Game Jam Platformu" içermiyorsa başına eklenir. Satır sonu konuya giremez (başlık enjeksiyonu). */
export function platformSubject(subject: string): string {
  const clean = subject.replace(/[\r\n]+/g, " ").trim();
  return clean.includes(PLATFORM_NAME) ? clean : `${PLATFORM_NAME}: ${clean}`;
}

/** Her e-postanın altındaki gönderen ve neden bilgisi. */
export function mailFooter(appUrl: string): string {
  return [
    "--",
    `Bu e-postayı ${PLATFORM_NAME} (${PLATFORM_OWNER}) gönderdi: ${appUrl}`,
    `Bu adrese, ${PLATFORM_NAME}'nda bu e-posta adresiyle açılmış bir hesap, başvuru ya da işlem olduğu için gönderildi.`,
    "Bu e-posta otomatik gönderilir; bağlantıları yalnızca yukarıdaki adresin sitesinde açın.",
  ].join("\n");
}

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;

/** Düz metni aynı içerikte HTML'e çevirir: boş satır paragraf, satır sonu <br>, bağlantı tam adresiyle görünür. */
export function textToHtml(text: string): string {
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${block.split("\n").map(linkify).join("<br>\n")}</p>`);
  return `<!doctype html>
<html lang="tr">
<body style="font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 1.5; color: #18181b;">
${paragraphs.join("\n")}
</body>
</html>`;
}

function linkify(line: string): string {
  let out = "";
  let last = 0;
  for (const match of line.matchAll(URL_PATTERN)) {
    // Cümle sonundaki nokta, virgül ya da kapanan parantez bağlantıya dahil değildir.
    const url = match[0].replace(/[.,;:!?)]+$/, "");
    const start = match.index ?? 0;
    out += escapeHtml(line.slice(last, start));
    const safe = escapeHtml(url);
    out += `<a href="${safe}">${safe}</a>`;
    last = start + url.length;
  }
  return out + escapeHtml(line.slice(last));
}

/** Kuyruktan ya da doğrudan gönderilen iletiyi SMTP'ye gidecek son hâline getirir. */
export function finalizeMail(message: Pick<MailMessage, "to" | "subject" | "text">, appUrl: string): FinalMail {
  const body = message.text.replace(/\r\n/g, "\n").trimEnd();
  const text = `${body}\n\n${mailFooter(appUrl)}\n`;
  return { to: message.to, subject: platformSubject(message.subject), text, html: textToHtml(text) };
}
