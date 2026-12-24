// Örnek veri (npm run db:seed) yerel olmayan bir veritabanına bilinen bir şifreyle yazılmasın.
// Demo hesapların şifresi README'de yazılıdır; canlı ya da paylaşılan bir veritabanında aynı şifreyle
// açılan hesaplar herkesin girebileceği hesaplar olur.

/** README'deki ve örnek verideki varsayılan demo şifresi. */
export const DEFAULT_DEMO_PASSWORD = "GameJam-Demo-2027";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function isLocalDatabase(databaseUrl: string | undefined): boolean {
  if (!databaseUrl) return false;
  try {
    return LOCAL_HOSTS.has(new URL(databaseUrl).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Örnek veri yazılamayacaksa nedeni; yazılabilirse null. */
export function seedBlocker(env: Record<string, string | undefined>): string | null {
  if (isLocalDatabase(env.DATABASE_URL)) return null;
  const password = env.DEMO_PASSWORD?.trim() ?? "";
  if (password === "") {
    return "Veritabanı yerel değil (localhost ya da 127.0.0.1 dışında) ve DEMO_PASSWORD boş. Demo hesaplar README'deki bilinen şifreyle açılırdı. DEMO_PASSWORD'e uzun, rastgele bir değer verip yeniden çalıştırın.";
  }
  if (password === DEFAULT_DEMO_PASSWORD) {
    return "Veritabanı yerel değil (localhost ya da 127.0.0.1 dışında) ve DEMO_PASSWORD README'deki varsayılan şifre. DEMO_PASSWORD'e uzun, rastgele bir değer verip yeniden çalıştırın.";
  }
  return null;
}
