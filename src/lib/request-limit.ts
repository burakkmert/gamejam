// Genel istek sınırı: aynı IP adresinden kısa sürede gelen aşırı istekleri 429 ile durdurur (proxy.ts).
// Sayaçlar sunucu belleğindedir ve hızlıdır; her sunucu kendi sayacını tutar. Giriş, oylama, yükleme ve
// yorum gibi hassas işlemler ayrıca veritabanı tabanlı, sunucular arası ortak sınırla korunur (lib/rate-limit.ts).

export type RequestKind = "page" | "prefetch" | "api" | "write";

/**
 * Dakika başına izin verilen istek sayısı. Bir sayfa açılınca tarayıcı, sayfadaki bağlantıları önceden
 * yüklemek için 15–20 ek istek gönderir; bunlar ayrı ve daha geniş bir sınırla sayılır. Normal kullanımda
 * (sayfa sayfa gezinme, form doldurma) bu sınırlara yaklaşılmaz.
 */
export const REQUEST_LIMITS: Record<RequestKind, number> = {
  page: 240,
  prefetch: 2000,
  api: 300,
  write: 60,
};

export const WINDOW_MS = 60_000;
const MAX_KEYS = 20_000;

/**
 * İsteğin hangi sayaca yazılacağı. Tam sayfa açılışını tarayıcı `Sec-Fetch-Mode: navigate` ile gönderir;
 * sayfa içi gezinme ve önceden yükleme istekleri arka planda (fetch) gider. Next.js kendi iç başlıklarını
 * ve `_rsc` parametresini proxy'ye ulaşmadan sildiği için bu ayrım tarayıcının başlığıyla yapılır.
 * Başlığı hiç göndermeyen istemciler (betikler, botlar) sıkı sayfa sınırına düşer.
 */
export function requestKind(method: string, pathname: string, headers: Headers): RequestKind {
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") return "write";
  if (pathname.startsWith("/api/")) return "api";
  const mode = headers.get("sec-fetch-mode");
  return !mode || mode === "navigate" ? "page" : "prefetch";
}

/**
 * İstemcinin IP adresi. Uygulama bir ters vekil (reverse proxy) arkasında çalışır; vekil kendi gördüğü
 * adresi X-Forwarded-For'un sonuna ekler. Bu yüzden zincirin en sağındaki değer kullanılır: istemcinin
 * kendi yazdığı sahte değerler solda kalır ve sınırı atlatmaya yaramaz.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const last = forwarded?.split(",").map((s) => s.trim()).filter(Boolean).at(-1);
  return last || headers.get("x-real-ip")?.trim() || "unknown";
}

export interface LimitVerdict {
  ok: boolean;
  remaining: number;
  /** Sınır aşıldıysa kaç saniye sonra yeniden denenebilir. */
  retryAfter: number;
}

/** Sabit pencereli sayaç. `now` testlerde zamanı kontrol etmek için verilir. */
export function createRequestLimiter(windowMs = WINDOW_MS) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  function prune(now: number) {
    for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key);
    // Saldırı altında bile bellek sınırlı kalır: en eski kayıtlar atılır.
    if (buckets.size > MAX_KEYS) {
      const overflow = buckets.size - MAX_KEYS;
      let i = 0;
      for (const key of buckets.keys()) {
        if (i++ >= overflow) break;
        buckets.delete(key);
      }
    }
  }

  return {
    check(key: string, limit: number, now = Date.now()): LimitVerdict {
      if (buckets.size > MAX_KEYS) prune(now);
      let b = buckets.get(key);
      if (!b || b.resetAt <= now) {
        b = { count: 0, resetAt: now + windowMs };
        buckets.set(key, b);
      }
      b.count += 1;
      if (b.count > limit) return { ok: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
      return { ok: true, remaining: limit - b.count, retryAfter: 0 };
    },
    size: () => buckets.size,
  };
}
