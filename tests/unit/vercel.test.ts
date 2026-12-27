// Vercel + Supabase yayını: e-postanın sonradan açılması, doğrudan yükleme kuralları, oyun adresinin yalıtımı,
// istemci IP'si, veritabanı havuzu ve CSP.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/lib/env-schema";
import { getClientIp } from "@/lib/http/client-ip";
import { mailEnabled, mailNotice, mailSettings, mailStatusView, MAIL_DISABLED_NOTICE } from "@/lib/mail/status";
import { LINK_EXPIRED, NEVER_RETRY, processEmailQueue, type QueueRow, type QueueStore } from "@/lib/mail/queue-core";
import { poolConfig, SERVERLESS_IDLE_TIMEOUT_MS, SERVERLESS_POOL_MAX } from "@/lib/db-pool";
import { contentSecurityPolicy, uploadOriginFrom } from "@/lib/security-headers";
import { argsKey, checkPrepareRequest, maxBytesFor, safeContentType, UPLOAD_FIELDS } from "@/lib/storage/direct-upload-rules";
import { UPLOAD_OPERATIONS } from "@/lib/upload-progress";
import { isGamesHost } from "@/modules/games/origin";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

const baseEnv = {
  APP_URL: "https://gamejam.vercel.app",
  DATABASE_URL: "postgresql://u:p@db.example.com:6543/postgres",
  S3_ENDPOINT: "https://proje.storage.supabase.co/storage/v1/s3",
  S3_REGION: "eu-central-1",
  S3_ACCESS_KEY: "k",
  S3_SECRET_KEY: "s",
  S3_BUCKET_PUBLIC: "p",
  S3_BUCKET_PRIVATE: "q",
};

