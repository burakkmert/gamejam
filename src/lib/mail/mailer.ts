// E-posta gönderimi için ortak arayüz. Servisler doğrudan SMTP kütüphanesine
// bağlanmaz; testlerde gönderilen e-postaları toplayan sahte bir mailer verilir.

export interface MailMessage {
  to: string;
  subject: string;
  /** Düz metin gövde. HTML sürümü gönderimde bundan üretilir (lib/mail/compose.ts); iki sürüm hep aynıdır. */
  text: string;
  /** Kuyruğa yazan Mailer için: bağlantının geçerlilik sonu (lib/mail/queue-core.ts). SMTP bunu kullanmaz. */
  expiresAt?: Date | null;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** E-posta gövdesine yazılan kullanıcı verisinin HTML olarak yorumlanmasını engeller. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
