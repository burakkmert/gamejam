// Yükleme ilerlemesi: Origin denetimi, işlem/argüman doğrulaması, yüzde hesabı ve
// dosya yüklenen her formun ilerlemeli gönderime bağlı olduğu.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isSameOrigin, parseUploadTarget, UPLOAD_OPERATIONS, uploadPercent, uploadUrl } from "@/lib/upload-progress";

describe("isSameOrigin", () => {
  const app = "https://gamejam.example.edu";
  it.each([
    ["https://gamejam.example.edu", true],
    ["https://gamejam.example.edu:443", true],
    ["https://evil.example.com", false],
    ["http://gamejam.example.edu", false],
    ["https://gamejam.example.edu.evil.com", false],
    ["null", false],
    ["", false],
  ])("%s → %s", (origin, ok) => {
    expect(isSameOrigin(origin, app)).toBe(ok);
  });
  it("başlık yoksa reddeder", () => expect(isSameOrigin(null, app)).toBe(false));
});

describe("parseUploadTarget", () => {
  it("adresi geri okur", () => {
    const url = new URL(uploadUrl({ islem: "materyal", args: ["e1", "s1"] }), "http://x");
    expect(parseUploadTarget(url.searchParams)).toEqual({ islem: "materyal", args: ["e1", "s1"] });
  });
  it.each([
    ["islem=yok&a=e1", "tanımsız işlem"],
    ["islem=__proto__&a=e1", "nesne özelliği"],
    ["islem=galeri", "eksik argüman"],
    ["islem=galeri&a=e1&a=e2", "fazla argüman"],
    ["islem=galeri&a=", "boş argüman"],
    [`islem=galeri&a=${"x".repeat(201)}`, "çok uzun argüman"],
  ])("%s reddedilir (%s)", (query) => {
    expect(parseUploadTarget(new URLSearchParams(query))).toBeNull();
  });
});

describe("uploadPercent", () => {
  it.each([
    [0, 100, 0],
    [1, 3, 33],
    [99, 100, 99],
    [100, 100, 100],
    [150, 100, 100],
  ])("%d / %d → %d", (loaded, total, percent) => expect(uploadPercent(loaded, total)).toBe(percent));
  it("toplam bilinmiyorsa null", () => {
    expect(uploadPercent(10, 0)).toBeNull();
    expect(uploadPercent(10, Number.NaN)).toBeNull();
  });
});

describe("dosya yüklenen formlar", () => {
  const APP = join(process.cwd(), "src/app");
  const pages = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? pages(p) : n === "page.tsx" ? [p] : [];
    });

  /** Sayfadaki her <ActionForm ...>…</ActionForm> bloğu. */
  const forms = (text: string) => [...text.matchAll(/<ActionForm\b[\s\S]*?<\/ActionForm>/g)].map((m) => m[0]);

  const uploadForms = pages(APP).flatMap((path) =>
    forms(readFileSync(path, "utf8"))
      .filter((f) => f.includes("<FileField"))
      .map((f) => ({ path: path.slice(APP.length + 1).replaceAll("\\", "/"), form: f })),
  );

  it("her yükleme formu ilerlemeli gönderime bağlı ve işlemi tanımlı", () => {
    expect(uploadForms.length).toBeGreaterThanOrEqual(9);
    for (const { path, form } of uploadForms) {
      const match = /upload=\{\{ islem: "([^"]+)", args: \[([^\]]*)\] \}\}/.exec(form);
      expect(match, `${path} formunda upload yok`).not.toBeNull();
      const [, islem, args] = match!;
      expect(Object.keys(UPLOAD_OPERATIONS), path).toContain(islem);
      expect(args.split(",").length, `${path}: ${islem} argüman sayısı`).toBe(UPLOAD_OPERATIONS[islem as keyof typeof UPLOAD_OPERATIONS]);
    }
  });

  it("yükleme formunun action'ı route handler'ın çağırdığı action ile aynı", () => {
    const route = readFileSync(join(APP, "api/yukleme/route.ts"), "utf8");
    for (const { path, form } of uploadForms) {
      const action = /action=\{(\w+)\.bind/.exec(form)![1];
      const islem = /islem: "([^"]+)"/.exec(form)![1];
      const line = route.split("\n").find((l) => l.trimStart().startsWith(`${/^[a-z]+$/.test(islem) ? islem : `"${islem}"`}:`));
      expect(line, `${path}: route'ta ${islem} yok`).toBeDefined();
      expect(line, path).toContain(`${action}(`);
    }
  });

  it("yüzde sahte animasyondan değil XMLHttpRequest upload olayından gelir", () => {
    const form = readFileSync(join(process.cwd(), "src/components/form.tsx"), "utf8");
    expect(form).toContain("xhr.upload.onprogress");
    expect(form).toContain("e.lengthComputable");
    expect(form).not.toMatch(/setInterval|requestAnimationFrame/);
    // JavaScript yokken form bugünkü gibi server action ile gider.
    expect(form).toContain("<form action={formAction}");
  });
});
