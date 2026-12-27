// Testlerin yalnızca yerel servislere bağlanması (tests/guard/local-only.ts).

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertLocalOnly, GUARDED_KEYS, hostOf, isLocalHost, nextProductionEnv, nonLocalTargets } from "../guard/local-only";

const local = {
  DATABASE_URL: "postgresql://gamejam:gamejam_dev@localhost:5432/gamejam",
  TEST_DATABASE_URL: "postgresql://gamejam:gamejam_dev@127.0.0.1:5433/gamejam_test",
  S3_ENDPOINT: "http://localhost:9000",
  SMTP_HOST: "localhost",
  MAILPIT_URL: "http://localhost:8025",
  CLAMAV_HOST: "localhost",
  APP_URL: "http://localhost:3000",
  GAMES_ORIGIN: "http://127.0.0.1:3000",
};

describe("yerel adres denetimi", () => {
  it("yerel sunucu adlarını tanır", () => {
    for (const h of ["localhost", "LOCALHOST", "127.0.0.1", "127.1.2.3", "::1", "[::1]", "app.localhost"]) expect(isLocalHost(h), h).toBe(true);
    for (const h of ["aws-0-eu-central-1.pooler.supabase.com", "smtp.gmail.com", "gamejam-site.vercel.app", "localhost.example.com", "10.0.0.5", "0.0.0.0"]) {
      expect(isLocalHost(h), h).toBe(false);
    }
  });

  it("URL'den ve çıplak sunucu adından host'u okur", () => {
    expect(hostOf("postgresql://u:p@db.example.com:6543/postgres?sslmode=require")).toBe("db.example.com");
    expect(hostOf("smtp.gmail.com")).toBe("smtp.gmail.com");
    expect(hostOf("localhost:1025")).toBe("localhost");
    expect(hostOf("  ")).toBeNull();
  });

  it("yerel ayarlarla geçer; boş değişkenler sorun değildir", () => {
    expect(nonLocalTargets({ ...local, SUPABASE_URL: "", SMTP_HOST: "" })).toEqual([]);
    expect(() => assertLocalOnly(local, "Test")).not.toThrow();
  });

  it("canlı veritabanı, depo ya da e-posta adresiyle testler başlamaz; hata değeri değil yalnızca adı ve host'u yazar", () => {
    const secret = "cok-gizli-sifre";
    const env = {
      ...local,
      DATABASE_URL: `postgresql://postgres.proje:${secret}@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`,
      SUPABASE_URL: "https://proje.supabase.co",
      SMTP_HOST: "smtp.gmail.com",
    };
    expect(nonLocalTargets(env).map((t) => t.key)).toEqual(["DATABASE_URL", "SUPABASE_URL", "SMTP_HOST"]);
    let message = "";
    try {
      assertLocalOnly(env, "Vitest");
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain("DATABASE_URL: aws-0-eu-central-1.pooler.supabase.com");
    expect(message).toContain("SMTP_HOST: smtp.gmail.com");
    expect(message).not.toContain(secret);
  });

  it("denetlenen değişkenler veritabanı, depo, e-posta ve test adresini kapsar", () => {
    for (const key of ["DATABASE_URL", "TEST_DATABASE_URL", "DIRECT_URL", "S3_ENDPOINT", "SUPABASE_URL", "SMTP_HOST", "MAILPIT_URL", "E2E_BASE_URL"]) {
      expect(GUARDED_KEYS, key).toContain(key);
    }
  });

  it("okunamayan dolu bir adres yerel sayılmaz", () => {
    expect(nonLocalTargets({ S3_ENDPOINT: "http://" })).toEqual([{ key: "S3_ENDPOINT", host: "(okunamadı)" }]);
  });
});

describe("next start'ın yüklediği ortam dosyaları", () => {
  it(".env.production.local'deki canlı adres yakalanır; süreç ortamı dosyadan önceliklidir", () => {
    const dir = mkdtempSync(join(tmpdir(), "gj-env-"));
    try {
      writeFileSync(join(dir, ".env"), 'DATABASE_URL="postgresql://u:p@localhost:5432/db"\nS3_ENDPOINT="http://localhost:9000"\n');
      writeFileSync(join(dir, ".env.production.local"), 'SUPABASE_URL="https://proje.supabase.co"\nS3_ENDPOINT="https://proje.storage.supabase.co/storage/v1/s3"\n');
      writeFileSync(join(dir, ".env.canli"), 'DATABASE_URL="postgresql://u:p@db.supabase.com:6543/postgres"\n');
      const files = nextProductionEnv(dir);
      expect(files.DATABASE_URL).toContain("localhost"); // .env.canli yüklenmez
      expect(nonLocalTargets(files).map((t) => t.key).sort()).toEqual(["S3_ENDPOINT", "SUPABASE_URL"]);
      // Süreç ortamı yerelse ve dosyadakini geçersiz kılıyorsa sorun yok; SUPABASE_URL ise hâlâ dosyadan gelir.
      expect(nonLocalTargets({ ...files, S3_ENDPOINT: "http://localhost:9000" }).map((t) => t.key)).toEqual(["SUPABASE_URL"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("Vitest ve Playwright başlamadan önce denetim çalışır", () => {
    const vitest = readFileSync(join(process.cwd(), "vitest.config.mts"), "utf8");
    expect(vitest.match(/globalSetup: \[LOCAL_ONLY\]/g)).toHaveLength(2);
    expect(vitest).toContain('const LOCAL_ONLY = "tests/guard/vitest-global-setup.ts"');
    expect(readFileSync(join(process.cwd(), "playwright.config.ts"), "utf8")).toContain('globalSetup: "./tests/guard/playwright-global-setup.ts"');
    expect(readFileSync(join(process.cwd(), "tests/guard/playwright-global-setup.ts"), "utf8")).toContain("nextProductionEnv(process.cwd())");
  });
});
