// Doğrulama e-postasına ulaşamayan kişinin ikinci yolu: veritabanından bağımsız kurallar.
//
// Yönerge üniversite e-postasıyla kaydı ve öğrenci durumunun doğrulanmasını ister. Kayıt her zaman o adresle
// başlar (öğrenci okul e-postası, ekip kendi e-postası); doğrulama önce oraya gider. Bağlantı gelmezse kişi
// doğrulama ekranında "Doğrulama mailine ulaşamadım" der: ya yeniden gönderir ya da kişisel e-postayla devam eder.
// - Kişisel adrese geçiş yalnızca doğrulanmamış hesapta, kaydı yapan oturumdan ya da doğru şifreyle yapılır.
//   Eski bağlantılar geçersiz olur; yeni adres doğrulanmadan hesap doğrulanmış sayılmaz.
// - Öğrencide ilk yazdığı okul adresi ve öğrenci numarası yalnızca beyandır; hesap "öğrenciliği doğrulanmadı"
//   sayılır (User.schoolEmail dolu). Transkriptle başvurur; organizatör öğrenciliği onaylamadan başvuru kabul
//   edilemez, asil ya da yedek yapılamaz (sunucuda, applyDecision).
// - Okul adresi ve numara ikinci kez beyan edilemez; ama başkasının adresini yazan biri adresin gerçek sahibinin
//   okul e-postasıyla normal kaydını engelleyemez: geçişte okul adresi User.email'den çıkar, ayrı sütuna taşınır.

import { z } from "zod";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { emailDomain, isAllowedStudentEmail } from "./email-domain";

/** Doğrulama ekranındaki düğme ve seçenekler (bütün rollerde aynı). */
export const UNREACHABLE_BUTTON = "Doğrulama mailine ulaşamadım";
export const RESEND_OPTION = "Tekrar gönder";
export const PERSONAL_OPTION = "Kişisel e-postamla devam et";

/** Doğrulanmamış hesabın adres değişikliği: kişi başına ve IP başına saatlik sınır (şifre denemeleri de sayılır). */
export const EMAIL_SWITCH_USER_LIMIT = { limit: 5, windowMs: 60 * 60 * 1000 } as const;
export const EMAIL_SWITCH_IP_LIMIT = { limit: 20, windowMs: 60 * 60 * 1000 } as const;

const optionalText = z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string());

export const emailSwitchSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Geçerli bir kişisel e-posta adresi girin.")),
  studentNumber: optionalText,
  password: z.preprocess((v) => (typeof v === "string" ? v : ""), z.string().max(200)),
});
export type EmailSwitchInput = z.infer<typeof emailSwitchSchema>;

export type SwitchKind =
  /** Öğrenci, okul adresinden ilk kez kişisel adrese geçiyor: numara istenir, okul adresi beyan olur. */
  | "student-first"
  /** Öğrenci zaten kişisel adreste; yalnızca kişisel adres değişir (ör. yanlış yazılmış). */
  | "student-again"
  /** Eğitmen, jüri ya da ekip: yalnızca giriş adresi değişir. */
  | "staff";

/** Hesabın türü: ekip kaydı her zaman bir rol isteği bırakır; isteği olmayan kendi kayıtlı hesap öğrencidir. */
export function switchKind(account: { schoolEmail: string | null; roleRequestCount: number }): SwitchKind {
  if (account.schoolEmail !== null) return "student-again";
  return account.roleRequestCount > 0 ? "staff" : "student-first";
}

/**
 * Bu yoldaki bütün çakışmalarda (kişisel adres, okul adresi ya da öğrenci numarası başka bir hesapta) tek ve
 * aynı mesaj döner: hangi bilginin kimde kayıtlı olduğu açık edilmez.
 */
export const EMAIL_SWITCH_CONFLICT =
  "Bu bilgilerle devam edilemedi. Başka bir kişisel adres deneyin; sorun sürerse organizasyon ekibine yazın.";
export const ALREADY_VERIFIED = "E-posta adresiniz zaten doğrulanmış; adres bu ekrandan değiştirilemez.";
export const WRONG_PASSWORD = "Şifre hatalı.";
export const PASSWORD_REQUIRED = "Güvenliğiniz için şifrenizi girin.";

/** Alan hataları (null = sorun yok). `schoolDomains`: yayındaki etkinliklerin öğrenci alan adları. */
export function emailSwitchProblem(
  input: { email: string; studentNumber: string },
  context: { kind: SwitchKind; currentEmail: string; schoolDomains: readonly string[] },
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (input.email === context.currentEmail) {
    errors.email = ["Şu anki adresinizden farklı bir adres yazın."];
  } else if (context.kind !== "staff") {
    // Okul alan adındaki bir adres kişisel adres olamaz: okul adresi doğrulanmış sayılabilirdi.
    const domains = [...context.schoolDomains, emailDomain(context.currentEmail)];
    if (context.kind === "student-first" && isAllowedStudentEmail(input.email, domains)) {
      errors.email = ["Okul adresi değil, kişisel e-posta adresinizi yazın."];
    } else if (context.kind === "student-again" && isAllowedStudentEmail(input.email, context.schoolDomains)) {
      errors.email = ["Okul adresi değil, kişisel e-posta adresinizi yazın."];
    }
  }
  if (context.kind === "student-first" && !/^\d{5,12}$/.test(input.studentNumber)) {
    errors.studentNumber = ["Öğrenci numarası 5–12 haneli bir sayı olmalı."];
  }
  return Object.keys(errors).length ? errors : null;
}

