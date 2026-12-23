import { describe, expect, it } from "vitest";
import {
  contentTypeFor,
  GAME_IFRAME_SANDBOX,
  gameFileHeaders,
  isSafeEntryName,
  planHtml5Extraction,
  ZIP_LIMITS,
} from "@/modules/games/html5";
import { resolveGamesOrigin } from "@/modules/games/origin";
import { effectiveFinalVersion, gameSchema, isLocked, linkVersionSchema, parseCredits, submissionWindow } from "@/modules/games/rules";
import { createGameToken, verifyGameToken } from "@/modules/games/token";

const kb = 1024;

describe("teslim süresi (kabul testi 13)", () => {
  const start = new Date("2027-03-20T09:00:00Z");
  const deadline = new Date("2027-03-22T18:00:00Z");

  it("yarışma süresince açık, son tarih anı dahil", () => {
    expect(submissionWindow(start, deadline, new Date("2027-03-21T12:00:00Z"))).toEqual({ open: true });
    expect(submissionWindow(start, deadline, deadline)).toEqual({ open: true });
  });

  it("son tarihten bir saniye sonra yeni sürüm reddedilir", () => {
    const result = submissionWindow(start, deadline, new Date(deadline.getTime() + 1000));
    expect(result).toMatchObject({ open: false, reason: "deadline_passed" });
  });

  it("süre uzatılmışsa uzatılmış tarihe kadar açıktır", () => {
    const extended = new Date("2027-03-22T20:00:00Z");
    expect(submissionWindow(start, extended, new Date("2027-03-22T19:00:00Z")).open).toBe(true);
  });

  it("yarışma başlamadan ve takvim yokken kapalı", () => {
    expect(submissionWindow(start, deadline, new Date("2027-03-19T00:00:00Z"))).toMatchObject({ open: false, reason: "not_started" });
    expect(submissionWindow(null, null, new Date())).toMatchObject({ open: false, reason: "no_schedule" });
  });

  it("kesinleşen oyun kilitlidir", () => {
    expect(isLocked("DRAFT")).toBe(false);
    expect(isLocked("FINALIZED")).toBe(true);
    expect(isLocked("PUBLISHED")).toBe(true);
  });

  it("jüriye giden sürüm: kesinleşen ya da en son yüklenen", () => {
    const versions = [
      { id: "a", number: 1 },
      { id: "b", number: 3 },
      { id: "c", number: 2 },
    ];
    expect(effectiveFinalVersion("a", versions)?.id).toBe("a");
    expect(effectiveFinalVersion(null, versions)?.id).toBe("b");
    expect(effectiveFinalVersion(null, [])).toBeNull();
  });
});

describe("HTML5 zip kontrolleri (kabul testi 23)", () => {
  it("kökünde index.html olan zip'i kabul eder", () => {
    const plan = planHtml5Extraction(
      [
        { name: "index.html", originalSize: 2 * kb },
        { name: "js/game.js", originalSize: 40 * kb },
        { name: "assets/", originalSize: 0 },
      ],
      20 * kb,
    );
    expect(plan).toEqual({
      ok: true,
      entryPath: "index.html",
      totalBytes: 42 * kb,
      files: [
        { source: "index.html", target: "index.html" },
        { source: "js/game.js", target: "js/game.js" },
      ],
    });
  });

  it("tek klasörün içinde paketlenmiş zip'te klasörü atar", () => {
    const plan = planHtml5Extraction(
      [
        { name: "build/index.html", originalSize: kb },
        { name: "build/game.wasm", originalSize: 10 * kb },
        { name: "__MACOSX/build/._index.html", originalSize: 1 },
      ],
      8 * kb,
    );
    expect(plan.ok && plan.files.map((f) => f.target)).toEqual(["index.html", "game.wasm"]);
  });

  it("index.html yoksa reddeder", () => {
    expect(planHtml5Extraction([{ name: "game.js", originalSize: kb }], kb)).toMatchObject({ ok: false });
  });

  it("../ ile dışarı çıkan, mutlak ve ters bölülü yolları reddeder", () => {
    for (const name of ["../../etc/passwd", "a/../../x", "/etc/passwd", "C:/Windows/x", "a\\b.js", "./index.html"]) {
      expect(isSafeEntryName(name)).toBe(false);
      expect(planHtml5Extraction([{ name: "index.html", originalSize: 1 }, { name, originalSize: 1 }], 10)).toMatchObject({ ok: false });
    }
    expect(isSafeEntryName("assets/img/oyuncu.png")).toBe(true);
  });

  it("zip bombasını reddeder (çok yüksek sıkıştırma oranı)", () => {
    const plan = planHtml5Extraction([{ name: "index.html", originalSize: 40 * 1024 * kb }], 10 * kb);
    expect(plan).toMatchObject({ ok: false, error: expect.stringContaining("zip bombası") });
  });

  it("boyut ve dosya sayısı sınırlarını uygular", () => {
    expect(planHtml5Extraction([{ name: "index.html", originalSize: ZIP_LIMITS.maxFileBytes + 1 }], ZIP_LIMITS.maxFileBytes)).toMatchObject({ ok: false });
    const many = Array.from({ length: ZIP_LIMITS.maxEntries + 1 }, (_, i) => ({ name: i === 0 ? "index.html" : `f${i}.js`, originalSize: 1 }));
    expect(planHtml5Extraction(many, 100 * kb)).toMatchObject({ ok: false });
  });

  it("çalıştırılabilir dosyaları kabul etmez", () => {
    expect(planHtml5Extraction([{ name: "index.html", originalSize: 1 }, { name: "setup.exe", originalSize: 1 }], 10)).toMatchObject({ ok: false });
    expect(planHtml5Extraction([{ name: "index.html", originalSize: 1 }, { name: "api.php", originalSize: 1 }], 10)).toMatchObject({ ok: false });
  });
});

