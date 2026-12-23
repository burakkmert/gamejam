// Merkezi yetki tanımları.
//
// Kural: Sayfa, form işlemi ya da API, bir şey yapmadan önce authorize() ile
// "bu kişi bu etkinlikte bu işi yapabilir mi?" sorusunu sorar. Rollerin neyi
// yapabildiği yalnızca bu dosyada tanımlıdır; kodun başka yerinde
// `if (role === "ORGANIZER")` gibi kontroller yazılmaz.
//
// Bu dosya veritabanına bağlı değildir; bütün kurallar birim testlerle denenir.

import type { EventRole, EventStatus } from "@/generated/prisma/client";
import { ForbiddenError, NotFoundError } from "@/lib/errors";

/** Etkinlik içindeki izinler ve açıklamaları. Yetki matrisi belgesi bu listeden üretilir. */
export const EVENT_PERMISSIONS = {
  "event.view": "Etkinlik paneline erişme",
  "event.admin.view": "Etkinlik yönetim sayfalarını görme (salt okunur)",
  "event.edit": "Etkinlik bilgilerini ve ayarlarını (kontenjan, kurallar, tarihler) düzenleme",
  "event.theme.edit": "Etkinlik temasını ve ana sayfa düzenini düzenleme",
  "event.roles.assign": "Etkinliğe organizatör, eğitmen, jüri ve diğer rolleri atama",
  "applications.view": "Tüm başvuruları ve transkriptleri görme",
  "applications.review": "Başvuruları puanlama, kabul ve ret",
  "trainings.view": "Eğitim programını ve materyallerini görme",
  "trainings.manage": "Eğitim planlama, eğitmen atama, program değişikliği",
  "trainings.materials.upload": "Eğitim materyali yükleme",
  "trainings.questions.ask": "Eğitim hakkında soru sorma",
  "trainings.questions.answer": "Eğitim sorularını cevaplama",
  "attendance.take": "Yoklama alma",
  "payouts.view.own": "Kendi hakedişini görme",
  "payouts.manage": "Ücret tarifeleri, süre onayı ve ödeme raporları",
  "creative.submit": "Yaratıcı girdi gönderme",
  "teams.view": "Takımları görme",
  "teams.manage": "Takım oluşturma ve düzenleme",
  "jam.manage": "Jam temasını, açıklanma zamanını ve teslim süresini yönetme",
  "support.request": "Takım adına destek talebi açma",
  "support.handle": "Destek taleplerini üstlenme ve çözme",
  "submissions.submit": "Oyun teslimi yapma (yalnızca kendi takımı için)",
  "submissions.view": "Tüm oyun teslimlerini görme",
  "submissions.publish": "Oyunun yayınlanmasını onaylama",
  "jury.manage": "Jüri kriterlerini, ağırlıkları ve atamaları yönetme",
  "jury.evaluate": "Oyunlara puan verme (yalnızca kendi puanları)",
  "results.view": "Sonuçları görme",
  "announcements.manage": "Duyuru oluşturma ve planlama",
  "gallery.post": "Galeriye fotoğraf/video paylaşma",
  "gallery.moderate": "Galeri içeriklerini kaldırma",
  "certificates.manage": "Sertifika şablonları ve üretimi",
  "budget.manage": "Bütçe, envanter ve organizatör görevleri",
  "reports.view": "Raporları ve istatistikleri görme",
  "audit.view": "İşlem kayıtlarını (audit log) görme",
} as const;

export type EventPermission = keyof typeof EVENT_PERMISSIONS;

/** Sistem geneli izinler. Yalnızca sistem yöneticisinde bulunur. */
export const SYSTEM_PERMISSIONS = {
  "system.users.manage": "Kullanıcı oluşturma, pasifleştirme ve rol düzenleme",
  "system.events.create": "Yeni etkinlik oluşturma ve etkinlik kopyalama",
  "system.audit.view": "Tüm sistemin işlem kayıtlarını görme",
  "system.catalog.manage": "Fakülte ve bölüm listelerini yönetme",
} as const;

export type SystemPermission = keyof typeof SYSTEM_PERMISSIONS;

/**
 * Yalnızca okuma yapan izinler. Arşivlenmiş etkinlikte sadece bunlar kullanılabilir;
 * böylece geçmiş yılların verisi korunur.
 */
