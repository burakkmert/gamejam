// Doğrulama mailine ulaşamayan kişinin ikinci yolu: geçiş kuralları, başvuru uygunluğu, karar kuralı, sıralama planı.

import { describe, expect, it } from "vitest";
import {
  applicationStudentNotice,
  claimedNumberMismatch,
  EMAIL_SWITCH_CONFLICT,
  emailSwitchProblem,
  emailSwitchSchema,
  isUnverifiedStudent,
  needsStudentCheck,
  panelStudentNotice,
  PERSONAL_OPTION,
  RESEND_OPTION,
  schoolEmailMatchesEvent,
  STUDENT_VERIFIED_FOR_EVENT,
  studentCheckBlocksDecision,
  switchKind,
  UNREACHABLE_BUTTON,
  unverifyBlocked,
} from "@/modules/accounts/personal-email-rules";
import { registerKind } from "@/modules/accounts/role-request-rules";
import { applicationBlocker } from "@/modules/applications/eligibility";
import type { ApplicantScore } from "@/modules/applications/scoring/application-score";
import { planSelection, type PlanInput } from "@/modules/applications/selection";
import { settingsSchema } from "@/modules/events/event.schema";

const DOMAINS = ["ogr.balikesir.edu.tr"];
const SCHOOL = "2026001@ogr.balikesir.edu.tr";

