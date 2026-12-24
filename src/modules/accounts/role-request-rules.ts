// Kendi kaydolan eğitmen, jüri ve ekip üyelerinin rol istekleri: veritabanından bağımsız kurallar.
//
// - Kayıtta istenen rol yalnızca "onay bekliyor" olarak saklanır; onaylanana kadar hiçbir yetki vermez.
// - Onaylayabilen: sistem yöneticisi (her istek) ya da etkinliğin organizatörü (organizatör rolü hariç).
// - E-postası doğrulanmamış ya da pasif hesabın isteği onaylanamaz.

import { z } from "zod";
import type { EventRole, EventStatus, RoleRequestStatus } from "@/generated/prisma/client";
import { escapeHtml } from "@/lib/mail/mailer";
import { newPasswordField } from "@/modules/auth/password.schema";
import { ASSIGNABLE_ROLES } from "@/modules/events/event.schema";
import { ROLE_LABELS } from "@/modules/events/labels";

/** Kayıtta istenebilecek roller: davetle verilebilenlerle aynı. Katılımcı ve başvuru sahibi başvurudan gelir. */
export const STAFF_ROLES = ASSIGNABLE_ROLES;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Aynı IP adresinden saatte en fazla bu kadar kayıt denemesi (öğrenci ve ekip kaydı birlikte sayılır). */
export const REGISTER_RATE_LIMIT = { limit: 5, windowMs: 60 * 60 * 1000 } as const;

export const ROLE_REQUEST_STATUS_LABELS: Record<RoleRequestStatus, string> = {
  PENDING: "Onay bekliyor",
  APPROVED: "Onaylandı",
  REJECTED: "Reddedildi",
};

export const REGISTER_KINDS = { student: "Öğrenciyim", staff: "Eğitmen, jüri veya ekiptenim" } as const;
export type RegisterKind = keyof typeof REGISTER_KINDS;

export function registerKind(value: unknown): RegisterKind {
  return value === "staff" ? "staff" : "student";
}

const accountFields = {
  name: z.string().trim().min(3, "Adınızı ve soyadınızı girin.").max(100, "En fazla 100 karakter olabilir."),
  email: z.string().trim().toLowerCase().pipe(z.email("Geçerli bir e-posta adresi girin.")),
  newPassword: newPasswordField,
  confirmPassword: z.string(),
};

const passwordsMatch = { message: "Şifreler eşleşmiyor.", path: ["confirmPassword"] };

export const registerSchema = z
  .object(accountFields)
  .refine((d) => d.newPassword === d.confirmPassword, passwordsMatch);

export const staffRegisterSchema = z
  .object({
    ...accountFields,
    role: z.enum(STAFF_ROLES, { error: "Listeden bir rol seçin." }),
    eventId: z.string().trim().min(1, "Bir etkinlik seçin."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, passwordsMatch);

export type RegisterInput = z.infer<typeof registerSchema>;
export type StaffRegisterInput = z.infer<typeof staffRegisterSchema>;

export const NOT_STAFF_ROLE = "Bu rol kayıtla istenemez.";
export const ORGANIZER_ONLY_ADMIN = "Organizatör rolü isteğini yalnızca sistem yöneticisi karara bağlayabilir.";
export const EMAIL_NOT_VERIFIED = "E-posta adresi doğrulanmadan istek onaylanamaz.";
export const REQUEST_ALREADY_DECIDED = "Bu istek zaten sonuçlanmış.";

export function isStaffRole(role: string): role is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

/** Kim karar verebilir: sistem yöneticisi her isteğe; organizatör kendi etkinliğinde, organizatör rolü dışındakilere. */
export function canDecideRoleRequest(decider: { isSystemAdmin: boolean; organizesEvent: boolean }, role: EventRole): boolean {
  if (decider.isSystemAdmin) return true;
  return decider.organizesEvent && role !== "ORGANIZER";
}

export type RoleDecision = "approve" | "reject";

/** İstek karara bağlanabilir mi? Sorun varsa kullanıcıya gösterilecek açıklama döner. */
export function roleRequestProblem(
  request: { status: RoleRequestStatus; role: EventRole },
  user: { emailVerifiedAt: Date | null; isActive: boolean },
  event: { status: EventStatus },
  decision: RoleDecision,
): string | null {
  if (request.status !== "PENDING") return REQUEST_ALREADY_DECIDED;
  if (decision === "reject") return null;
  if (!isStaffRole(request.role)) return NOT_STAFF_ROLE;
  if (!user.isActive) return "Hesap pasif; istek onaylanamaz.";
  if (!user.emailVerifiedAt) return EMAIL_NOT_VERIFIED;
  if (event.status === "ARCHIVED") return "Arşivlenmiş etkinlikte rol verilemez.";
  return null;
}

export const ROLE_DECISION_MAIL_KIND = "account.role_request";

export function roleDecisionMail(p: { to: string; name: string; eventName: string; role: EventRole; approved: boolean; appUrl: string }) {
  const role = ROLE_LABELS[p.role].toLocaleLowerCase("tr");
  const line = p.approved
    ? `${p.eventName} etkinliğindeki ${role} rolü isteğiniz onaylandı. Giriş yaptığınızda panelinizde ilgili bölümleri görürsünüz.`
    : `${p.eventName} etkinliğindeki ${role} rolü isteğiniz onaylanmadı. Bir yanlışlık olduğunu düşünüyorsanız organizasyon ekibine yazın.`;
  const link = `${p.appUrl}/panel`;
  return {
    kind: ROLE_DECISION_MAIL_KIND,
    to: p.to,
    subject: p.approved ? "Rol isteğiniz onaylandı" : "Rol isteğiniz hakkında",
    text: [`Merhaba ${p.name},`, "", line, "", link].join("\n"),
    html: `<p>Merhaba ${escapeHtml(p.name)},</p>
<p>${escapeHtml(line)}</p>
<p><a href="${escapeHtml(link)}">Panelime git</a></p>`,
  };
}
