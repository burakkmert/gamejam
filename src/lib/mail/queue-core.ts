// E-posta kuyruğunun saf kısmı (veritabanından bağımsız; birim testlidir).

import type { MailMessage, Mailer } from "./mailer";

/** Bir e-posta en fazla bu kadar denenir; sonra organizatör elle yeniden gönderebilir. */
export const MAX_EMAIL_ATTEMPTS = 5;

/** n. başarısız denemeden sonra beklenecek süre: 1, 4, 16, 64 dakika... (en fazla 1 gün) */
export function retryDelayMs(attempts: number): number {
  return Math.min(4 ** Math.max(attempts - 1, 0), 24 * 60) * 60 * 1000;
}

/**
 * Bir gönderim en fazla bu kadar sürebilir. Sunucu gönderim sırasında kapanırsa e-posta "SENDING"
 * durumunda kalır; bu süre dolunca yarım kalmış sayılır ve yeniden sıraya girer.
 */
export const SENDING_TIMEOUT_MS = 15 * 60 * 1000;

export interface QueuedEmail extends MailMessage {
  kind: string;
  eventId?: string | null;
}

export interface QueueRow {
  id: string;
  to: string;
  subject: string;
  text: string;
  html: string | null;
  status: "PENDING" | "SENDING" | "SENT" | "FAILED";
  attempts: number;
}

/** Kuyruğun veritabanı işlemleri; testlerde bellekte çalışan sahte depo verilir. */
export interface QueueStore {
  /** Sırası gelenler: bekleyen, başarısız ve gönderimi yarım kalmış e-postalar. */
  findDue(now: Date, limit: number): Promise<QueueRow[]>;
  /**
   * Koşullu sahiplenme: durum ve deneme sayısı değişmediyse SENDING yapar ve denemeyi sayar,
   * başarılıysa true. `staleAt` geldiğinde hâlâ SENDING ise gönderim yarım kalmış demektir.
   */
  claim(row: QueueRow, staleAt: Date): Promise<boolean>;
  markSent(id: string, attempts: number, at: Date): Promise<void>;
  markFailed(id: string, attempts: number, error: string, retryAt: Date): Promise<void>;
}

/**
 * Sırası gelen e-postaları gönderir. Aynı anda iki işlem çalışsa bile bir e-posta iki kez
 * gönderilmez: her e-posta önce koşullu güncellemeyle "SENDING" durumuna alınır (sahiplenme).
 * Yarım kalan gönderim yeniden denenir. Sunucu, e-posta gittikten hemen sonra ama kayıt güncellenmeden
 * kapandıysa aynı e-posta ikinci kez gidebilir; hiç gitmemesinden iyidir.
 */
export async function processEmailQueue(
  mailer: Mailer,
  store: QueueStore,
  options: { limit?: number; now?: Date } = {},
): Promise<{ sent: number; failed: number }> {
  const now = options.now ?? new Date();
  const due = await store.findDue(now, options.limit ?? 20);

  let sent = 0;
  let failed = 0;
  for (const email of due) {
    const claimedAt = options.now ?? new Date();
    if (!(await store.claim(email, new Date(claimedAt.getTime() + SENDING_TIMEOUT_MS)))) continue;
    const attempts = email.attempts + 1;
    try {
      await mailer.send({ to: email.to, subject: email.subject, text: email.text, html: email.html ?? undefined });
      await store.markSent(email.id, attempts, now);
      sent++;
    } catch (err) {
      const message = err instanceof Error ? err.message.slice(0, 500) : "Bilinmeyen hata";
      await store.markFailed(email.id, attempts, message, new Date(now.getTime() + retryDelayMs(attempts)));
      failed++;
    }
  }
  return { sent, failed };
}