describe("kişisel e-postamla devam et: form ve kurallar", () => {
  it("ekrandaki düğme ve seçenekler", () => {
    expect([UNREACHABLE_BUTTON, RESEND_OPTION, PERSONAL_OPTION]).toEqual([
      "Doğrulama mailine ulaşamadım",
      "Tekrar gönder",
      "Kişisel e-postamla devam et",
    ]);
  });

  it("adres küçük harfe çevrilir ve geçerli olmalı; numara ve şifre boş gelebilir (türüne göre istenir)", () => {
    expect(emailSwitchSchema.parse({ email: " Ayse@Kisisel.Example " })).toEqual({ email: "ayse@kisisel.example", studentNumber: "", password: "" });
    expect(emailSwitchSchema.safeParse({ email: "gecersiz" }).success).toBe(false);
    expect(emailSwitchSchema.safeParse({ email: "" }).success).toBe(false);
  });

  it("hesap türü: rol isteği olan ekip, olmayan öğrenci; okul adresi beyan edilmişse ikinci geçiş", () => {
    expect(switchKind({ schoolEmail: null, roleRequestCount: 0 })).toBe("student-first");
    expect(switchKind({ schoolEmail: null, roleRequestCount: 1 })).toBe("staff");
    expect(switchKind({ schoolEmail: SCHOOL, roleRequestCount: 0 })).toBe("student-again");
  });

  it("öğrenciden numara istenir; kişisel adres okul alan adında olamaz ve şu anki adresle aynı olamaz", () => {
    const ctx = { kind: "student-first" as const, currentEmail: SCHOOL, schoolDomains: DOMAINS };
    expect(emailSwitchProblem({ email: "a@kisisel.example", studentNumber: "2026001" }, ctx)).toBeNull();
    expect(emailSwitchProblem({ email: "a@kisisel.example", studentNumber: "" }, ctx)).toHaveProperty("studentNumber");
    expect(emailSwitchProblem({ email: "a@kisisel.example", studentNumber: "12a45" }, ctx)).toHaveProperty("studentNumber");
    expect(emailSwitchProblem({ email: "b@ogr.balikesir.edu.tr", studentNumber: "2026001" }, ctx)).toHaveProperty("email");
    expect(emailSwitchProblem({ email: SCHOOL, studentNumber: "2026001" }, ctx)).toHaveProperty("email");
    // Kayıttan sonra etkinlik yayından kalksa da okul adresinin kendi alan adı kişisel adres sayılmaz.
    expect(emailSwitchProblem({ email: "b@ogr.balikesir.edu.tr", studentNumber: "2026001" }, { ...ctx, schoolDomains: [] })).toHaveProperty("email");
  });

  it("ekipten numara istenmez, her adres kabul edilir; ikinci geçişte numara yeniden istenmez", () => {
    const staff = { kind: "staff" as const, currentEmail: "jur@kurum.example", schoolDomains: DOMAINS };
    expect(emailSwitchProblem({ email: "jur@kisisel.example", studentNumber: "" }, staff)).toBeNull();
    expect(emailSwitchProblem({ email: "jur@kurum.example", studentNumber: "" }, staff)).toHaveProperty("email");
    const again = { kind: "student-again" as const, currentEmail: "a@kisisel.example", schoolDomains: DOMAINS };
    expect(emailSwitchProblem({ email: "a2@kisisel.example", studentNumber: "" }, again)).toBeNull();
    expect(emailSwitchProblem({ email: "c@ogr.balikesir.edu.tr", studentNumber: "" }, again)).toHaveProperty("email");
  });

  it("çakışma mesajı hangi bilginin kimde kayıtlı olduğunu söylemez", () => {
    expect(EMAIL_SWITCH_CONFLICT).not.toMatch(/okul adresi|numara|zaten bir hesap var|kayıtlı/i);
  });

  it("kayıt türü yalnızca öğrenci ya da ekip olabilir; kayıt formunda kişisel e-posta seçeneği yok", () => {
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

  it("okul e-postalı hesap için hiçbir şey değişmez", () => {
    expect(applicationBlocker(base)).toBeNull();
    expect(applicationBlocker({ ...base, personalAccount: false })).toBeNull();
    expect(applicationBlocker({ ...base, emailDomainAllowed: false })).toMatch(/öğrenci e-postasıyla/);
  });

  it("kişisel hesap her etkinliğe başvurur; yeter ki okul adresi alan adı uysun ve kişisel adresi doğrulanmış olsun", () => {
    const p = { ...base, personalAccount: true };
    expect(applicationBlocker(p)).toBeNull();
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

  it("'Kişisel e-postayla başvuruya izin ver' ayarı kaldırıldı: formdan gelse de saklanmaz", () => {
    expect(settingsSchema.parse(valid)).not.toHaveProperty("allowPersonalEmail");
    expect(settingsSchema.parse({ ...valid, allowPersonalEmail: "on" })).not.toHaveProperty("allowPersonalEmail");
  });
});

describe("öğrencilik notu gerçek duruma uyar", () => {
  const personal = { schoolEmail: "ogr@ogr.balikesir.edu.tr" };
  const normal = { schoolEmail: null };
  const verified = { studentVerifiedAt: new Date("2027-01-10T10:00:00Z") };
  const pending = { studentVerifiedAt: null };

  it("başvuru sayfası: onaylandıysa 'onaylandı', onaylanmadıysa ya da başvuru yoksa uyarı, normal hesapta hiçbiri", () => {
    expect(applicationStudentNotice(personal, verified)).toBe("verified");
    expect(applicationStudentNotice(personal, pending)).toBe("unverified");
    expect(applicationStudentNotice(personal, null)).toBe("unverified");
    expect(applicationStudentNotice(normal, verified)).toBeNull();
    expect(applicationStudentNotice(normal, null)).toBeNull();
    expect(STUDENT_VERIFIED_FOR_EVENT).toBe("Öğrenciliğiniz bu etkinlik için onaylandı.");
  });

  it("panel: onaylanan etkinlikler listelenir; uyarı yalnızca onay bekleyen başvuru varsa ya da hiç onay yoksa", () => {
    const app = (name: string, v: { studentVerifiedAt: Date | null }) => ({ ...v, event: { name } });
    expect(panelStudentNotice(normal, [app("Jam", verified)])).toBeNull();
    expect(panelStudentNotice(personal, [])).toEqual({ verifiedEvents: [], warnUnverified: true });
    expect(panelStudentNotice(personal, [app("Jam", pending)])).toEqual({ verifiedEvents: [], warnUnverified: true });
    expect(panelStudentNotice(personal, [app("Jam", verified)])).toEqual({ verifiedEvents: ["Jam"], warnUnverified: false });
    expect(panelStudentNotice(personal, [app("Jam", verified), app("Kamp", pending)])).toEqual({ verifiedEvents: ["Jam"], warnUnverified: true });
  });
});
