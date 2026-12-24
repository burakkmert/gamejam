// Rol görünümü: kişinin rollerinden panelde, menüde ve profilde ne göreceği (veritabanı yok).

import { describe, expect, it } from "vitest";
import type { EventRole } from "@/generated/prisma/client";
import { computeRoleView, GUEST_VIEW, type ViewerRole } from "@/modules/accounts/role-view-rules";

const ev = (slug: string, year = 2027, status: "PUBLISHED" | "ARCHIVED" = "PUBLISHED") => ({ slug, name: slug, status, year });
const r = (role: EventRole, slug = "jam", year?: number, status?: "PUBLISHED" | "ARCHIVED"): ViewerRole => ({ role, event: ev(slug, year, status) });
const view = (roles: ViewerRole[], extra: Partial<Parameters<typeof computeRoleView>[0]> = {}) =>
  computeRoleView({ signedIn: true, isSystemAdmin: false, roles, roleRequests: [], featuredSlug: "jam", ...extra });

describe("rol görünümü", () => {
  it("ziyaretçi: öğrenci menüsü, panel ve bölüm yok", () => {
    expect(computeRoleView({ signedIn: false, isSystemAdmin: true, roles: [r("ORGANIZER")], roleRequests: [], featuredSlug: null })).toEqual(GUEST_VIEW);
    expect(GUEST_VIEW).toMatchObject({ studentNav: true, isStudent: false, panelTitle: null, primary: null, sections: [] });
  });

  it("rolü olmayan öğrenci: Oyuncu Paneli, öğrenci menüsü", () => {
    expect(view([])).toMatchObject({ isStudent: true, studentNav: true, panelTitle: "Oyuncu Paneli", primary: null, sections: [] });
  });

  it("katılımcı ve başvuru sahibi öğrencidir", () => {
    expect(view([r("PARTICIPANT")])).toMatchObject({ isStudent: true, studentNav: true, panelTitle: "Oyuncu Paneli", sections: ["participant"] });
    expect(view([r("APPLICANT")])).toMatchObject({ isStudent: true, panelTitle: "Oyuncu Paneli", sections: ["applicant"] });
  });

  it("sistem yöneticisi: Yönetim Paneli, menüde Yönetim; öğrenci değil", () => {
    const v = view([], { isSystemAdmin: true });
    expect(v).toMatchObject({ isStudent: false, studentNav: false, panelTitle: "Yönetim Paneli", sections: ["admin"] });
    expect(v.primary).toMatchObject({ href: "/yonetim/etkinlikler", label: "Yönetim" });
  });

  it("organizatör, eğitmen, yardımcı eğitmen ve jüri kendi adını ve ana işini görür", () => {
    expect(view([r("ORGANIZER")])).toMatchObject({ panelTitle: "Organizatör Paneli", sections: ["organizer"], primary: { label: "Yönetim" } });
    expect(view([r("INSTRUCTOR")])).toMatchObject({ panelTitle: "Eğitmen Paneli", primary: { label: "Eğitimlerim", href: "/etkinlik/jam/program" } });
    expect(view([r("ASSISTANT_INSTRUCTOR")])).toMatchObject({ panelTitle: "Yardımcı Eğitmen Paneli", sections: ["instructor"], primary: { label: "Eğitimlerim" } });
    expect(view([r("JURY")])).toMatchObject({ panelTitle: "Jüri Paneli", sections: ["jury"], primary: { label: "Değerlendirme", href: "/etkinlik/jam/juri" } });
    for (const role of ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] as const) {
      expect(view([r(role)])).toMatchObject({ isStudent: false, studentNav: false });
    }
  });

  it("onay bekleyen: Ekip Paneli ve isteğinin durumu; öğrenci değil, yetkili bölüm yok", () => {
    const v = view([], { roleRequests: [{ status: "PENDING" }] });
    expect(v).toMatchObject({ isStudent: false, studentNav: false, panelTitle: "Ekip Paneli", sections: ["pending"], primary: { label: "Rol İsteğim", href: "/panel" } });
    expect(view([], { roleRequests: [{ status: "REJECTED" }] }).sections).toEqual(["pending"]);
    // Onaylanmış istek bölüm açmaz; bölümü atanan rol açar.
    expect(view([r("JURY")], { roleRequests: [{ status: "APPROVED" }] }).sections).toEqual(["jury"]);
  });

  it("birden fazla rol: bütün bölümler sırayla, ad en önemli rolden", () => {
    const v = view([r("JURY", "a"), r("INSTRUCTOR", "b"), r("ORGANIZER", "c")], { isSystemAdmin: true, roleRequests: [{ status: "PENDING" }] });
    expect(v.sections).toEqual(["admin", "organizer", "instructor", "jury", "pending"]);
    expect(v.panelTitle).toBe("Yönetim Paneli");
  });

  it("hem katılımcı hem görevli olan yarışmacıdır: menüde öğrencinin işi, panelde iki bölüm", () => {
    const v = view([r("PARTICIPANT"), r("ASSISTANT_INSTRUCTOR", "eski", 2026)]);
    expect(v).toMatchObject({ isStudent: true, studentNav: true, primary: null, panelTitle: "Oyuncu Paneli" });
    expect(v.sections).toEqual(["instructor", "participant"]);
  });

  it("ana iş önce öne çıkan etkinliğe, yoksa arşivlenmemiş en yeni etkinliğe gider", () => {
    expect(view([r("JURY", "eski", 2025), r("JURY", "jam", 2026)]).primary?.href).toBe("/etkinlik/jam/juri");
    expect(view([r("JURY", "arsiv", 2028, "ARCHIVED"), r("JURY", "yeni", 2027)], { featuredSlug: null }).primary?.href).toBe("/etkinlik/yeni/juri");
  });
});
