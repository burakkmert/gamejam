// Veri saklama/silme politikası (saf kurallar). Süreler tek yerde tanımlıdır; belgesi docs/data-retention.md.
// Zamanlanmış iş (api/cron/jobs) bu kurallara göre purgeExpiredData() çalıştırır.

const DAY = 24 * 60 * 60 * 1000;

export const RETENTION_DAYS = {
  /** Etkinliğin son aşaması bittikten sonra transkript ve başvuru iletişim bilgisi bu kadar gün saklanır. */
  applicationPersonalData: 180,
  /** Gönderilmiş ya da kalıcı olarak başarısız e-postalar (alıcı adresi ve içerik kişisel veridir). */
  emailMessages: 30,
  /** Kullanılmış ya da süresi dolmuş tek kullanımlık bağlantılar (doğrulama, şifre sıfırlama). */
  authTokens: 30,
  /** Okunmuş bildirimler. */
  readNotifications: 365,
  /** Kullanıcının sildiği dosya (ör. galeri fotoğrafı) depodan bu kadar gün sonra kalıcı silinir (geri alma payı). */
  deletedFiles: 7,
} as const;

/** Bu tarihten önce biten etkinliklerin başvuru kişisel verisi silinir. */
export function cutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY);
}

/** Etkinlik ne zaman bitti? Aşamaların en geç bitişi; aşaması yoksa null (bitmiş sayılmaz, veri silinmez). */
export function eventEndedAt(phases: { endsAt: Date }[]): Date | null {
  if (!phases.length) return null;
  return new Date(Math.max(...phases.map((p) => p.endsAt.getTime())));
}

/** Etkinliğin başvuru kişisel verisinin saklama süresi doldu mu? */
export function personalDataExpired(phases: { endsAt: Date }[], now: Date): boolean {
  const ended = eventEndedAt(phases);
  return ended !== null && ended < cutoff(now, RETENTION_DAYS.applicationPersonalData);
}

/**
 * Saklama süresi dolan başvuruda silinen ve kalan alanlar.
 * - Silinir: transkript dosyası, telefon, değerlendiricilerin özel notu.
 * - Kalır: ad, öğrenci numarası, bölüm, durum. Önceki yıllarda reddedilen öğrencinin tanınması (KT-03)
 *   ve geçmiş etkinliklerin bütünlüğü (katılımcı listesi, sertifika doğrulama) için gereklidir.
 */
export const PURGED_APPLICATION_FIELDS = { phone: "" } as const;
export const PURGED_REVIEW_FIELDS = { privateNote: "" } as const;
