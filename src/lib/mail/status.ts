// E-posta gönderimi açık mı? SMTP sonradan ayarlanabilir.
//
// SMTP_HOST ya da MAIL_FROM boşken site derlenir ve açılır; e-postalar yine kuyruğa yazılır ama gönderilmez:
// kuyruk işlenmez, deneme hakkı harcanmaz. Ekranda "gönderildi" yerine "e-posta gönderimi henüz açılmadı" yazar.
// SMTP girilip site yeniden yayınlanınca bekleyen e-postalar gider; bağlantısının süresi dolmuş olanlar
// gönderilmez (EmailMessage.expiresAt, queue-core.ts) ve kişi yenisini ister.
// Saf; birim testlidir. Şifre (SMTP_PASS) hiçbir yerde gösterilmez.

export interface MailSettings {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

type Source = Record<string, string | undefined>;

/** Ayar eksikse null: e-posta gönderimi kapalı. */
export function mailSettings(env: Source = process.env): MailSettings | null {
  const host = env.SMTP_HOST?.trim() ?? "";
  const from = env.MAIL_FROM?.trim() ?? "";
  if (!host || !from) return null;
  const rawPort = env.SMTP_PORT?.trim() ?? "";
  const port = /^\d+$/.test(rawPort) ? Number(rawPort) : 587;
  return { host, port, user: env.SMTP_USER?.trim() ?? "", pass: env.SMTP_PASS ?? "", from };
}

export function mailEnabled(env: Source = process.env): boolean {
  return mailSettings(env) !== null;
}

export const MAIL_DISABLED_NOTICE =
  "E-posta gönderimi henüz açılmadı. E-posta sırada bekliyor; yönetici e-postayı açınca gönderilecek.";

/** Kullanıcıya gösterilecek mesaj: gönderim kapalıyken "gönderildi" denmez. */
export function mailNotice(sentMessage: string, disabledMessage: string = MAIL_DISABLED_NOTICE, env: Source = process.env): string {
  return mailEnabled(env) ? sentMessage : disabledMessage;
}

/** Doğrulama ve şifre sıfırlama ekranlarında e-posta gönderildikten sonra gösterilen not. */
export const MAIL_DELIVERY_TIP =
  "Mail birkaç dakika içinde gelmezse spam klasörüne bakın. Birden fazla mail geldiyse en sonuncusundaki bağlantıyı kullanın.";

/** Gönderen adres (MAIL_FROM içindeki e-posta; "Ad <adres>" biçiminde de olabilir). Gönderim kapalıysa null. */
export function mailSenderAddress(env: Source = process.env): string | null {
  const from = mailSettings(env)?.from;
  if (!from) return null;
  const angled = from.match(/<([^<>\s]+@[^<>\s]+)>/);
  return angled ? angled[1] : from;
}

/** Yönetim panelinde gösterilen özet. Şifre yalnızca "girilmiş / girilmemiş" olarak söylenir. */
export interface MailStatusView {
  enabled: boolean;
  host: string | null;
  port: number | null;
  user: string | null;
  passwordSet: boolean;
  from: string | null;
}

export function mailStatusView(env: Source = process.env): MailStatusView {
  const settings = mailSettings(env);
  return {
    enabled: settings !== null,
    host: settings?.host ?? (env.SMTP_HOST?.trim() || null),
    port: settings?.port ?? null,
    user: settings?.user || null,
    passwordSet: Boolean(env.SMTP_PASS),
    from: settings?.from ?? (env.MAIL_FROM?.trim() || null),
  };
}
