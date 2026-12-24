// Davetle hesap açmanın veritabanından bağımsız kuralları (birim testli).
//
// Öğrenci olmayan kişiler (eğitmen, yardımcı eğitmen, jüri, organizatör) /kayit ile hesap açamaz;
// hesaplarını organizasyon ekibi davetle açar. Davet e-postasındaki tek kullanımlık bağlantıyla kişi
// şifresini belirler. Bağlantı kuyruktaki e-posta metnine yazılmaz: metinde yalnızca INVITE_LINK_SLOT
// durur, token gönderim anında üretilir ve veritabanında yalnızca SHA-256 özeti saklanır.

import { z } from "zod";
import type { EventRole } from "@/generated/prisma/client";
import { escapeHtml } from "@/lib/mail/mailer";
import { ASSIGNABLE_ROLES } from "@/modules/events/event.schema";
import { ROLE_LABELS } from "@/modules/events/labels";

/** Davet bağlantısının geçerlilik süresi: 72 saat (gönderildiği andan itibaren). */
export const INVITE_TOKEN_TTL_MS = 72 * 60 * 60 * 1000;
/** Bir kişiye bir saatte gönderilebilecek en fazla davet e-postası (ilk davet dahil). */
export const MAX_INVITE_MAILS_PER_HOUR = 3;
/** Şifre belirleme sayfası. (/davet katılım onayı için kullanılır.) */
export const INVITE_PATH = "/hesap-ac";
/** E-posta kuyruğundaki türü; gönderici bu türde bağlantıyı gönderim anında üretir. */
export const INVITE_MAIL_KIND = "account.invite";
/** Kuyruktaki metinde bağlantının yeri. Gerçek bağlantı yalnızca giden e-postada bulunur. */
export const INVITE_LINK_SLOT = "{{DAVET_BAGLANTISI}}";

export const INVALID_INVITE_LINK =
  "Davet bağlantısı geçersiz, daha önce kullanılmış ya da süresi dolmuş. Organizasyon ekibinden yeni davet isteyin.";
export const INVITE_RATE_LIMITED = "Bu kişiye son bir saatte çok fazla davet gönderildi. Lütfen bir saat sonra tekrar deneyin.";
export const EMAIL_TAKEN =
  "Bu e-postayla zaten bir hesap var. Rolü etkinliğin Roller sayfasından atayın; hesap sahibi şifresini unuttuysa şifre sıfırlama bağlantısı isteyebilir.";

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function isAssignableRole(role: string): role is AssignableRole {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(role);
}

const nameField = z.string().trim().min(3, "Ad ve soyadı girin.").max(100, "En fazla 100 karakter olabilir.");
const emailField = z.string().trim().toLowerCase().pipe(z.email("Geçerli bir e-posta adresi girin."));

/** Kullanıcılar sayfasındaki "Kişi davet et" formu. Etkinlik ve rol isteğe bağlıdır ama birlikte seçilir. */
export const inviteSchema = z
  .object({
    name: nameField,
    email: emailField,
    eventId: z.string().trim().default(""),
    role: z.union([z.literal(""), z.enum(ASSIGNABLE_ROLES, { error: "Listeden bir rol seçin." })]).default(""),
  })
  .superRefine((d, ctx) => {
    if (d.eventId && !d.role) ctx.addIssue({ code: "custom", path: ["role"], message: "Etkinlik seçtiyseniz rolü de seçin." });
    if (d.role && !d.eventId) ctx.addIssue({ code: "custom", path: ["eventId"], message: "Rol için etkinliği de seçin." });
  })
  .transform((d) => ({
    name: d.name,
    email: d.email,
    assignment: d.eventId && d.role ? { eventId: d.eventId, role: d.role } : null,
  }));

export type InviteInput = z.infer<typeof inviteSchema>;

/** Etkinliğin Roller sayfası: hesap varsa yalnızca rol atanır; yoksa ad soyad girilir ve davet gider. */
export const eventRoleInviteSchema = z.object({
  email: emailField,
  role: z.enum(ASSIGNABLE_ROLES, { error: "Listeden bir rol seçin." }),
  name: z.string().trim().max(100, "En fazla 100 karakter olabilir.").default(""),
});

