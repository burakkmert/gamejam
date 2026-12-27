// Google Cloud Run + Supabase yayını için yapılan ayarlar: arka plan işleri, bağlantı havuzu, S3 uç noktası,
// demo adresleri, örnek veri koruması ve yayın dosyaları.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { backgroundMode } from "@/lib/background";
import { poolConfig } from "@/lib/db-pool";
import { parseEnv } from "@/lib/env-schema";
import { DEMO_ADDRESS_NOT_SENT, isDemoAddress } from "@/lib/mail/demo-address";
import { NEVER_RETRY, processEmailQueue, type QueueRow, type QueueStore } from "@/lib/mail/queue-core";
import { storageOriginFrom } from "@/lib/security-headers";
import { s3ClientConfig } from "@/lib/storage/s3-config";
import { DEFAULT_DEMO_PASSWORD, seedBlocker } from "../../prisma/seed-guard";

const root = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("arka plan işleri (BACKGROUND_JOBS)", () => {
  it("yalnızca \"cron\" değeri zamanlanmış işe bırakır; boş ya da başka değer bugünkü gibi", () => {
    expect(backgroundMode(undefined)).toBe("after");
    expect(backgroundMode("")).toBe("after");
    expect(backgroundMode("cron")).toBe("cron");
    expect(backgroundMode(" CRON ")).toBe("cron");
    expect(backgroundMode("hemen")).toBe("after");
  });

  async function flushWith(value: string, smtp = true) {
    vi.stubEnv("BACKGROUND_JOBS", value);
    // E-posta gönderimi açık: SMTP_HOST ve MAIL_FROM tanımlı (lib/mail/status.ts).
    vi.stubEnv("SMTP_HOST", smtp ? "localhost" : "");
    vi.stubEnv("MAIL_FROM", smtp ? "Game Jam <noreply@gamejam.local>" : "");
    const after = vi.fn();
    vi.doMock("next/server", () => ({ after }));
    vi.doMock("@/lib/mail/smtp", () => ({ smtpMailer: { send: vi.fn() } }));
    vi.doMock("@/lib/mail/queue", () => ({ sendQueuedEmails: vi.fn() }));
    const { flushEmailsAfterResponse } = await import("@/lib/mail/dispatch");
    flushEmailsAfterResponse();
    return after;
  }

  it("cron kipinde cevaptan sonra e-posta gönderilmez (kuyrukta kalır)", async () => {
    expect(await flushWith("cron")).not.toHaveBeenCalled();
  });

  it("değişken yokken e-postalar bugünkü gibi cevaptan hemen sonra gönderilir", async () => {
    expect(await flushWith("")).toHaveBeenCalledTimes(1);
  });

  it("SMTP ayarı yokken cevaptan sonra gönderim denenmez (e-postalar kuyrukta bekler)", async () => {
    expect(await flushWith("", false)).not.toHaveBeenCalled();
  });

  it("cron kipinde GitHub yenilemesi cevaptan sonra çalışmaz", async () => {
    vi.stubEnv("BACKGROUND_JOBS", "cron");
    const after = vi.fn();
    vi.doMock("next/server", () => ({ after }));
    vi.doMock("@/lib/db", () => ({ prisma: {} }));
    const { refreshGithubAfterResponse } = await import("@/modules/applications/evaluation");
    refreshGithubAfterResponse(["octocat"], "etkinlik");
    expect(after).not.toHaveBeenCalled();
  });

  it("ortam şeması BACKGROUND_JOBS için yalnızca boş ya da \"cron\" kabul eder", () => {
    const base = validEnv();
    expect(parseEnv({ ...base, BACKGROUND_JOBS: "cron" }).BACKGROUND_JOBS).toBe("cron");
    expect(parseEnv({ ...base, BACKGROUND_JOBS: "" }).BACKGROUND_JOBS).toBe("");
    expect(() => parseEnv({ ...base, BACKGROUND_JOBS: "hemen" })).toThrow(/BACKGROUND_JOBS/);
  });

  it("zamanlanmış iş uç noktası ve elle çalıştırma betiği aynı iş listesini kullanır", () => {
    expect(read("src/app/api/cron/jobs/route.ts")).toContain("runScheduledJobs(");
    expect(read("scripts/run-jobs.ts")).toContain("runScheduledJobs(");
  });
});

