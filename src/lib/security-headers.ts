// Bütün sayfa ve API yanıtlarına eklenen güvenlik başlıkları (proxy.ts her istekte uygular).
// Oyun dosyaları (/oyun-dosyasi) bu başlıkları almaz: onların kendi kum havuzu CSP'si vardır (games/html5.ts).
//
// CSP notu: Next.js sayfa içi başlatma betikleri ve tema betiği satır içidir; nonce kullanmak her sayfayı
// dinamik çizmeye zorlayacağından script-src'de 'unsafe-inline' tutulur. Riski azaltan diğer kurallar:
// dış kaynaktan betik yok ('self'), object-src 'none', base-uri 'self', form-action 'self',
// frame-ancestors 'none'. Kullanıcı içeriği React tarafından kaçışlanır; ham HTML basılmaz.

export interface SecurityHeaderOptions {
  /** Oyunların sunulduğu ayrı köken (iframe kaynağı). */
  gamesOrigin: string;
  /**
   * Dosya deposunun (S3) kökeni. Fotoğraf, kapak ve galeri görselleri tarayıcıya kısa ömürlü imzalı
   * adreslerle doğrudan depodan gelir; bu köken img-src ve media-src'ye eklenir. Yoksa yalnızca 'self'.
   */
  storageOrigin?: string | null;
  /**
   * Tarayıcının dosyaları doğrudan yüklediği köken (connect-src; lib/storage/direct-upload.ts). Yalnızca bu
   * köken eklenir: canlıda Supabase proje adresi, yerelde S3 uç noktası.
   */
  uploadOrigin?: string | null;
  /** Uygulama https üzerinden mi yayında? (HSTS ve upgrade-insecure-requests yalnızca o zaman.) */
  https: boolean;
  /** Geliştirme sunucusu: React'in hata ayıklama betikleri için eval ve canlı yenileme bağlantısı gerekir. */
  dev: boolean;
}

/** Tanıtım videosu gömme adresi (oyun sayfası). */
export const VIDEO_EMBED_ORIGIN = "https://www.youtube-nocookie.com";

export function contentSecurityPolicy(o: SecurityHeaderOptions): string {
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(o.dev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", ...(o.storageOrigin ? [o.storageOrigin] : [])]],
    ["font-src", ["'self'"]],
    ["media-src", ["'self'", "blob:", ...(o.storageOrigin ? [o.storageOrigin] : [])]],
    ["connect-src", ["'self'", ...(o.uploadOrigin ? [o.uploadOrigin] : []), ...(o.dev ? ["ws:", "wss:"] : [])]],
    ["frame-src", [o.gamesOrigin, VIDEO_EMBED_ORIGIN]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${[...new Set(values)].join(" ")}`);
  if (o.https) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/** S3_ENDPOINT adresinden yalnızca köken (şema + alan adı + port); geçersizse null. */
export function storageOriginFrom(endpoint: string | undefined): string | null {
  if (!endpoint) return null;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Doğrudan yüklemenin kökeni: SUPABASE_URL ve SUPABASE_SECRET_KEY verilmişse Supabase proje adresi, yoksa
 * S3_ENDPOINT. Geçersizse null.
 */
export function uploadOriginFrom(env: Record<string, string | undefined>): string | null {
  const supabase = env.SUPABASE_URL?.trim() && env.SUPABASE_SECRET_KEY?.trim() ? env.SUPABASE_URL.trim() : null;
  return storageOriginFrom(supabase ?? env.S3_ENDPOINT);
}

export function securityHeaders(o: SecurityHeaderOptions): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Security-Policy": contentSecurityPolicy(o),
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(self)",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
  // HSTS yalnızca https yayında: tarayıcı 2 yıl boyunca bu alan adına (ve alt alan adlarına) yalnızca https ile gelir.
  if (o.https) headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains";
  return headers;
}
