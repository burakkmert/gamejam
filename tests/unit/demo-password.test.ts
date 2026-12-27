// npm run demo:password: hangi hesaplar, hangi şifreler, ortam dosyasının güncellenmesi ve şifrenin hiçbir yere
// yazılmaması.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "dotenv";
import { describe, expect, it } from "vitest";
import { DEMO_DOMAINS, demoApplicants, demoUsers, jamPeople, seedAccountEmails } from "../../prisma/seed-accounts";
import { DEFAULT_DEMO_PASSWORD } from "../../prisma/seed-guard";
import { demoPasswordProblem, setEnvValue } from "../../scripts/lib/demo-password-rules";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("örnek veri hesapları", () => {
  const emails = seedAccountEmails();

  it("seed'in açtığı bütün hesaplar listede; her adres bir kez", () => {
    expect(emails).toHaveLength(demoUsers.length + demoApplicants.length + jamPeople.length);
    expect(new Set(emails).size).toBe(emails.length);
    for (const e of ["admin@gamejam.local", "organizator@gamejam.local", "egitmen@gamejam.local", "yardimci@gamejam.local", "juri@gamejam.local", "katilimci@ogr.gamejam.local", "basvuru@ogr.gamejam.local", "yeni@gamejam.local", "aday1@ogr.gamejam.local", "jam11@ogr.gamejam.local"]) {
      expect(emails, e).toContain(e);
    }
  });

  it("listede yalnızca demo alan adları var", () => {
    for (const e of emails) expect(DEMO_DOMAINS, e).toContain(e.split("@")[1] as (typeof DEMO_DOMAINS)[number]);
  });

  it("seed hesapları bu listeden açar (adresler ayrışamaz)", () => {
    const seed = read("prisma/seed.ts");
    expect(seed).toContain('from "./seed-accounts"');
    expect(seed).toContain("const email = applicantEmail(a.n);");
    expect(seed).toContain("const email = jamEmail(p.n);");
    expect(seed).not.toMatch(/const (demoUsers|demoApplicants|jamPeople) = \[/);
  });

  it("yeni@ hesabı ilk girişte şifre değiştirmek zorunda (komut bu alana dokunmaz)", () => {
    expect(demoUsers.find((u) => u.email === "yeni@gamejam.local")).toMatchObject({ mustChangePassword: true });
    const apply = read("scripts/lib/demo-password-apply.ts");
    expect(apply).toContain("data: { passwordHash } }");
    expect(apply).not.toMatch(/mustChangePassword\s*:/);
  });
});

describe("yeni demo şifresi", () => {
  it("en az 10 karakter, harf ve rakam ister", () => {
    expect(demoPasswordProblem("Kamp2027")).toMatch(/en az 10 karakter/);
    expect(demoPasswordProblem("sadeceharfler")).toMatch(/rakam/);
    expect(demoPasswordProblem("1234567890")).toMatch(/harf/);
    expect(demoPasswordProblem("Kampus2027a")).toBeNull();
  });

  it("README'deki varsayılan şifreyi reddeder (büyük/küçük harf ve boşluk farkıyla da)", () => {
    expect(read("README.md")).toContain(DEFAULT_DEMO_PASSWORD);
    expect(demoPasswordProblem(DEFAULT_DEMO_PASSWORD)).toMatch(/varsayılan/);
    expect(demoPasswordProblem(DEFAULT_DEMO_PASSWORD.toLowerCase())).toMatch(/varsayılan/);
  });

  it("ortam dosyasına ve kabuğa güvenle yazılamayacak karakterleri reddeder", () => {
    for (const bad of ["Kampus 2027a", "Kampus'2027a", 'Kampus"2027a', "Kampus\\2027a", "Kampus$2027a", "Kampus`2027a"]) {
      expect(demoPasswordProblem(bad), bad).toMatch(/kullanılamaz/);
    }
  });
});

describe("ortam dosyasındaki DEMO_PASSWORD", () => {
  it("var olan satırı değiştirir; diğer satırlara ve satır sonlarına dokunmaz", () => {
    const before = 'APP_URL="https://x.example"\r\nDEMO_PASSWORD="eski-deger"\r\nQR_SECRET="q"\r\n';
    const after = setEnvValue(before, "DEMO_PASSWORD", "Kampus2027a");
    expect(after).toBe("APP_URL=\"https://x.example\"\r\nDEMO_PASSWORD='Kampus2027a'\r\nQR_SECRET=\"q\"\r\n");
    expect(parse(after)).toEqual({ APP_URL: "https://x.example", DEMO_PASSWORD: "Kampus2027a", QR_SECRET: "q" });
  });

  it("satır yoksa sona ekler; yorum satırındaki adı değiştirmez", () => {
    const before = "# DEMO_PASSWORD burada\nAPP_URL=x";
    const after = setEnvValue(before, "DEMO_PASSWORD", "Kampus2027a");
    expect(after).toBe("# DEMO_PASSWORD burada\nAPP_URL=x\nDEMO_PASSWORD='Kampus2027a'\n");
    expect(parse(after).DEMO_PASSWORD).toBe("Kampus2027a");
  });

  it("güvenle yazılamayacak değeri yazmaz", () => {
    expect(() => setEnvValue("", "DEMO_PASSWORD", "a'b")).toThrow();
  });
});

describe("komut şifreyi hiçbir yere yazmaz", () => {
  const script = read("scripts/demo-password.ts");

  it("şifreyi gizli ve iki kez sorar; etkileşimli terminal ister", () => {
    expect(script.match(/askHidden\(/g)).toHaveLength(2);
    expect(script).toContain("process.stdin.isTTY");
    expect(read("package.json")).toContain('"demo:password": "tsx scripts/demo-password.ts"');
  });

  it("ekrana basılan hiçbir satırda şifre yok", () => {
    const printed = script.split("\n").filter((l) => /console\.(log|error|warn|info)/.test(l));
    expect(printed.length).toBeGreaterThan(0);
    for (const line of printed) expect(line, line).not.toMatch(/\bpassword\b|passwordHash/);
  });

  it("--env ile verilen dosyayı yükler ve günceller", () => {
    expect(script).toContain('process.argv.indexOf("--env")');
    expect(script).toContain('setEnvValue(content, "DEMO_PASSWORD", password)');
  });
});
