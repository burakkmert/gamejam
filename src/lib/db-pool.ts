// Veritabanı bağlantı havuzunun ayarları (lib/db.ts kullanır; saf, birim testlidir).

/**
 * DB_POOL_MAX verilmişse havuzun üst sınırı odur (ör. Supabase'in bağlantı sınırı küçük olduğunda, ya da
 * Cloud Run'da örnek başına bağlantıyı sınırlamak için); boşsa sürücünün varsayılanı kullanılır.
 */
export function poolConfig(env: Record<string, string | undefined> = process.env): { connectionString?: string; max?: number } {
  const raw = env.DB_POOL_MAX?.trim() ?? "";
  const max = /^\d+$/.test(raw) ? Number(raw) : 0;
  return { connectionString: env.DATABASE_URL, ...(max > 0 ? { max } : {}) };
}
