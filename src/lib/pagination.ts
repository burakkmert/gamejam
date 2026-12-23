// Ortak sayfalama: adres çubuğundaki ?sayfa= değeri, veritabanı penceresi (skip/take) ve sayfa bağlantıları.
// Bozuk ya da aralık dışı sayfa numarası hata vermez, en yakın geçerli sayfaya döner.

export const PAGE_PARAM = "sayfa";

/** ?sayfa= değerini pozitif tam sayıya çevirir; geçersizse 1. */
export function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Toplam kayıt ve istenen sayfadan veritabanı penceresi; sayfa son sayfayı aşarsa son sayfaya çekilir. */
export function pageWindow(total: number, page: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  return { pages, current, skip: (current - 1) * size, take: size };
}

/** Mevcut sorgu değerlerini koruyarak yalnızca sayfayı değiştiren bağlantı. İlk sayfada ?sayfa yazılmaz. */
export function pageHref(path: string, query: Record<string, string | string[] | undefined>, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === PAGE_PARAM || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) if (v !== "") params.append(key, v);
  }
  if (page > 1) params.set(PAGE_PARAM, String(page));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
