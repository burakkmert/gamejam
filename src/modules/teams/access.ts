// Takım alanına erişim kuralları (saf fonksiyonlar, birim testli). Kabul testi 12.

import { can, type EventActor } from "@/lib/authz/permissions";

/**
 * Takım çalışma alanına (görevler, devlog, destek, dosyalar) kim girebilir?
 * - Takımın güncel üyeleri. Takımdan çıkarılan kişi listede olmadığı için erişimi hemen kapanır.
 * - Takımları yöneten organizatör ve destek veren eğitmenler.
 * Rol tek başına yetmez: başka takımdaki katılımcı bu takımın alanını göremez.
 */
export function canAccessTeam(actor: EventActor, memberIds: readonly string[]): boolean {
  if (memberIds.includes(actor.userId) && can(actor, "teams.view")) return true;
  return can(actor, "teams.manage") || can(actor, "support.handle");
}

/** Takım profilini ve görevlerini değiştirebilen: yalnızca güncel üyeler (arşivlenmemiş etkinlikte). */
export function canEditTeam(actor: EventActor, memberIds: readonly string[]): boolean {
  return memberIds.includes(actor.userId) && can(actor, "support.request");
}
