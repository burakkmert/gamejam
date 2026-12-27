import { z } from "zod";

// Uygulamanın ihtiyaç duyduğu tüm ortam değişkenleri ve kuralları.
// Yeni bir değişken eklendiğinde hem burası hem .env.example güncellenir.
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url(),
  DATABASE_URL: z.string().min(1),
  /** Veritabanı bağlantı havuzunun üst sınırı; boşsa sürücünün varsayılanı (10). */
  DB_POOL_MAX: z.union([z.literal(""), z.coerce.number().int().positive()]).optional(),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET_PUBLIC: z.string().min(1),
  S3_BUCKET_PRIVATE: z.string().min(1),
  /**
   * SMTP sonradan ayarlanabilir: SMTP_HOST ya da MAIL_FROM boşsa site açılır, e-postalar kuyrukta bekler
   * (deneme hakkı harcanmaz) ve ekranda "e-posta gönderimi henüz açılmadı" yazar (lib/mail/status.ts).
   */
  SMTP_HOST: z.string().optional(),
  /** Boşsa 587. Doluysa geçerli bir port olmalı. */
  SMTP_PORT: z.union([z.literal(""), z.coerce.number().int().positive()]).optional(),
  /** Canlı ortamdaki SMTP sunucusu kimlik doğrulaması ister; yerelde Mailpit istemez. */
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  GITHUB_TOKEN: z.string().optional(),
  /** Zamanlanmış işleri (e-posta kuyruğu, süresi dolan davetler) tetikleyen gizli anahtar. */
  CRON_SECRET: z.string().optional(),
  /**
   * Arka plan işlerinin yeri: boşsa cevaptan hemen sonra (after()); "cron" ise yalnızca zamanlanmış işte
   * (Cloud Run gibi cevaptan sonra işlemci vermeyen ortamlar için; bkz. lib/background.ts).
   */
  BACKGROUND_JOBS: z.union([z.literal(""), z.literal("cron")]).optional(),
  /** QR yoklama token'larını imzalayan gizli anahtar; canlıda en az 32 karakter olmalı. */
  QR_SECRET: z.string().optional(),
  /** HTML5 oyunların açıldığı kova; boşsa "gamejam-games". */
  S3_BUCKET_GAMES: z.string().optional(),
  /**
   * HTML5 oyunların sunulduğu ayrı adres (ör. https://games.ornek.com). Uygulama adresinden farklı olmalı.
   * Boşsa yerelde localhost yerine 127.0.0.1 kullanılır (tarayıcı için ayrı bir köken).
   */
  GAMES_ORIGIN: z.union([z.literal(""), z.url()]).optional(),
  /** Oyun dosyası bağlantılarını imzalayan gizli anahtar; canlıda uzun rastgele bir değer verin. */
  GAME_TOKEN_SECRET: z.string().optional(),
  /** ClamAV (clamd) adresi; verilmişse her yükleme taranır, ulaşılamazsa yükleme reddedilir. */
  CLAMAV_HOST: z.string().optional(),
  CLAMAV_PORT: z.coerce.number().int().positive().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Ortam değişkenleri geçersiz:\n${problems}`);
  }
  return result.data;
}
