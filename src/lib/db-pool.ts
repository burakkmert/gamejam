// Veritabanı bağlantı havuzunun ayarları (lib/db.ts kullanır; saf, birim testlidir).

/** Vercel'de (sunucusuz) bir kopyanın açacağı varsayılan en çok bağlantı. */
export const SERVERLESS_POOL_MAX = 3;
/** Vercel'de boştaki bağlantı bu kadar sonra kapanır (ms). */
export const SERVERLESS_IDLE_TIMEOUT_MS = 5_000;

/**
 * DB_POOL_MAX verilmişse havuzun üst sınırı odur (ör. Supabase'in bağlantı sınırı küçük olduğunda). Boşsa Vercel'de
 * SERVERLESS_POOL_MAX, başka yerde sürücünün varsayılanı. Vercel'de çok sayıda kopya aynı anda açılabildiği için
 * bağlantılar az tutulur ve boştakiler çabuk kapatılır (ayrıca lib/db.ts'te attachDatabasePool).
 */
export function poolConfig(env: Record<string, string | undefined> = process.env): {
  connectionString?: string;
  max?: number;
  idleTimeoutMillis?: number;
} {
  const raw = env.DB_POOL_MAX?.trim() ?? "";
  const configured = /^\d+$/.test(raw) ? Number(raw) : 0;
  const serverless = Boolean(env.VERCEL);
  const max = configured > 0 ? configured : serverless ? SERVERLESS_POOL_MAX : 0;
  return {
    connectionString: env.DATABASE_URL,
    ...(max > 0 ? { max } : {}),
    ...(serverless ? { idleTimeoutMillis: SERVERLESS_IDLE_TIMEOUT_MS } : {}),
  };
}
