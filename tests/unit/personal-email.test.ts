// Kişisel e-postayla öğrenci kaydı: kayıt formu kuralları, başvuru uygunluğu, karar kuralı ve sıralama planı.

import { describe, expect, it } from "vitest";
import {
  claimedNumberMismatch,
  isUnverifiedStudent,
  needsStudentCheck,
  PERSONAL_REGISTER_CONFLICT,
  personalRegisterProblem,
  personalRegisterSchema,
  schoolEmailMatchesEvent,
  studentCheckBlocksDecision,
  unverifyBlocked,
} from "@/modules/accounts/personal-email-rules";
import { registerKind } from "@/modules/accounts/role-request-rules";
import { applicationBlocker, PERSONAL_NOT_ALLOWED } from "@/modules/applications/eligibility";
import type { ApplicantScore } from "@/modules/applications/scoring/application-score";
import { planSelection, type PlanInput } from "@/modules/applications/selection";
import { settingsSchema } from "@/modules/events/event.schema";

const DOMAINS = ["ogr.balikesir.edu.tr"];
const form = {
  name: "Ayşe Yılmaz",
  email: "Ayse.Yilmaz@Kisisel.example ",
  schoolEmail: " 2026001@OGR.balikesir.edu.tr",
  studentNumber: "2026001",
  newPassword: "Guclu-Sifre-2027",
  confirmPassword: "Guclu-Sifre-2027",
};

describe("kişisel e-postayla kayıt formu", () => {
  it("adresleri küçük harfe çevirir; kişisel adres, okul adresi ve numara zorunludur", () => {
    const parsed = personalRegisterSchema.parse(form);
    expect(parsed).toMatchObject({ email: "ayse.yilmaz@kisisel.example", schoolEmail: "2026001@ogr.balikesir.edu.tr", studentNumber: "2026001" });
    for (const missing of ["email", "schoolEmail", "studentNumber"] as const) {
      expect(personalRegisterSchema.safeParse({ ...form, [missing]: "" }).success).toBe(false);
    }
    expect(personalRegisterSchema.safeParse({ ...form, studentNumber: "12a45" }).success).toBe(false);
  });

  it("kişisel adres okul adresiyle aynı olamaz; şifreler eşleşmeli", () => {
    const same = personalRegisterSchema.safeParse({ ...form, email: form.schoolEmail });
    expect(same.success).toBe(false);
    expect(same.error?.issues.map((i) => i.path.join("."))).toContain("email");
    expect(personalRegisterSchema.safeParse({ ...form, confirmPassword: "baska" }).success).toBe(false);
  });

  it("okul adresinin alan adı bugünkü kuralla (tam eşleşme) denetlenir; okul alan adı kişisel adres olamaz", () => {
    expect(personalRegisterProblem({ email: "a@kisisel.example", schoolEmail: "x@ogr.balikesir.edu.tr" }, DOMAINS)).toBeNull();
    expect(personalRegisterProblem({ email: "a@kisisel.example", schoolEmail: "x@kotu-ogr.balikesir.edu.tr" }, DOMAINS)).toHaveProperty("schoolEmail");
    expect(personalRegisterProblem({ email: "a@kisisel.example", schoolEmail: "x@ogr.balikesir.edu.tr.kotu.com" }, DOMAINS)).toHaveProperty("schoolEmail");
    expect(personalRegisterProblem({ email: "a@ogr.balikesir.edu.tr", schoolEmail: "x@ogr.balikesir.edu.tr" }, DOMAINS)).toHaveProperty("email");
    expect(personalRegisterProblem({ email: "a@kisisel.example", schoolEmail: "x@ogr.balikesir.edu.tr" }, [])).toHaveProperty("schoolEmail");
  });

  it("çakışma mesajı hangi bilginin kimde kayıtlı olduğunu söylemez", () => {
    expect(PERSONAL_REGISTER_CONFLICT).not.toMatch(/okul adresi.*kayıtlı|numara.*kayıtlı|zaten bir hesap var/i);
  });

  it("kayıt türü yalnızca öğrenci ya da ekip olabilir (kişisel e-posta öğrenci yolunun seçeneğidir)", () => {
    expect(registerKind("student")).toBe("student");
    expect(registerKind("personal")).toBe("student");
    expect(registerKind("staff")).toBe("staff");
  });
});

