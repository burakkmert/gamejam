// Sayfadan odaya dönüşte paylaşılan anahtar (sunucu ve istemci dosyalarından içe aktarılabilir).

export const RETURN_KEY = "gj-oda-donus";

/** Sayfanın odadaki yeri. "account" TV'deki ve üst menüdeki "Oyuncu Girişi"dir. */
export type RoomZone = "archive" | "gallery" | "jury" | "arcade" | "desks" | "program" | "stage" | "account";

/** Ana sayfadayken menüdeki "Ana Sayfa" bağlantısına basılınca odaya giden olay: oda başlangıç görünümüne döner. */
export const ROOM_START_EVENT = "gj-oda-basa";

/**
 * Menüdeki "Ana Sayfa" bağlantısının tıklaması. Ana sayfadayken sayfa yeniden açılmaz: yukarı kaydırılır ve
 * oda başlangıç görünümüne döner. Başka sayfadayken ya da yeni sekmede açarken bağlantı her zamanki gibi çalışır.
 */
export function goToRoomStart(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; preventDefault(): void }) {
  if (window.location.pathname !== "/") return;
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  window.dispatchEvent(new Event(ROOM_START_EVENT));
}
