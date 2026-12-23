import { describe, expect, it } from "vitest";
import {
  deactivationBlock,
  pageWindow,
  parseUserListQuery,
  profileSchema,
  userListHref,
} from "@/modules/accounts/profile-rules";

describe("profil doğrulama", () => {
  it("telefonu sadeleştirir, boş alanları null yapar", () => {
    expect(profileSchema.parse({ name: "  Ali Veli  ", phone: "(0532) 111-22 33", studentNumber: "" })).toEqual({
      name: "Ali Veli",
      phone: "05321112233",
      studentNumber: null,
    });
    expect(profileSchema.parse({ name: "Ali Veli", phone: "+90 532 111 22 33", studentNumber: "201813709" }).phone).toBe("+905321112233");
  });

  it("geçersiz telefon, öğrenci numarası ve kısa adı reddeder", () => {
    expect(profileSchema.safeParse({ name: "Ali Veli", phone: "12345", studentNumber: "" }).success).toBe(false);
    expect(profileSchema.safeParse({ name: "Ali Veli", phone: "", studentNumber: "20A18" }).success).toBe(false);
    expect(profileSchema.safeParse({ name: "Al", phone: "", studentNumber: "" }).success).toBe(false);
  });
});

describe("kullanıcı listesi sorgusu", () => {
  it("adres parametrelerini güvenli sorguya çevirir", () => {
    expect(parseUserListQuery({ q: " ayşe ", durum: "inactive", sayfa: "3" })).toEqual({ q: "ayşe", status: "inactive", page: 3 });
    expect(parseUserListQuery({ durum: "silinmis", sayfa: "-4" })).toEqual({ q: "", status: "all", page: 1 });
    expect(parseUserListQuery({ sayfa: "abc" }).page).toBe(1);
    expect(parseUserListQuery({ q: ["a", "b"] }).q).toBe("a");
    expect(parseUserListQuery({ q: "x".repeat(300) }).q).toHaveLength(100);
  });

  it("sayfa penceresini hesaplar ve aralık dışını sıkıştırır", () => {
    expect(pageWindow(45, 1)).toEqual({ pages: 3, current: 1, skip: 0, take: 20 });
    expect(pageWindow(45, 3)).toMatchObject({ current: 3, skip: 40 });
    expect(pageWindow(45, 9)).toMatchObject({ current: 3 });
    expect(pageWindow(0, 1)).toMatchObject({ pages: 1, current: 1, skip: 0 });
  });

  it("sayfa bağlantısı filtreleri korur", () => {
    const q = { q: "ali", status: "active" as const, page: 1 };
    expect(userListHref(q, 2)).toBe("/yonetim/kullanicilar?q=ali&durum=active&sayfa=2");
    expect(userListHref({ q: "", status: "all", page: 1 }, 1)).toBe("/yonetim/kullanicilar");
  });
});

describe("pasifleştirme kuralları", () => {
  const base = { actorId: "admin1", targetId: "user1", targetIsAdmin: false, activeAdminCount: 1 };
  it("kendi hesabını ve son aktif yöneticiyi engeller", () => {
    expect(deactivationBlock({ ...base, targetId: "admin1", targetIsAdmin: true })).toBe("self");
    expect(deactivationBlock({ ...base, targetId: "admin2", targetIsAdmin: true, activeAdminCount: 1 })).toBe("last-admin");
  });
  it("başka yönetici varsa ya da hedef yönetici değilse izin verir", () => {
    expect(deactivationBlock({ ...base, targetId: "admin2", targetIsAdmin: true, activeAdminCount: 2 })).toBeNull();
    expect(deactivationBlock(base)).toBeNull();
  });
});