/** Hesap "öğrenciliği doğrulanmadı" mı? (Kişisel e-postayla açıldıysa.) */
export function isUnverifiedStudent(user: { schoolEmail: string | null }): boolean {
  return user.schoolEmail !== null;
}

/** Başvuru için öğrenci onayı bekleniyor mu? */
export function needsStudentCheck(user: { schoolEmail: string | null }, application: { studentVerifiedAt: Date | null }): boolean {
  return isUnverifiedStudent(user) && application.studentVerifiedAt === null;
}

/** Başvuru sayfasında öğrencilik notu: onaylandıysa yeşil not, onaylanmadıysa sarı uyarı; normal hesapta hiçbiri. */
export function applicationStudentNotice(
  user: { schoolEmail: string | null },
  application: { studentVerifiedAt: Date | null } | null,
): "verified" | "unverified" | null {
  if (!isUnverifiedStudent(user)) return null;
  return application?.studentVerifiedAt ? "verified" : "unverified";
}

export const STUDENT_VERIFIED_FOR_EVENT = "Öğrenciliğiniz bu etkinlik için onaylandı.";

/**
 * Paneldeki öğrencilik notu, başvuruların gerçek durumuna göre: öğrenciliği onaylanan etkinlikler ve hâlâ
 * onay bekleyen (ya da henüz olmayan) başvuru için uyarı gerekip gerekmediği. Normal hesapta null.
 */
export function panelStudentNotice(
  user: { schoolEmail: string | null },
  applications: { studentVerifiedAt: Date | null; event: { name: string } }[],
): { verifiedEvents: string[]; warnUnverified: boolean } | null {
  if (!isUnverifiedStudent(user)) return null;
  const verifiedEvents = applications.filter((a) => a.studentVerifiedAt).map((a) => a.event.name);
  return { verifiedEvents, warnUnverified: verifiedEvents.length === 0 || applications.some((a) => !a.studentVerifiedAt) };
}

export const STUDENT_NOT_VERIFIED =
  "Bu başvuru kişisel e-postayla açılmış bir hesaptan geldi ve öğrenciliği henüz doğrulanmadı. Önce transkripti inceleyip öğrenciliği doğrulayın; doğrulanmadan kabul, asil ya da yedek yapılamaz.";

/** Kabul ve yedek kararı öğrenci onayı ister; ret her zaman verilebilir. */
export function studentCheckBlocksDecision(decision: "ACCEPT" | "RESERVE" | "REJECT", pending: boolean): boolean {
  return pending && decision !== "REJECT";
}

/** Kabul edilmiş, yedekteki ya da katılımı onaylanmış başvuruda öğrenci onayı geri alınamaz (önce karar değişmeli). */
export const UNVERIFY_BLOCKED = "Bu başvuru kabul edildi ya da yedekte; öğrenci onayı kaldırılamaz. Önce kararı değiştirin.";
const DECIDED_KEEP: readonly ApplicationStatus[] = ["ACCEPTED", "RESERVE", "CONFIRMED"];
export function unverifyBlocked(user: { schoolEmail: string | null }, status: ApplicationStatus): boolean {
  return isUnverifiedStudent(user) && DECIDED_KEEP.includes(status);
}

/**
 * Organizatör onayı öncesi çakışma: beyan edilen okul adresi e-postası doğrulanmış başka bir hesabın adresiyse
 * ya da beyan edilen numara başka bir hesapta kayıtlıysa öğrencilik bu hesapta onaylanamaz.
 * (Gerçek sahibi normal yoldan kayıt olduysa beyan geçersiz kalır.)
 */
export const CLAIM_TAKEN =
  "Bu hesaptaki okul adresi ya da öğrenci numarası başka bir hesapta kayıtlı. Öğrencilik bu hesapta onaylanamaz; organizasyon ekibiyle görüşün.";

/** Başvurunun öğrenci numarası beyan edilen numarayla aynı olmalı. */
export function claimedNumberMismatch(claimed: string | null, given: string): string | null {
  return claimed !== null && claimed !== given ? `Kayıtta beyan ettiğiniz öğrenci numarası: ${claimed}` : null;
}

/** Etkinliğin alan adı beyan edilen okul adresiyle eşleşmeli. */
export function schoolEmailMatchesEvent(schoolEmail: string, allowedDomain: string): boolean {
  return allowedDomain !== "" && emailDomain(schoolEmail) === allowedDomain.toLowerCase();
}
