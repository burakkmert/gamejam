// Eğitim takvimi: aylık ızgara ve iCalendar (.ics) çıktısı. Saf fonksiyonlar.
// Günler Türkiye saatine göre belirlenir (UTC+3, yaz saati yok; bkz. lib/datetime.ts).

const OFFSET_MS = 3 * 60 * 60 * 1000;

/** Tarihin Türkiye saatine göre günü: "2027-03-08". */
export function localDayKey(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Tarihin Türkiye saatine göre ayı: "2027-03". */
export function localMonthKey(date: Date): string {
  return localDayKey(date).slice(0, 7);
}

/** Türkiye saatine göre "10:00". */
export function localTime(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(11, 16);
}

export interface CalendarDay {
  key: string;
  day: number;
  inMonth: boolean;
}

/**
 * Ayın ızgarası: haftalar Pazartesi başlar; ilk ve son haftadaki komşu ay günleri de yer alır
 * (inMonth=false). month 1–12.
 */
export function monthGrid(year: number, month: number): CalendarDay[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Pazartesi = 0
  const start = new Date(first.getTime() - lead * 86_400_000);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const weeks = Math.ceil((lead + daysInMonth) / 7);
  const grid: CalendarDay[][] = [];
  for (let w = 0; w < weeks; w++) {
    const row: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getTime() + (w * 7 + d) * 86_400_000);
      row.push({ key: date.toISOString().slice(0, 10), day: date.getUTCDate(), inMonth: date.getUTCMonth() === month - 1 });
    }
    grid.push(row);
  }
  return grid;
}

/** İlk ve son oturumun ayı arasındaki bütün aylar ("2027-03", "2027-04"…); oturum yoksa boş. */
export function monthsSpanned(dates: readonly Date[]): { year: number; month: number; key: string }[] {
  if (dates.length === 0) return [];
  const keys = dates.map(localMonthKey).sort();
  const [fy, fm] = keys[0]!.split("-").map(Number) as [number, number];
  const [ly, lm] = keys[keys.length - 1]!.split("-").map(Number) as [number, number];
  const out: { year: number; month: number; key: string }[] = [];
  for (let y = fy, m = fm; y < ly || (y === ly && m <= lm); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    out.push({ year: y, month: m, key: `${y}-${String(m).padStart(2, "0")}` });
    if (out.length > 24) break; // Bozuk veriye karşı sınır: en fazla iki yıl.
  }
  return out;
}

export const MONTH_NAMES = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const WEEKDAY_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

/* ---------- iCalendar (RFC 5545) ---------- */

export interface IcsSession {
  id: string;
  title: string;
  description: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
  updatedAt: Date;
  url: string;
}

/** Metin değerlerinde \ ; , ve satır sonu kaçışlanır. */
export function escapeIcsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** UTC zaman damgası: 20270308T070000Z. */
export function icsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** 75 baytı aşan satırlar katlanır (devam satırı bir boşlukla başlar); çok baytlı harfler bölünmez. */
export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/**
 * Etkinliğin eğitim programı. UID oturum kimliğinden üretilir: dosya yeniden içe aktarıldığında takvim
 * uygulaması aynı oturumu günceller, çoğaltmaz. SEQUENCE, güncelleme zamanından türetilir.
 */
export function toIcs(input: { calendarName: string; host: string; now: Date; sessions: readonly IcsSession[] }): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BAUN Game Jam//Egitim Programi//TR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(input.calendarName)}`,
    "X-WR-TIMEZONE:Europe/Istanbul",
  ];
  for (const s of input.sessions) {
    const description = [s.description, s.url].filter(Boolean).join("\n\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:egitim-${s.id}@${input.host}`,
      `DTSTAMP:${icsDate(input.now)}`,
      `LAST-MODIFIED:${icsDate(s.updatedAt)}`,
      `SEQUENCE:${Math.floor(s.updatedAt.getTime() / 1000) % 2_000_000_000}`,
      `DTSTART:${icsDate(s.startsAt)}`,
      `DTEND:${icsDate(s.endsAt)}`,
      `SUMMARY:${escapeIcsText(s.title)}`,
      ...(s.location ? [`LOCATION:${escapeIcsText(s.location)}`] : []),
      ...(description ? [`DESCRIPTION:${escapeIcsText(description)}`] : []),
      `URL:${s.url}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}
