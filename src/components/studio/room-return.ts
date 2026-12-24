// Sayfadan odaya dönüşte paylaşılan anahtar (sunucu ve istemci dosyalarından içe aktarılabilir).

export const RETURN_KEY = "gj-oda-donus";

/** Sayfanın odadaki yeri. "account" TV'deki ve üst menüdeki "Oyuncu Girişi"dir. */
export type RoomZone = "archive" | "gallery" | "jury" | "arcade" | "desks" | "program" | "stage" | "account";