export const READ_ONLY_PERMISSIONS: ReadonlySet<EventPermission> = new Set<EventPermission>([
  "event.view",
  "event.admin.view",
  "applications.view",
  "trainings.view",
  "payouts.view.own",
  "teams.view",
  "submissions.view",
  "results.view",
  "reports.view",
  "audit.view",
]);

const ALL_EVENT_PERMISSIONS = Object.keys(EVENT_PERMISSIONS) as EventPermission[];

/** Hangi rolün hangi izinlere sahip olduğu. */
export const ROLE_PERMISSIONS: Record<EventRole, readonly EventPermission[]> = {
  // Organizatör etkinliği yönetir. Bağımsızlık için jüri puanı veremez;
  // katılımcı işlemleri (girdi, teslim) de onun adına yapılamaz.
  ORGANIZER: ALL_EVENT_PERMISSIONS.filter(
    (p) =>
      p !== "jury.evaluate" &&
      p !== "creative.submit" &&
      p !== "submissions.submit" &&
      p !== "trainings.questions.ask" &&
      p !== "support.request" &&
      p !== "payouts.view.own",
  ),
  INSTRUCTOR: [
    "event.view",
    "trainings.view",
    "trainings.materials.upload",
    "trainings.questions.answer",
    "attendance.take",
    "payouts.view.own",
    "teams.view",
    "support.handle",
    "gallery.post",
  ],
  ASSISTANT_INSTRUCTOR: [
    "event.view",
    "trainings.view",
    "trainings.materials.upload",
    "trainings.questions.answer",
    "attendance.take",
    "payouts.view.own",
    "teams.view",
    "support.handle",
    "gallery.post",
  ],
  JURY: ["event.view", "submissions.view", "jury.evaluate", "results.view"],
  PARTICIPANT: [
    "event.view",
    "trainings.view",
    "trainings.questions.ask",
    "creative.submit",
    "teams.view",
    "support.request",
    "submissions.submit",
    "gallery.post",
    "results.view",
  ],
  // Başvuru sahibi yalnızca kendi başvurusunu görür (sahiplik kontrolüyle).
  APPLICANT: ["event.view"],
};

/** Bir kişinin belirli bir etkinlikteki durumu. */
export interface EventActor {
  userId: string;
  isSystemAdmin: boolean;
  eventId: string;
  eventStatus: EventStatus;
  roles: readonly EventRole[];
}

export interface SystemActor {
  userId: string;
  isSystemAdmin: boolean;
}

export function can(actor: EventActor, permission: EventPermission): boolean {
  // Arşivlenmiş etkinlikte yalnızca okuma yapılabilir. Sistem yöneticisi etkinliği
  // arşivden çıkarabildiği için bu kuraldan muaftır.
  if (actor.eventStatus === "ARCHIVED" && !actor.isSystemAdmin && !READ_ONLY_PERMISSIONS.has(permission)) {
    return false;
  }
  if (actor.isSystemAdmin) return true;
  return actor.roles.some((role) => ROLE_PERMISSIONS[role].includes(permission));
}

/** İzin yoksa 403 fırlatır. */
export function authorize(actor: EventActor, permission: EventPermission): void {
  if (!can(actor, permission)) throw new ForbiddenError();
}

/** Sistem geneli izinlerin hepsi yalnızca sistem yöneticisindedir. */
export function canSystem(actor: SystemActor, permission: SystemPermission): boolean {
  return actor.isSystemAdmin && permission in SYSTEM_PERMISSIONS;
}

export function authorizeSystem(actor: SystemActor, permission: SystemPermission): void {
  if (!canSystem(actor, permission)) throw new ForbiddenError();
}

/**
 * Kişiye ait bir kaynağa (başvuru, hakediş, jüri puanı, takım teslimi) erişim.
 *
 * Erişebilenler:
 * - kaynağın sahibi, `ownPermission` iznine sahipse,
 * - ya da herkesinkini görebilen `anyPermission` iznine sahip olan (ör. organizatör).
 *
 * İzin yoksa 403 yerine 404 döner: başkasına ait bir kaydın var olup olmadığı
 * bile dışarıya sızmamalıdır (IDOR koruması).
 */
export function authorizeResource(
  actor: EventActor,
  resource: { ownerIds: readonly string[] },
  rule: { ownPermission?: EventPermission; anyPermission?: EventPermission },
): void {
  if (rule.anyPermission && can(actor, rule.anyPermission)) return;
  const isOwner = resource.ownerIds.includes(actor.userId);
  if (isOwner && rule.ownPermission && can(actor, rule.ownPermission)) return;
  throw new NotFoundError();
}