function validEnv(): Record<string, string> {
  return {
    APP_URL: "http://localhost:3000",
    DATABASE_URL: "postgresql://u:p@localhost:5432/db",
    S3_ENDPOINT: "http://localhost:9000",
    S3_REGION: "us-east-1",
    S3_ACCESS_KEY: "key",
    S3_SECRET_KEY: "secret",
    S3_BUCKET_PUBLIC: "public",
    S3_BUCKET_PRIVATE: "private",
    SMTP_HOST: "localhost",
    SMTP_PORT: "1025",
    MAIL_FROM: "Game Jam <noreply@gamejam.local>",
  };
}

describe("veritabanı bağlantı havuzu (DB_POOL_MAX)", () => {
  const url = "postgresql://u:p@db.example.org:6543/postgres?uselibpqcompat=true&sslmode=require";

  it("boşsa sürücünün varsayılanı kalır", () => {
    expect(poolConfig({ DATABASE_URL: url })).toEqual({ connectionString: url });
    expect(poolConfig({ DATABASE_URL: url, DB_POOL_MAX: "" })).toEqual({ connectionString: url });
  });

  it("verilmişse havuzun üst sınırı olur; geçersiz değer yok sayılır", () => {
    expect(poolConfig({ DATABASE_URL: url, DB_POOL_MAX: "3" })).toEqual({ connectionString: url, max: 3 });
    expect(poolConfig({ DATABASE_URL: url, DB_POOL_MAX: "0" })).toEqual({ connectionString: url });
    expect(poolConfig({ DATABASE_URL: url, DB_POOL_MAX: "üç" })).toEqual({ connectionString: url });
  });

  it("ortam şemasında tanımlıdır ve geçersiz değeri reddeder", () => {
    expect(parseEnv({ ...validEnv(), DB_POOL_MAX: "5" }).DB_POOL_MAX).toBe(5);
    expect(parseEnv({ ...validEnv(), DB_POOL_MAX: "" }).DB_POOL_MAX).toBe("");
    expect(() => parseEnv({ ...validEnv(), DB_POOL_MAX: "0" })).toThrow(/DB_POOL_MAX/);
  });
});