export function nameForNewAccount(name: string): string {
  const parsed = nameField.safeParse(name);
  if (!parsed.success) return "";
  return parsed.data;
}

/** Bağlantının durumu. Kişiye yalnızca geçerli ya da geçersiz denir; nedeni ayrıntılı söylenmez. */
export function inviteTokenProblem(
  record: { type: string; usedAt: Date | null; expiresAt: Date; userActive: boolean; hasPassword: boolean } | null,
  now: Date,
): "missing" | "wrong-type" | "used" | "expired" | "inactive" | "already-active" | null {
  if (!record) return "missing";
  if (record.type !== "ACTIVATION") return "wrong-type";
  if (record.usedAt) return "used";
  if (record.expiresAt <= now) return "expired";
  if (!record.userActive) return "inactive";
  if (record.hasPassword) return "already-active";
  return null;
}

/** Son bir saatte gönderilen davet sayısına göre yeni davet gönderilebilir mi? */
export function canSendInvite(sentInLastHour: number): boolean {
  return sentInLastHour < MAX_INVITE_MAILS_PER_HOUR;
}

/** Şifre belirlenmemiş ve pasifleştirilmemiş hesap: listede "Davet bekliyor". */
export function isInvitePending(user: { passwordHash: string | null; isActive: boolean }): boolean {
  return user.passwordHash === null && user.isActive;
}

/** Kuyruğa yazılan davet e-postası. Bağlantının yerinde INVITE_LINK_SLOT durur. */
export function inviteMail(input: {
  to: string;
  name: string;
  appUrl: string;
  eventId?: string | null;
  event?: { name: string; role: EventRole } | null;
}) {
  const validHours = INVITE_TOKEN_TTL_MS / 3_600_000;
  const roleLine = input.event ? `${input.event.name} etkinliğinde ${ROLE_LABELS[input.event.role]} rolüyle yer alıyorsunuz.` : null;
  const loginUrl = `${input.appUrl}/giris`;
  const text = [
    `Merhaba ${input.name},`,
    "",
    "Game Jam Platformu'nda sizin için organizasyon ekibi bir hesap açtı.",
    ...(roleLine ? [roleLine] : []),
    `Şifrenizi belirlemek için aşağıdaki bağlantıyı açın (${validHours} saat geçerlidir, tek kullanımlıktır):`,
    "",
    INVITE_LINK_SLOT,
    "",
    `Şifrenizi belirledikten sonra ${loginUrl} adresinden giriş yapabilirsiniz.`,
    "Bu daveti beklemiyorsanız e-postayı dikkate almayın; şifre belirlenmeden hesap kullanılamaz.",
  ].join("\n");
  const html = `<p>Merhaba ${escapeHtml(input.name)},</p>
<p>Game Jam Platformu'nda sizin için organizasyon ekibi bir hesap açtı.${roleLine ? ` ${escapeHtml(roleLine)}` : ""}</p>
<p><a href="${INVITE_LINK_SLOT}">Şifremi belirle</a></p>
<p>Bağlantı ${validHours} saat geçerlidir ve yalnızca bir kez kullanılabilir. Şifrenizi belirledikten sonra <a href="${escapeHtml(loginUrl)}">giriş sayfasından</a> girebilirsiniz.</p>
<p>Bu daveti beklemiyorsanız e-postayı dikkate almayın; şifre belirlenmeden hesap kullanılamaz.</p>`;
  return { kind: INVITE_MAIL_KIND, eventId: input.eventId ?? null, to: input.to, subject: "Game Jam Platformu'na davet edildiniz", text, html };
}

/** Gönderim anında bağlantıyı yerine koyar (HTML'de kaçışlı). */
export function fillInviteLink(mail: { text: string; html: string | null }, link: string): { text: string; html: string | null } {
  return {
    text: mail.text.split(INVITE_LINK_SLOT).join(link),
    html: mail.html === null ? null : mail.html.split(INVITE_LINK_SLOT).join(escapeHtml(link)),
  };
}

export function inviteLink(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/$/, "")}${INVITE_PATH}?token=${encodeURIComponent(token)}`;
}
