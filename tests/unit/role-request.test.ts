// Ekip kaydı ve rol isteği kuralları (veritabanı yok).

import { finalizeMail } from "@/lib/mail/compose";
import { describe, expect, it } from "vitest";
import {
  canDecideRoleRequest,
  EMAIL_NOT_VERIFIED,
  NOT_STAFF_ROLE,
  REGISTER_RATE_LIMIT,
  registerKind,
  registerSchema,
  REQUEST_ALREADY_DECIDED,
  roleDecisionMail,
  roleRequestProblem,
  staffRegisterSchema,
  STAFF_ROLES,
} from "@/modules/accounts/role-request-rules";

const base = { name: "Ekip Üyesi", email: " Ekip@Ornek.COM ", newPassword: "Guclu-Sifre-2027", confirmPassword: "Guclu-Sifre-2027" };
const verified = { emailVerifiedAt: new Date(), isActive: true };
const open = { status: "PUBLISHED" as const };

describe("kayıt türü", () => {
  it("yalnızca 'staff' ekip kaydıdır; boş ya da uydurma değer öğrenci kaydı sayılır", () => {
    expect(registerKind("staff")).toBe("staff");
    expect(registerKind("student")).toBe("student");
    expect(registerKind(null)).toBe("student");
    expect(registerKind("admin")).toBe("student");
  });

  it("öğrenci şeması rol ve etkinlik alanlarını almaz (formdan gelse de atılır)", () => {
    const parsed = registerSchema.parse({ ...base, role: "ORGANIZER", eventId: "x", isSystemAdmin: "true" });
    expect(parsed).toEqual({ name: "Ekip Üyesi", email: "ekip@ornek.com", newPassword: base.newPassword, confirmPassword: base.confirmPassword });
  });
});

describe("ekip kaydı şeması", () => {
  it("her geçerli e-postayı, ekip rolünü ve etkinliği kabul eder", () => {
    expect(staffRegisterSchema.parse({ ...base, role: "JURY", eventId: "ev1" })).toMatchObject({ email: "ekip@ornek.com", role: "JURY", eventId: "ev1" });
  });

  it("katılımcı, başvuru sahibi ya da bilinmeyen rol istenemez; rol ve etkinlik zorunludur", () => {
    for (const role of ["PARTICIPANT", "APPLICANT", "SYSTEM_ADMIN", ""]) {
      expect(staffRegisterSchema.safeParse({ ...base, role, eventId: "ev1" }).success).toBe(false);
    }
    const missing = staffRegisterSchema.safeParse({ ...base, role: "JURY", eventId: " " });
    expect(missing.success).toBe(false);
    expect(STAFF_ROLES).toEqual(["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"]);
  });

  it("şifreler eşleşmeli ve geçersiz e-posta reddedilir", () => {
    expect(staffRegisterSchema.safeParse({ ...base, confirmPassword: "baska", role: "JURY", eventId: "e" }).success).toBe(false);
    expect(staffRegisterSchema.safeParse({ ...base, email: "eposta-degil", role: "JURY", eventId: "e" }).success).toBe(false);
  });

  it("kayıt hız sınırı saatlik ve sınırlıdır", () => {
    expect(REGISTER_RATE_LIMIT).toEqual({ limit: 5, windowMs: 3_600_000 });
  });
});

describe("kim karar verebilir", () => {
  it("sistem yöneticisi her role", () => {
    for (const role of STAFF_ROLES) expect(canDecideRoleRequest({ isSystemAdmin: true, organizesEvent: false }, role)).toBe(true);
  });
  it("organizatör kendi etkinliğinde organizatör rolü dışındakilere", () => {
    const org = { isSystemAdmin: false, organizesEvent: true };
    expect(canDecideRoleRequest(org, "JURY")).toBe(true);
    expect(canDecideRoleRequest(org, "INSTRUCTOR")).toBe(true);
    expect(canDecideRoleRequest(org, "ORGANIZER")).toBe(false);
  });
  it("etkinliği yönetmeyen kimse karar veremez", () => {
    expect(canDecideRoleRequest({ isSystemAdmin: false, organizesEvent: false }, "JURY")).toBe(false);
  });
});

describe("istek karara bağlanabilir mi", () => {
  const pending = { status: "PENDING" as const, role: "JURY" as const };
  it("doğrulanmış, aktif hesap ve açık etkinlikte onaylanır", () => {
    expect(roleRequestProblem(pending, verified, open, "approve")).toBeNull();
  });
  it("e-postası doğrulanmamış istek onaylanamaz ama reddedilebilir", () => {
    const unverified = { emailVerifiedAt: null, isActive: true };
    expect(roleRequestProblem(pending, unverified, open, "approve")).toBe(EMAIL_NOT_VERIFIED);
    expect(roleRequestProblem(pending, unverified, open, "reject")).toBeNull();
  });
  it("sonuçlanmış istek yeniden karara bağlanamaz", () => {
    expect(roleRequestProblem({ ...pending, status: "APPROVED" }, verified, open, "approve")).toBe(REQUEST_ALREADY_DECIDED);
    expect(roleRequestProblem({ ...pending, status: "REJECTED" }, verified, open, "reject")).toBe(REQUEST_ALREADY_DECIDED);
  });
  it("pasif hesap, arşiv etkinliği ve ekip dışı rol onaylanmaz", () => {
    expect(roleRequestProblem(pending, { ...verified, isActive: false }, open, "approve")).toMatch(/pasif/);
    expect(roleRequestProblem(pending, verified, { status: "ARCHIVED" }, "approve")).toMatch(/Arşiv/);
    expect(roleRequestProblem({ ...pending, role: "PARTICIPANT" }, verified, open, "approve")).toBe(NOT_STAFF_ROLE);
  });
});

describe("sonuç e-postası", () => {
  it("onay ve ret ayrı metinle gider; ad HTML'de kaçışlanır", () => {
    const p = { to: "a@b.c", name: "<b>Ali</b>", eventName: "Jam", role: "JURY" as const, appUrl: "http://x" };
    const yes = roleDecisionMail({ ...p, approved: true });
    const no = roleDecisionMail({ ...p, approved: false });
    expect(yes.subject).toBe("Rol isteğiniz onaylandı");
    expect(yes.text).toContain("jüri rolü isteğiniz onaylandı");
    expect(no.text).toContain("onaylanmadı");
    const { html } = finalizeMail(yes, "http://x");
    expect(html).not.toContain("<b>Ali</b>");
    expect(html).toContain("&lt;b&gt;Ali&lt;/b&gt;");
  });
});
