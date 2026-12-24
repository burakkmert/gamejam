// Kişisel e-postayla öğrenci kaydı: veritabanından bağımsız kurallar.
//
// Yönerge üniversite e-postasıyla kaydı ve öğrenci durumunun doğrulanmasını ister. Okul e-postasına doğrulama
// ulaşmayan öğrenci için istisna yolu:
// - Yalnızca yayındaki en az bir etkinlik "Kişisel e-postayla başvuruya izin ver" ayarını açtıysa kullanılır.
// - Doğrulama bağlantısı kişisel adrese gider. Okul adresi ve öğrenci numarası yalnızca beyandır, doğrulanmaz;
//   hesap "öğrenciliği doğrulanmadı" sayılır (User.schoolEmail dolu).
// - Böyle bir hesap yalnızca ayarı açık etkinliğe, transkriptle başvurabilir. Organizatör transkripti inceleyip
//   öğrenciliği onaylamadan başvuru kabul edilemez, asil ya da yedek yapılamaz (sunucuda, applyDecision).
// - Okul adresi ve numara bu yolda ikinci kez kullanılamaz; ama başkasının adresini yazan biri adresin gerçek
//   sahibinin okul e-postasıyla normal kaydını engelleyemez (iki değer User.email/studentNumber'dan ayrı sütundadır).

import { z } from "zod";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { newPasswordField } from "@/modules/auth/password.schema";
import { emailDomain, isAllowedStudentEmail } from "./email-domain";

/** Formdaki "Okul e-postama ulaşamıyorum" seçeneği. */
export const PERSONAL_EMAIL_OPTION = "Okul e-postama ulaşamıyorum";

const email = (message: string) => z.string().trim().toLowerCase().pipe(z.email(message));

export const personalRegisterSchema = z
  .object({
    name: z.string().trim().min(3, "Adınızı ve soyadınızı girin.").max(100, "En fazla 100 karakter olabilir."),
    email: email("Geçerli bir kişisel e-posta adresi girin."),
    schoolEmail: email("Geçerli bir okul e-posta adresi girin."),
    studentNumber: z
      .string()
      .trim()
      .regex(/^\d{5,12}$/, "Öğrenci numarası 5–12 haneli bir sayı olmalı."),
    newPassword: newPasswordField,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { message: "Şifreler eşleşmiyor.", path: ["confirmPassword"] })
  .refine((d) => d.email !== d.schoolEmail, {
    message: "Kişisel e-posta okul adresinizden farklı olmalı.",
    path: ["email"],
  });

export type PersonalRegisterInput = z.infer<typeof personalRegisterSchema>;

/**
 * Bu yolda kayıt çakışırsa (kişisel adres, okul adresi ya da öğrenci numarası başka bir hesapta) tek ve aynı
 * mesaj döner: hangi bilginin kimde kayıtlı olduğu açık edilmez.
 */
export const PERSONAL_REGISTER_CONFLICT =
  "Bu bilgilerle hesap açılamadı. Hesabınız varsa giriş yapın ya da şifrenizi sıfırlayın. Okul e-postanıza ulaşabiliyorsanız normal kayıt yolunu kullanın; sorun sürerse organizasyon ekibine yazın.";

export const PERSONAL_EMAIL_CLOSED = "Şu an kişisel e-postayla kayıt açık değil. Okul e-posta adresinizle kayıt olun.";

/** Kayıt yolunun hataları (null = sorun yok). Alan adı bugünkü kuralla, yayındaki etkinliklerin alan adlarıyla denetlenir. */
export function personalRegisterProblem(
  input: { email: string; schoolEmail: string },
  allowedDomains: readonly string[],
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (!isAllowedStudentEmail(input.schoolEmail, allowedDomains)) {
    const hint = allowedDomains.length ? ` (@${allowedDomains.join(", @")})` : "";
    errors.schoolEmail = [`Üniversitenin öğrenci e-posta adresini yazın${hint}.`];
  }
  // Okul alan adındaki bir adres kişisel adres olamaz: o adrese doğrulama gidebiliyorsa normal yol kullanılmalı.
  if (isAllowedStudentEmail(input.email, allowedDomains)) {
    errors.email = ["Okul adresinize ulaşabiliyorsanız normal kayıt yolunu kullanın; burada kişisel adresinizi yazın."];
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

/** Ayarı açık etkinliğin alan adı okul adresiyle eşleşmeli. */
export function schoolEmailMatchesEvent(schoolEmail: string, allowedDomain: string): boolean {
  return allowedDomain !== "" && emailDomain(schoolEmail) === allowedDomain.toLowerCase();
}
