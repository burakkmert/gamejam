// Tarih yardımcıları. Uygulamadaki tüm tarihler Türkiye saatiyle gösterilir ve girilir.
// Türkiye 2016'dan beri yaz saati uygulamadığı için fark her zaman UTC+3'tür.

export const APP_TIME_ZONE = "Europe/Istanbul";
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** Date → <input type="datetime-local"> değeri ("2027-03-01T10:00"). */
export function toLocalInput(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> değeri → Date. Geçersizse null. */
export function fromLocalInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: APP_TIME_ZONE,
  }).format(date);
}

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: APP_TIME_ZONE }).format(date);
}

/** Tarihi verilen yıl kadar ileri/geri kaydırır (etkinlik kopyalarken kullanılır). */
export function addYears(date: Date, years: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCFullYear(copy.getUTCFullYear() + years);
  return copy;
}
