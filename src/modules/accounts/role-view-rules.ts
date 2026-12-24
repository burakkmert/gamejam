// Giriş yapan kişinin rollerinden ekranda ne göreceğini hesaplayan kurallar (veritabanından bağımsız).
//
// Bu yalnızca GÖRÜNÜMDÜR: hangi kartın, menü bağlantısının ve alanın gösterileceğini belirler.
// Yetki her zaman sunucudaki authorize/can kontrolleriyle ayrıca denetlenir; gizlemek güvenlik değildir.

import type { EventRole, EventStatus, RoleRequestStatus } from "@/generated/prisma/client";

export type ViewSection = "admin" | "organizer" | "instructor" | "jury" | "participant" | "applicant" | "pending";

/** Bölümlerin paneldeki sırası: en çok iş gerektiren üstte. */
export const SECTION_ORDER: readonly ViewSection[] = ["admin", "organizer", "instructor", "jury", "participant", "applicant", "pending"];

export const STAFF_EVENT_ROLES: readonly EventRole[] = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"];
const STUDENT_EVENT_ROLES: readonly EventRole[] = ["PARTICIPANT", "APPLICANT"];

export interface ViewerRole {
  role: EventRole;
  event: { slug: string; name: string; status: EventStatus; year: number };
}

export interface ViewerFacts {
  signedIn: boolean;
  isSystemAdmin: boolean;
  roles: readonly ViewerRole[];
  roleRequests: readonly { status: RoleRequestStatus }[];
  /** Ana sayfada öne çıkan etkinlik: rolün ana işi bağlantısı önce bu etkinliğe gider. */
  featuredSlug: string | null;
}

/** Menüde "Oyuna Katıl" yerine duran, rolün ana işi. */
export interface PrimaryJob {
  href: string;
  label: string;
  blurb: string;
}

export interface RoleView {
  signedIn: boolean;
  isSystemAdmin: boolean;
  /**
   * Öğrenci: katılımcı ya da başvuru sahibi rolü olan, ya da hiçbir görevi ve rol isteği olmayan hesap.
   * Öğrenci numarası, "Oyuncu Paneli" adı ve öğrenci menüsü yalnızca öğrencide (ve ziyaretçide) görünür.
   */
  isStudent: boolean;
  /** Ziyaretçi ya da öğrenci: menüde "Oyuna Katıl" / "Oyununu Teslim Et" görünür. */
  studentNav: boolean;
  sections: ViewSection[];
  /** Panelin adı; ziyaretçide null. */
  panelTitle: string | null;
  /** Görevlinin menüdeki ana işi; ziyaretçi ve öğrencide null. */
  primary: PrimaryJob | null;
}

export const GUEST_VIEW: RoleView = {
  signedIn: false,
  isSystemAdmin: false,
  isStudent: false,
  studentNav: true,
  sections: [],
  panelTitle: null,
  primary: null,
};

const PANEL_TITLES: Record<ViewSection, string> = {
  admin: "Yönetim Paneli",
  organizer: "Organizatör Paneli",
  instructor: "Eğitmen Paneli",
  jury: "Jüri Paneli",
  participant: "Oyuncu Paneli",
  applicant: "Oyuncu Paneli",
  pending: "Ekip Paneli",
};

/** Rolün geçtiği etkinliklerden biri: öne çıkan etkinlik varsa o, yoksa arşivlenmemiş en yeni. */
function pickEvent(roles: readonly ViewerRole[], wanted: readonly EventRole[], featuredSlug: string | null) {
  const matching = roles.filter((r) => wanted.includes(r.role));
  return (
    matching.find((r) => r.event.slug === featuredSlug) ??
    [...matching].sort((a, b) => Number(a.event.status === "ARCHIVED") - Number(b.event.status === "ARCHIVED") || b.event.year - a.event.year)[0]
  )?.event;
}

export function computeRoleView(facts: ViewerFacts): RoleView {
  if (!facts.signedIn) return GUEST_VIEW;
  const has = (role: EventRole) => facts.roles.some((r) => r.role === role);
  const hasStaffRole = facts.roles.some((r) => STAFF_EVENT_ROLES.includes(r.role));
  const hasStudentRole = facts.roles.some((r) => STUDENT_EVENT_ROLES.includes(r.role));
  const openRequests = facts.roleRequests.filter((r) => r.status !== "APPROVED");

  const sections: ViewSection[] = [];
  if (facts.isSystemAdmin) sections.push("admin");
  if (has("ORGANIZER")) sections.push("organizer");
  if (has("INSTRUCTOR") || has("ASSISTANT_INSTRUCTOR")) sections.push("instructor");
  if (has("JURY")) sections.push("jury");
  if (has("PARTICIPANT")) sections.push("participant");
  if (has("APPLICANT")) sections.push("applicant");
  if (openRequests.length > 0) sections.push("pending");

  const isStudent = hasStudentRole || (!facts.isSystemAdmin && !hasStaffRole && facts.roleRequests.length === 0);
  // Hem katılımcı hem görevli olan kişi yarışmacıdır: menüde öğrencinin işi (başvuru, teslim) kalır;
  // panelde iki rolün bölümleri de görünür.
  const studentNav = isStudent;

  let panelTitle = isStudent ? "Oyuncu Paneli" : sections.length ? PANEL_TITLES[sections[0]] : "Panel";
  if (panelTitle === "Eğitmen Paneli" && !has("INSTRUCTOR")) panelTitle = "Yardımcı Eğitmen Paneli";

  let primary: PrimaryJob | null = null;
  if (!studentNav) {
    const trainer = pickEvent(facts.roles, ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"], facts.featuredSlug);
    const jury = pickEvent(facts.roles, ["JURY"], facts.featuredSlug);
    if (facts.isSystemAdmin || has("ORGANIZER")) {
      primary = { href: "/yonetim/etkinlikler", label: "Yönetim", blurb: "Etkinlikleri yönet" };
    } else if (trainer) {
      primary = { href: `/etkinlik/${trainer.slug}/program`, label: "Eğitimlerim", blurb: "Eğitimler ve yoklama" };
    } else if (jury) {
      primary = { href: `/etkinlik/${jury.slug}/juri`, label: "Değerlendirme", blurb: "Değerlendirilecek oyunlar" };
    } else {
      primary = { href: "/panel", label: "Rol İsteğim", blurb: "Onay durumu" };
    }
  }

  return { signedIn: true, isSystemAdmin: facts.isSystemAdmin, isStudent, studentNav, sections, panelTitle, primary };
}
