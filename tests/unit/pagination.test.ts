import { describe, expect, it } from "vitest";
import { pageHref, pageWindow, parsePage } from "@/lib/pagination";

describe("sayfalama", () => {
  it("adres çubuğundaki sayfa değeri güvenle okunur", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(["2", "5"])).toBe(2);
    for (const bad of [undefined, "", "0", "-1", "1.5", "abc", "1e3x"]) expect(parsePage(bad)).toBe(1);
  });

  it("pencere toplam kayda göre hesaplanır; aralık dışı sayfa en yakın geçerli sayfaya çekilir", () => {
    expect(pageWindow(95, 1, 30)).toEqual({ pages: 4, current: 1, skip: 0, take: 30 });
    expect(pageWindow(95, 4, 30)).toMatchObject({ current: 4, skip: 90 });
    expect(pageWindow(95, 99, 30)).toMatchObject({ current: 4, skip: 90 });
    expect(pageWindow(0, 5, 30)).toEqual({ pages: 1, current: 1, skip: 0, take: 30 });
  });

  it("bağlantı filtreleri korur, yalnızca sayfayı değiştirir; ilk sayfada ?sayfa yazılmaz", () => {
    const q = { album: "a1", gun: "2026-12-01", sayfa: "2", bos: "" };
    expect(pageHref("/etkinlik/x/galeri", q, 3)).toBe("/etkinlik/x/galeri?album=a1&gun=2026-12-01&sayfa=3");
    expect(pageHref("/etkinlik/x/galeri", q, 1)).toBe("/etkinlik/x/galeri?album=a1&gun=2026-12-01");
    expect(pageHref("/bildirimler", {}, 1)).toBe("/bildirimler");
    // Değerler kodlanır; adres enjeksiyonu yapılamaz.
    expect(pageHref("/p", { q: "a&b=c" }, 2)).toBe("/p?q=a%26b%3Dc&sayfa=2");
  });
});
