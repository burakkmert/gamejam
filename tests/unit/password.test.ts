import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

describe("şifre özeti", () => {
  it("şifreyi düz metin olarak saklamaz ve argon2id kullanır", async () => {
    const hashed = await hashPassword("GizliSifre-2027");
    expect(hashed).not.toContain("GizliSifre-2027");
    expect(hashed.startsWith("$argon2id$")).toBe(true);
  });

  it("aynı şifre için her seferinde farklı özet üretir (tuz)", async () => {
    const a = await hashPassword("GizliSifre-2027");
    const b = await hashPassword("GizliSifre-2027");
    expect(a).not.toBe(b);
  });

  it("doğru şifreyi kabul eder, yanlışı ve bozuk özeti reddeder", async () => {
    const hashed = await hashPassword("GizliSifre-2027");
    expect(await verifyPassword(hashed, "GizliSifre-2027")).toBe(true);
    expect(await verifyPassword(hashed, "gizlisifre-2027")).toBe(false);
    expect(await verifyPassword("bozuk-ozet", "GizliSifre-2027")).toBe(false);
  });
});