describe("e-posta sonradan açılabilir", () => {
  it("SMTP değişkenleri boşken ortam doğrulanır (site derlenir ve açılır)", () => {
    expect(() => parseEnv(baseEnv)).not.toThrow();
    expect(() => parseEnv({ ...baseEnv, SMTP_HOST: "", SMTP_PORT: "", MAIL_FROM: "" })).not.toThrow();
    expect(() => parseEnv({ ...baseEnv, SMTP_PORT: "abc" })).toThrow(/SMTP_PORT/);
  });

  it("SMTP_HOST ve MAIL_FROM birlikte varsa açık; port boşsa 587", () => {
    expect(mailEnabled({})).toBe(false);
    expect(mailEnabled({ SMTP_HOST: "smtp.gmail.com" })).toBe(false);
    expect(mailEnabled({ MAIL_FROM: "a@b.c" })).toBe(false);
    expect(mailSettings({ SMTP_HOST: " smtp.gmail.com ", MAIL_FROM: "Jam <a@b.c>" })).toEqual({
      host: "smtp.gmail.com",
      port: 587,
      user: "",
      pass: "",
      from: "Jam <a@b.c>",
    });
    expect(mailSettings({ SMTP_HOST: "h", SMTP_PORT: "465", MAIL_FROM: "f" })?.port).toBe(465);
  });

  it("kapalıyken ekranda 'gönderildi' denmez", () => {
    expect(mailNotice("Gönderildi.", undefined, {})).toBe(MAIL_DISABLED_NOTICE);
    expect(mailNotice("Gönderildi.", "Bekliyor.", {})).toBe("Bekliyor.");
    expect(mailNotice("Gönderildi.", undefined, { SMTP_HOST: "h", MAIL_FROM: "f" })).toBe("Gönderildi.");
    expect(MAIL_DISABLED_NOTICE).toMatch(/henüz açılmadı/);
  });

  it("yönetim panelindeki özet şifreyi göstermez", () => {
    const view = mailStatusView({ SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587", SMTP_USER: "okul@gmail.com", SMTP_PASS: "gizli-sifre-123", MAIL_FROM: "Jam <okul@gmail.com>" });
    expect(view).toEqual({ enabled: true, host: "smtp.gmail.com", port: 587, user: "okul@gmail.com", passwordSet: true, from: "Jam <okul@gmail.com>" });
    expect(JSON.stringify(view)).not.toContain("gizli-sifre-123");
    expect(read("src/app/yonetim/eposta/page.tsx")).not.toMatch(/SMTP_PASS|\.pass\b/);
  });

  it("kapalıyken kuyruk işlenmez: deneme hakkı harcanmaz", async () => {
    const findMany = vi.fn();
    vi.doMock("@/lib/db", () => ({ prisma: { emailMessage: { findMany, updateMany: vi.fn() } } }));
    const { sendQueuedEmails } = await import("@/lib/mail/queue");
    const send = vi.fn();
    expect(await sendQueuedEmails({ send }, { enabled: false })).toEqual({ sent: 0, failed: 0, disabled: true });
    expect(findMany).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("SMTP yokken gönderici bağlanmaya çalışmaz, anlaşılır hata verir", async () => {
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("MAIL_FROM", "");
    const { smtpMailer, MAIL_DISABLED_ERROR } = await import("@/lib/mail/smtp");
    await expect(smtpMailer.send({ to: "a@ornek.edu.tr", subject: "s", text: "t" })).rejects.toThrow(MAIL_DISABLED_ERROR);
  });

  function memoryStore(row: QueueRow) {
    const state = { ...row };
    const failed: { error: string; retryAt: Date }[] = [];
    const store: QueueStore = {
      async findDue() {
        return state.status === "PENDING" ? [{ ...state }] : [];
      },
      async claim(r) {
        if (state.status !== r.status || state.attempts !== r.attempts) return false;
        state.status = "SENDING";
        state.attempts++;
        return true;
      },
      async markSent() {
        state.status = "SENT";
      },
      async markFailed(_id, _a, error, retryAt) {
        state.status = "FAILED";
        failed.push({ error, retryAt });
      },
    };
    return { store, state, failed };
  }

  it("bağlantısının süresi dolmuş e-posta gönderilmez ve yeniden denenmez", async () => {
    const now = new Date("2027-03-01T10:00:00Z");
    const { store, failed } = memoryStore({
      id: "e1", to: "a@ornek.edu.tr", subject: "s", text: "t", html: null, status: "PENDING", attempts: 0,
      expiresAt: new Date("2027-03-01T09:59:59Z"),
    });
    const send = vi.fn();
    expect(await processEmailQueue({ send }, store, { now })).toEqual({ sent: 0, failed: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(failed).toEqual([{ error: LINK_EXPIRED, retryAt: NEVER_RETRY }]);
  });

  it("süresi dolmamış bağlantılı e-posta gönderilir", async () => {
    const now = new Date("2027-03-01T10:00:00Z");
    const { store, state } = memoryStore({
      id: "e2", to: "a@ornek.edu.tr", subject: "s", text: "t", html: null, status: "PENDING", attempts: 0,
      expiresAt: new Date("2027-03-02T10:00:00Z"),
    });
    const send = vi.fn(async () => undefined);
    expect(await processEmailQueue({ send }, store, { now })).toEqual({ sent: 1, failed: 0 });
    expect(state.status).toBe("SENT");
  });

  it("doğrulama ve şifre sıfırlama e-postaları bağlantının süresiyle kuyruğa yazılır", () => {
    expect(read("src/modules/accounts/register.ts").match(/encodeURIComponent\(token\)}`, expiresAt\)\)/g)?.length).toBe(2);
    expect(read("src/modules/auth/password.ts")).toMatch(/expiresAt,\r?\n\s*\}\);/);
    expect(read("src/modules/auth/password-store.ts")).toContain('queueMailer("auth.password_reset")');
    expect(read("src/lib/mail/queue.ts")).toContain("expiresAt: email.expiresAt ?? null");
  });

  it("e-posta sırası uygulamanın saatiyle yazılır (veritabanı saati ileri olsa da hemen gönderilir)", () => {
    expect(read("src/lib/mail/queue.ts")).toMatch(/sendAfter: new Date\(\)/);
  });
});

describe("doğrudan yükleme kuralları", () => {
  it("her yükleme işleminin dosya alanları tanımlı", () => {
    expect(Object.keys(UPLOAD_FIELDS).sort()).toEqual(Object.keys(UPLOAD_OPERATIONS).sort());
  });

  it("alan dışı, boş ve sınırı aşan dosya reddedilir; sınır dosya türünden gelir", () => {
    expect(maxBytesFor("basvuru", "transcript")).toBe(10 * 1024 * 1024);
    expect(maxBytesFor("oyun-surumu", "zip")).toBe(25 * 1024 * 1024);
    expect(maxBytesFor("basvuru", "zip")).toBeNull();
    expect(maxBytesFor("basvuru", "__proto__")).toBeNull();
    const ok = { field: "transcript", name: "t.pdf", size: 1000, type: "application/pdf" };
    expect(checkPrepareRequest("basvuru", ok)).toBeNull();
    expect(checkPrepareRequest("basvuru", { ...ok, field: "logo" })).toMatch(/alanı yok/);
    expect(checkPrepareRequest("basvuru", { ...ok, size: 0 })).toMatch(/boş/);
    expect(checkPrepareRequest("basvuru", { ...ok, size: 10 * 1024 * 1024 + 1 })).toMatch(/10 MB/);
    expect(checkPrepareRequest("galeri", { field: "file", name: "v.mp4", size: 20 * 1024 * 1024, type: "video/mp4" })).toBeNull();
  });

  it("4,5 MB'tan büyük dosyalar uygulama sunucusundan geçmez: form yalnızca yükleme kimliği gönderir", () => {
    const form = read("src/components/form.tsx");
    expect(form).toContain("PREPARE_ENDPOINT");
    expect(form).toContain('xhrSend("PUT", prepared.url, file');
    expect(form).toContain("data.delete(field)");
  });

  it("tarayıcının türü yalnızca güvenli bir MIME olarak kullanılır; argümanlar tek anahtar olur", () => {
    expect(safeContentType("application/pdf")).toBe("application/pdf");
    expect(safeContentType("text/html\r\nX-Evil: 1")).toBe("application/octet-stream");
    expect(safeContentType("")).toBe("application/octet-stream");
    expect(argsKey(["e1", "t1"])).toBe("e1\nt1");
  });

  it("CSP connect-src yalnızca yükleme kökenine açılır", () => {
    const supabase = { ...baseEnv, SUPABASE_URL: "https://proje.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_x" };
    expect(uploadOriginFrom(supabase)).toBe("https://proje.supabase.co");
    expect(uploadOriginFrom(baseEnv)).toBe("https://proje.storage.supabase.co");
    expect(uploadOriginFrom({ ...baseEnv, SUPABASE_URL: "https://proje.supabase.co" })).toBe("https://proje.storage.supabase.co");
    const csp = contentSecurityPolicy({ gamesOrigin: "https://oyun.vercel.app", uploadOrigin: "https://proje.supabase.co", https: true, dev: false });
    expect(csp).toContain("connect-src 'self' https://proje.supabase.co;");
    expect(contentSecurityPolicy({ gamesOrigin: "https://oyun.vercel.app", https: true, dev: false })).toContain("connect-src 'self';");
  });

  it("oyun dosyaları akış olarak gönderilir (4,5 MB yanıt sınırı)", () => {
    const route = read("src/app/oyun-dosyasi/[token]/[...path]/route.ts");
    expect(route).toContain("getGameObjectStream(");
    expect(route).not.toContain("getGameObject(");
  });
});

describe("oyun adresi ana siteden ayrı", () => {
  it("yalnızca oyun adresine gelen istekler tanınır", () => {
    const app = "https://gamejam.vercel.app";
    const games = "https://gamejam-oyun.vercel.app";
    expect(isGamesHost("gamejam-oyun.vercel.app", games, app)).toBe(true);
    expect(isGamesHost("GAMEJAM-OYUN.vercel.app", games, app)).toBe(true);
    expect(isGamesHost("gamejam.vercel.app", games, app)).toBe(false);
    expect(isGamesHost(null, games, app)).toBe(false);
    // Ayrı köken yoksa (aynı alan adı) hiçbir istek oyun adresi sayılmaz.
    expect(isGamesHost("gamejam.vercel.app", app, app)).toBe(false);
  });

  it("proxy oyun adresinde oyun dosyaları dışındaki her şeyi 404 yapar", () => {
    const proxy = read("src/proxy.ts");
    const gamesFiles = proxy.indexOf('pathname.startsWith("/oyun-dosyasi/")');
    const block = proxy.indexOf("isGamesHost(request.headers.get(\"host\"))");
    expect(gamesFiles).toBeGreaterThan(-1);
    expect(block).toBeGreaterThan(gamesFiles);
    expect(proxy.slice(block, block + 300)).toContain("status: 404");
  });
});

describe("Vercel uyumu", () => {
  it("istemci IP'si Vercel'de X-Vercel-Forwarded-For'dan, başka yerde en sağdaki X-Forwarded-For'dan okunur", () => {
    const headers = new Headers({ "x-forwarded-for": "6.6.6.6, 1.2.3.4", "x-vercel-forwarded-for": "9.9.9.9" });
    expect(getClientIp(headers, { VERCEL: "1" })).toBe("9.9.9.9");
    expect(getClientIp(headers, {})).toBe("1.2.3.4");
    expect(getClientIp(new Headers({ "x-forwarded-for": "1.2.3.4" }), { VERCEL: "1" })).toBe("1.2.3.4");
  });

  it("Vercel'de havuz küçük ve boştaki bağlantılar çabuk kapanır; DB_POOL_MAX önceliklidir", () => {
    const url = "postgresql://u:p@h:6543/db";
    expect(poolConfig({ DATABASE_URL: url, VERCEL: "1" })).toEqual({
      connectionString: url,
      max: SERVERLESS_POOL_MAX,
      idleTimeoutMillis: SERVERLESS_IDLE_TIMEOUT_MS,
    });
    expect(poolConfig({ DATABASE_URL: url, VERCEL: "1", DB_POOL_MAX: "2" }).max).toBe(2);
    expect(read("src/lib/db.ts")).toContain("attachDatabasePool(pool)");
  });

  it("vercel.json: bölge fra1, cron yok, yalnızca main yayınlanır", () => {
    const config = JSON.parse(read("vercel.json")) as { regions: string[]; crons?: unknown; git: { deploymentEnabled: Record<string, boolean> } };
    expect(config.regions).toEqual(["fra1"]);
    expect(config.crons).toBeUndefined();
    expect(config.git.deploymentEnabled).toEqual({ main: true, "**": false });
  });

  it("sertifika yazı tipleri fonksiyon paketine eklenir", () => {
    const next = read("next.config.ts");
    expect(next).toContain("outputFileTracingIncludes");
    expect(next).toContain("./assets/fonts/DejaVuSans.ttf");
    expect(next).toContain("./assets/fonts/DejaVuSans-Bold.ttf");
  });

  it("GitHub zamanlayıcısı kapalı; işler Supabase pg_cron ile çağrılır, anahtar Vault'ta", () => {
    expect(read(".github/workflows/zamanlanmis-isler.yml")).not.toMatch(/^\s*schedule:/m);
    const sql = read("supabase/cron.sql");
    expect(sql).toContain("cron.schedule(");
    expect(sql).toContain("'* * * * *'");
    expect(sql).toContain("vault.decrypted_secrets");
    expect(sql).not.toMatch(/Bearer [A-Za-z0-9+/=]{20,}/);
  });
});

describe("canlı ortam dosyası", () => {
  // Next.js yerelde .env, .env.local, .env.<mod> ve .env.<mod>.local dosyalarını kendiliğinden yükler.
  // Canlının anahtarları bu adlardan birinde durursa yerel `next start` (uçtan uca testler) canlı Supabase'e yazar.
  const NEXT_LOADED = /\.env\.(production|development|test)(\.local)?\b|\.env\.local\b/;

  it("belgeler ve yönetici komutu Next'in yüklemediği .env.canli dosyasını kullanır", () => {
    const docs = read("docs/deployment.md");
    expect(docs).toContain("npm run admin:create -- --env .env.canli");
    expect(read("scripts/create-admin.ts")).toContain("--env .env.canli");
    for (const line of docs.split("\n").filter((l) => /set -a|--env /.test(l))) {
      expect(line, line).not.toMatch(NEXT_LOADED);
    }
    expect(".env.canli").not.toMatch(NEXT_LOADED);
  });
});
