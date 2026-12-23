import { describe, expect, it } from "vitest";
import { clientIp, createRequestLimiter, requestKind } from "@/lib/request-limit";
import { contentSecurityPolicy, securityHeaders, storageOriginFrom } from "@/lib/security-headers";

const base = { gamesOrigin: "https://oyun.example.org", https: true, dev: false };

describe("güvenlik başlıkları", () => {
  it("CSP dış betiğe, eklentilere ve başka sitelerin çerçevesine izin vermez", () => {
    const csp = contentSecurityPolicy(base);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toMatch(/script-src 'self' 'unsafe-inline'(;|$)/);
    expect(csp).not.toContain("unsafe-eval");
  });

  it("oyunlar yalnızca ayrı oyun kökeninden ve video gömme adresinden çerçevelenir", () => {
    expect(contentSecurityPolicy(base)).toContain("frame-src https://oyun.example.org https://www.youtube-nocookie.com");
  });

  it("HSTS ve upgrade-insecure-requests yalnızca https yayında", () => {
    expect(securityHeaders(base)["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains");
    expect(contentSecurityPolicy(base)).toContain("upgrade-insecure-requests");
    const local = { ...base, https: false };
    expect(securityHeaders(local)["Strict-Transport-Security"]).toBeUndefined();
    expect(contentSecurityPolicy(local)).not.toContain("upgrade-insecure-requests");
  });

  it("geliştirme sunucusunda eval ve canlı yenileme bağlantısına izin verir", () => {
    const csp = contentSecurityPolicy({ ...base, https: false, dev: true });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("connect-src 'self' ws: wss:");
  });

  it("tıklama tuzağı, MIME tahmini ve gereksiz cihaz izinleri kapalı", () => {
    const h = securityHeaders(base);
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toContain("camera=()");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
  });
});

describe("genel istek sınırı", () => {
  it("istek türünü ayırır", () => {
    const nav = new Headers({ "sec-fetch-mode": "navigate" });
    const bg = new Headers({ "sec-fetch-mode": "cors" });
    expect(requestKind("GET", "/arsiv", nav)).toBe("page");
    expect(requestKind("GET", "/arsiv", new Headers())).toBe("page");
    expect(requestKind("GET", "/arsiv", bg)).toBe("prefetch");
    expect(requestKind("GET", "/api/dosyalar/x", bg)).toBe("api");
    expect(requestKind("POST", "/giris", nav)).toBe("write");
    expect(requestKind("DELETE", "/api/x", bg)).toBe("write");
  });

  it("sınırı aşan isteği durdurur ve bekleme süresini söyler", () => {
    const limiter = createRequestLimiter(60_000);
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(limiter.check("write:1.2.3.4", 3, t).ok).toBe(true);
    const blocked = limiter.check("write:1.2.3.4", 3, t + 15_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBe(45);
  });

  it("pencere dolunca sayaç sıfırlanır; IP'ler birbirini etkilemez", () => {
    const limiter = createRequestLimiter(60_000);
    const t = 5_000_000;
    for (let i = 0; i < 4; i++) limiter.check("page:a", 3, t);
    expect(limiter.check("page:a", 3, t).ok).toBe(false);
    expect(limiter.check("page:b", 3, t).ok).toBe(true);
    expect(limiter.check("page:a", 3, t + 60_000).ok).toBe(true);
  });

  it("IP olarak vekilin eklediği en sağdaki değeri kullanır", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6, 10.0.0.7" }))).toBe("10.0.0.7");
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("dosya deposu kökeni", () => {
  it("imzalı görsel adresleri için depo kökenine izin verilir, yol ve sorgu atılır", () => {
    expect(storageOriginFrom("http://localhost:9000")).toBe("http://localhost:9000");
    expect(storageOriginFrom("https://abc.r2.cloudflarestorage.com/kova?x=1")).toBe("https://abc.r2.cloudflarestorage.com");
    expect(storageOriginFrom("ftp://depo.local")).toBeNull();
    expect(storageOriginFrom("gecersiz")).toBeNull();
    expect(storageOriginFrom(undefined)).toBeNull();
  });

  it("depo kökeni yalnızca img-src ve media-src'ye eklenir", () => {
    const csp = contentSecurityPolicy({ gamesOrigin: "https://oyun.example.org", https: true, dev: false, storageOrigin: "https://depo.example.org" });
    expect(csp).toContain("img-src 'self' data: blob: https://depo.example.org");
    expect(csp).toContain("media-src 'self' blob: https://depo.example.org");
    expect(csp).toMatch(/script-src 'self' 'unsafe-inline'(;|$)/);
    expect(csp).toContain("connect-src 'self';");
  });
});