describe("S3: yol içeren uç nokta ve sağlama toplamı", () => {
  const supabase = {
    S3_ENDPOINT: "https://proje.storage.supabase.co/storage/v1/s3",
    S3_REGION: "eu-central-1",
    S3_ACCESS_KEY: "deneme-anahtar",
    S3_SECRET_KEY: "deneme-gizli",
  };

  it("sağlama toplamı yalnızca gerektiğinde hesaplanır ve doğrulanır; yol biçimi açık", () => {
    const c = s3ClientConfig(supabase);
    expect(c).toMatchObject({ forcePathStyle: true, requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED" });
  });

  it("süreli bağlantı Supabase yolunu korur", async () => {
    const client = new S3Client(s3ClientConfig(supabase));
    const url = new URL(await getSignedUrl(client, new GetObjectCommand({ Bucket: "ozel", Key: "a/b.pdf" }), { expiresIn: 60 }));
    expect(url.origin).toBe("https://proje.storage.supabase.co");
    expect(url.pathname).toBe("/storage/v1/s3/ozel/a/b.pdf");
    expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
  });

  it("yükleme isteği Supabase yoluna gider ve sağlama toplamı başlığı eklenmez", async () => {
    const client = new S3Client(s3ClientConfig(supabase));
    let captured: { hostname: string; path: string; headers: Record<string, string> } | null = null;
    client.middlewareStack.add(
      () => async (args) => {
        captured = args.request as typeof captured;
        return { output: { $metadata: {} }, response: {} } as never;
      },
      { step: "finalizeRequest", priority: "low", name: "istegiYakala" },
    );
    await client.send(new PutObjectCommand({ Bucket: "acik", Key: "kapak.png", Body: new Uint8Array([1, 2, 3]), ContentType: "image/png" }));
    expect(captured).not.toBeNull();
    const req = captured as unknown as { hostname: string; path: string; headers: Record<string, string> };
    expect(req.hostname).toBe("proje.storage.supabase.co");
    expect(req.path).toBe("/storage/v1/s3/acik/kapak.png");
    const names = Object.keys(req.headers).map((h) => h.toLowerCase());
    expect(names.some((h) => h.startsWith("x-amz-checksum-"))).toBe(false);
    expect(names).not.toContain("x-amz-sdk-checksum-algorithm");
  });

  it("uygulamanın istemcisi ve yedekleme betiği aynı ayarı kullanır", async () => {
    for (const [k, v] of Object.entries({ ...supabase, S3_BUCKET_PUBLIC: "acik", S3_BUCKET_PRIVATE: "ozel" })) vi.stubEnv(k, v);
    const { signedDownloadUrl } = await import("@/lib/storage/s3");
    const url = new URL(await signedDownloadUrl("PRIVATE", "t/x.pdf", { fileName: "x.pdf", inline: true }));
    expect(url.pathname).toBe("/storage/v1/s3/ozel/t/x.pdf");
    expect(read("scripts/backup-common.ts")).toContain("new S3Client(s3ClientConfig())");
  });

  it("CSP'ye yalnızca kaynak (origin) yazılır; yol atılır", () => {
    expect(storageOriginFrom(supabase.S3_ENDPOINT)).toBe("https://proje.storage.supabase.co");
  });
});

describe("demo adresleri (gamejam.local) canlıda gönderilmez", () => {
  it("https adreste gamejam.local ve alt alan adları demo sayılır; yerelde (http) değil", () => {
    const live = "https://gamejam.ornek.edu.tr";
    expect(isDemoAddress("ogrenci@gamejam.local", live)).toBe(true);
    expect(isDemoAddress("Ayse@OGR.GameJam.Local", live)).toBe(true);
    expect(isDemoAddress("ali@int.gamejam.local", live)).toBe(true);
    expect(isDemoAddress("ali@gamejam.local.ornek.com", live)).toBe(false);
    expect(isDemoAddress("ali@notgamejam.local", live)).toBe(false);
    expect(isDemoAddress("ali@ornek.edu.tr", live)).toBe(false);
    expect(isDemoAddress("ogrenci@gamejam.local", "http://localhost:3000")).toBe(false);
  });

  function memoryStore(row: QueueRow, skip: (r: QueueRow) => string | null) {
    const failures: { attempts: number; error: string; retryAt: Date }[] = [];
    let current = { ...row };
    let retryAt = new Date(0);
    const store: QueueStore = {
      async findDue(now) {
        return current.status !== "SENT" && retryAt <= now ? [current] : [];
      },
      async claim() {
        return true;
      },
      async markSent(_id, attempts) {
        current = { ...current, status: "SENT", attempts };
      },
      async markFailed(_id, attempts, error, at) {
        failures.push({ attempts, error, retryAt: at });
        current = { ...current, status: "FAILED", attempts };
        retryAt = at;
      },
      skipReason: skip,
    };
    return { store, failures };
  }

  it("kuyruk demo adresine göndermez, nedeni yazar ve kendiliğinden yeniden denemez", async () => {
    const row: QueueRow = { id: "e1", to: "ogrenci@gamejam.local", subject: "s", text: "t", html: null, status: "PENDING", attempts: 0 };
    const { store, failures } = memoryStore(row, (r) => (isDemoAddress(r.to, "https://gamejam.ornek.edu.tr") ? DEMO_ADDRESS_NOT_SENT : null));
    const send = vi.fn();
    const now = new Date("2027-03-01T10:00:00Z");
    expect(await processEmailQueue({ send }, store, { now })).toEqual({ sent: 0, failed: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(failures).toEqual([{ attempts: 1, error: DEMO_ADDRESS_NOT_SENT, retryAt: NEVER_RETRY }]);
    expect(DEMO_ADDRESS_NOT_SENT.toLocaleLowerCase("tr")).toContain("demo adresi, gönderilmedi");
    // Bir yıl sonra bile zamanlanmış iş yeniden denemez.
    const later = new Date("2028-03-01T10:00:00Z");
    expect(await processEmailQueue({ send }, store, { now: later })).toEqual({ sent: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("demo olmayan adres aynı kuyrukta normal gönderilir", async () => {
    const row: QueueRow = { id: "e2", to: "ogrenci@ornek.edu.tr", subject: "s", text: "t", html: null, status: "PENDING", attempts: 0 };
    const { store } = memoryStore(row, (r) => (isDemoAddress(r.to, "https://gamejam.ornek.edu.tr") ? DEMO_ADDRESS_NOT_SENT : null));
    const send = vi.fn();
    expect(await processEmailQueue({ send }, store)).toEqual({ sent: 1, failed: 0 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("veritabanı şeması değişmedi; e-postalar ekranı nedeni hata olarak değil neden olarak gösterir", () => {
    expect(read("src/app/yonetim/etkinlikler/[slug]/epostalar/page.tsx")).toContain("DEMO_ADDRESS_NOT_SENT");
    expect(read("src/lib/mail/smtp.ts")).toContain("isDemoAddress(message.to, appUrl())");
  });
});

describe("örnek veri koruması (prisma/seed.ts)", () => {
  const remote = "postgresql://postgres.abc:x@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?uselibpqcompat=true&sslmode=require";

  it("yerel veritabanında her zaman yazılır", () => {
    expect(seedBlocker({ DATABASE_URL: "postgresql://u:p@localhost:5432/gamejam" })).toBeNull();
    expect(seedBlocker({ DATABASE_URL: "postgresql://u:p@127.0.0.1:5433/test", DEMO_PASSWORD: "" })).toBeNull();
  });

  it("yerel olmayan veritabanında şifre boşsa ya da README'deki varsayılansa durur", () => {
    expect(seedBlocker({ DATABASE_URL: remote })).toMatch(/DEMO_PASSWORD boş/);
    expect(seedBlocker({ DATABASE_URL: remote, DEMO_PASSWORD: "  " })).toMatch(/DEMO_PASSWORD boş/);
    expect(seedBlocker({ DATABASE_URL: remote, DEMO_PASSWORD: DEFAULT_DEMO_PASSWORD })).toMatch(/varsayılan/);
    expect(seedBlocker({ DATABASE_URL: "postgresql://u:p@localhost.ornek.com:5432/x" })).toMatch(/yerel değil/);
  });

  it("yerel olmayan veritabanında farklı bir şifreyle yazılır", () => {
    expect(seedBlocker({ DATABASE_URL: remote, DEMO_PASSWORD: "uzun-ve-rastgele-bir-deger-9f3a" })).toBeNull();
  });

  it("README'deki şifre ile koruma aynı değeri kullanır; seed hiçbir şey yazmadan önce denetler", () => {
    expect(read("README.md")).toContain(DEFAULT_DEMO_PASSWORD);
    const seed = read("prisma/seed.ts");
    const main = seed.slice(seed.indexOf("async function main()"));
    expect(main.indexOf("seedBlocker(")).toBeGreaterThan(-1);
    expect(main.indexOf("seedBlocker(")).toBeLessThan(main.indexOf("await seed"));
  });
});

describe("yayın dosyaları", () => {
  it("next.config: proxy gövde sınırı 30 MB (server action sınırıyla aynı)", () => {
    expect(read("next.config.ts")).toMatch(/proxyClientMaxBodySize:\s*"30mb"/);
  });

  it("Dockerfile: iki aşamada da openssl ve ca-certificates kurulur", () => {
    const stages = read("Dockerfile").split(/^FROM /m).slice(1);
    expect(stages).toHaveLength(2);
    for (const stage of stages) expect(stage).toMatch(/apt-get install[^\n]*openssl[^\n]*ca-certificates/);
  });

  it("cloudbuild.yaml: APP_URL derleme argümanı, europe-west1 Artifact Registry, _TAG etiketi", () => {
    const yaml = read("cloudbuild.yaml");
    expect(yaml).toContain("APP_URL=${_APP_URL}");
    expect(yaml).toContain("europe-west1-docker.pkg.dev/$PROJECT_ID/gamejam/site:${_TAG}");
  });

  it(".gcloudignore: gizli dosyalar ve büyük klasörler gönderilmez", () => {
    const lines = read(".gcloudignore").split(/\r?\n/);
    for (const p of [".env*", ".git", "node_modules", ".next"]) expect(lines).toContain(p);
  });

  it("gcp-yayin.sh: güvenli kip, eksik ayarda durur, iki servis aynı imajla ve istenen ayarlarla", () => {
    const sh = read("scripts/gcp-yayin.sh");
    expect(sh).toContain("set -euo pipefail");
    expect(sh).toContain("~/gamejam-env.yaml".replace("~", "${HOME}"));
    expect(sh).toMatch(/grep -q "DOLDUR"/);
    expect(sh).toContain("git rev-parse --short HEAD");
    expect(sh).toContain("gcloud builds submit");
    expect(sh).toContain("SERVICES=(gamejam gamejam-oyun)");
    for (const flag of ["--region \"$REGION\"", "--port 3000", "--memory 1Gi", "--cpu 1", "--min-instances 0", "--max-instances 1", "--timeout 300", "--allow-unauthenticated", "--env-vars-file \"$ENV_FILE\""]) {
      expect(sh).toContain(flag);
    }
    expect(sh).toContain('REGION="europe-west1"');
    expect(sh).toContain("/api/health");
    expect(sh).toContain("tail -n +3");
    // Ayar dosyasının içeriği ekrana basılmaz (yalnızca APP_URL okunur).
    expect(sh).not.toMatch(/cat\s+"?\$ENV_FILE/);
    expect(sh).not.toMatch(/set -x/);
  });
});