describe("oyunun sunulması (kabul testi 23)", () => {
  it("iframe yalnızca betik çalıştırabilir, aynı köken izni yoktur", () => {
    expect(GAME_IFRAME_SANDBOX).toBe("allow-scripts");
    expect(GAME_IFRAME_SANDBOX).not.toContain("allow-same-origin");
    expect(GAME_IFRAME_SANDBOX).not.toContain("allow-top-navigation");
  });

  it("cevap başlıkları dosyayı ayrı kökende çalıştırır ve yalnızca uygulamaya gömülmesine izin verir", () => {
    const headers = gameFileHeaders("index.html", "https://gamejam.ornek.com");
    expect(headers["Content-Security-Policy"]).toBe("sandbox allow-scripts; frame-ancestors https://gamejam.ornek.com");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Content-Type"]).toBe("text/html; charset=utf-8");
  });

  it("dosya türünü uzantıdan verir, bilinmeyeni indirme olarak gönderir", () => {
    expect(contentTypeFor("game.wasm")).toBe("application/wasm");
    expect(contentTypeFor("data.pck")).toBe("application/octet-stream");
  });

  it("oyun adresi uygulama adresinden farklı kökendir", () => {
    expect(resolveGamesOrigin("http://localhost:3000", undefined)).toBe("http://127.0.0.1:3000");
    expect(resolveGamesOrigin("https://gamejam.ornek.com", "https://games.ornek.com/")).toBe("https://games.ornek.com");
  });
});

describe("oyun dosyası bağlantısı", () => {
  const secret = "test-secret";
  const now = new Date("2027-03-20T10:00:00Z");

  it("imzalı bağlantıyı kabul eder, süresi dolunca reddeder", () => {
    const token = createGameToken(secret, "v123", now, 60_000);
    expect(verifyGameToken(secret, token, now)).toEqual({ ok: true, versionId: "v123" });
    expect(verifyGameToken(secret, token, new Date(now.getTime() + 61_000))).toEqual({ ok: false, reason: "expired" });
  });

  it("başka sürüme çevrilmiş ya da değiştirilmiş bağlantıyı reddeder", () => {
    const token = createGameToken(secret, "v123", now);
    const [, exp, sig] = token.split(".");
    expect(verifyGameToken(secret, `v999.${exp}.${sig}`, now)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyGameToken("baska-anahtar", token, now)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyGameToken(secret, "bozuk", now)).toEqual({ ok: false, reason: "malformed" });
  });
});

describe("oyun formu", () => {
  const valid = { title: "Gölge Döngüsü", description: "Gölgenle birlikte oynadığın bir bulmaca oyunu." };

  it("zorunlu alanları ve adres biçimlerini kontrol eder", () => {
    expect(gameSchema.safeParse(valid).success).toBe(true);
    expect(gameSchema.safeParse({ ...valid, description: "kısa" }).success).toBe(false);
    expect(gameSchema.safeParse({ ...valid, videoUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(gameSchema.safeParse({ ...valid, githubUrl: "https://example.com/a/b" }).success).toBe(false);
    expect(linkVersionSchema.safeParse({ linkUrl: "http://itch.io/x" }).success).toBe(false);
  });

  it("üye görevlerini yalnızca takım üyeleri için okur", () => {
    const form: Record<string, string> = { role_a: " Programlama ", role_b: "", role_x: "Saldırgan" };
    expect(parseCredits((n) => form[n] ?? null, ["a", "b"])).toEqual([{ userId: "a", role: "Programlama" }]);
  });
});