describe("öğrenciliği doğrulanmamış hesap", () => {
  const personal = { schoolEmail: "x@ogr.balikesir.edu.tr" };
  const normal = { schoolEmail: null };

  it("yalnızca kişisel e-postayla açılmış hesap doğrulanmamış sayılır; başvuru onaylanınca bekleyen kalmaz", () => {
    expect(isUnverifiedStudent(personal)).toBe(true);
    expect(isUnverifiedStudent(normal)).toBe(false);
    expect(needsStudentCheck(personal, { studentVerifiedAt: null })).toBe(true);
    expect(needsStudentCheck(personal, { studentVerifiedAt: new Date() })).toBe(false);
    expect(needsStudentCheck(normal, { studentVerifiedAt: null })).toBe(false);
  });

  it("doğrulanmadan kabul ve yedek engellenir, ret engellenmez", () => {
    expect(studentCheckBlocksDecision("ACCEPT", true)).toBe(true);
    expect(studentCheckBlocksDecision("RESERVE", true)).toBe(true);
    expect(studentCheckBlocksDecision("REJECT", true)).toBe(false);
    expect(studentCheckBlocksDecision("ACCEPT", false)).toBe(false);
  });

  it("kabul edilmiş, yedekteki ya da onaylamış başvuruda onay kaldırılamaz (yalnızca kişisel hesapta)", () => {
    for (const s of ["ACCEPTED", "RESERVE", "CONFIRMED"] as const) {
      expect(unverifyBlocked(personal, s)).toBe(true);
      expect(unverifyBlocked(normal, s)).toBe(false);
    }
    for (const s of ["SUBMITTED", "REJECTED", "WITHDRAWN"] as const) expect(unverifyBlocked(personal, s)).toBe(false);
  });

  it("başvurudaki numara beyanla aynı olmalı; etkinliğin alan adı okul adresiyle eşleşmeli", () => {
    expect(claimedNumberMismatch("2026001", "2026001")).toBeNull();
    expect(claimedNumberMismatch("2026001", "2026002")).toMatch(/2026001/);
    expect(claimedNumberMismatch(null, "2026002")).toBeNull();
    expect(schoolEmailMatchesEvent("x@OGR.balikesir.edu.tr", "ogr.balikesir.edu.tr")).toBe(true);
    expect(schoolEmailMatchesEvent("x@balikesir.edu.tr", "ogr.balikesir.edu.tr")).toBe(false);
    expect(schoolEmailMatchesEvent("x@ogr.balikesir.edu.tr", "")).toBe(false);
  });
});

describe("başvuru uygunluğu (kişisel hesap)", () => {
  const base = {
    eventStatus: "PUBLISHED" as const,
    applicationPhaseOpen: true,
    emailVerified: true,
    emailDomainAllowed: true,
    allowedDomain: "ogr.balikesir.edu.tr",
  };

  it("kapalıyken bugünkü davranış: okul e-postalı hesap için hiçbir şey değişmez", () => {
    expect(applicationBlocker(base)).toBeNull();
    expect(applicationBlocker({ ...base, personalAccount: false, personalAllowed: false })).toBeNull();
    expect(applicationBlocker({ ...base, emailDomainAllowed: false })).toMatch(/öğrenci e-postasıyla/);
  });

  it("kişisel hesap yalnızca ayarı açık etkinliğe, okul adresi alan adı uyuyorsa ve kişisel adresi doğrulanmışsa başvurur", () => {
    const p = { ...base, personalAccount: true, personalAllowed: true };
    expect(applicationBlocker(p)).toBeNull();
    expect(applicationBlocker({ ...p, personalAllowed: false })).toBe(PERSONAL_NOT_ALLOWED);
    expect(applicationBlocker({ ...p, emailDomainAllowed: false })).toMatch(/okul adresi/);
    expect(applicationBlocker({ ...p, emailVerified: false })).toMatch(/doğrula/);
    expect(applicationBlocker({ ...p, applicationPhaseOpen: false })).toMatch(/dönemi/);
  });
});

describe("sıralama planı", () => {
  function candidate(id: string, total: number, over: Partial<PlanInput> = {}): PlanInput {
    const score: ApplicantScore = {
      applicationId: id,
      category: "PROGRAMMER",
      reviewCount: 2,
      perReviewer: [],
      baseScore: total,
      bonus: 0,
      total,
      motivationAvg: 3,
      needsDiscussion: false,
      githubPending: false,
      submittedAt: new Date("2027-03-01T10:00:00Z"),
    };
    return { ...score, status: "SUBMITTED", ...over };
  }

  it("öğrenciliği doğrulanmayı bekleyen başvuru plana girmez; yeri sıradaki adaya geçer", () => {
    const plan = planSelection(
      [candidate("bekleyen", 99, { studentCheckPending: true }), candidate("a", 80), candidate("b", 70)],
      { PROGRAMMER: { main: 1, reserve: 1 }, DESIGNER: { main: 0, reserve: 0 } },
    );
    expect(plan.map((p) => [p.applicationId, p.decision])).toEqual([
      ["a", "ACCEPT"],
      ["b", "RESERVE"],
    ]);
  });
});

describe("etkinlik ayarı", () => {
  const valid = {
    allowedEmailDomain: "ogr.balikesir.edu.tr",
    programmerQuota: "16",
    designerQuota: "8",
    reserveCount: "5",
    priorityGrades: "2,3",
    gradeBonus: "10",
    previouslyRejectedBonus: "10",
    disagreementThreshold: "20",
    inviteResponseDays: "3",
    lateAfterMinutes: "10",
    checkInBeforeMinutes: "15",
    checkInAfterMinutes: "15",
    attendancePercent: "70",
    teamCount: "8",
    programmersPerTeam: "2",
    designersPerTeam: "1",
  };

  it("'Kişisel e-postayla başvuruya izin ver' varsayılan kapalıdır; işaretlenince açılır", () => {
    expect(settingsSchema.parse(valid).allowPersonalEmail).toBe(false);
    expect(settingsSchema.parse({ ...valid, allowPersonalEmail: "on" }).allowPersonalEmail).toBe(true);
    expect(settingsSchema.parse({ ...valid, allowPersonalEmail: "" }).allowPersonalEmail).toBe(false);
  });
});
