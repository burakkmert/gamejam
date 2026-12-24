import { describe, expect, it } from "vitest";
import { applyHref, calendarHref, mainNav, studioZones } from "@/components/site-links";

const base = { slug: "kamp-2027-bahar", timelineVisible: true } as const;

describe("site bağlantıları", () => {
  it("başvuru açıkken doğrudan forma, değilken etkinlik sayfasına gider", () => {
    expect(applyHref({ ...base, openPhase: "APPLICATION" })).toBe("/etkinlik/kamp-2027-bahar/basvuru");
    expect(applyHref({ ...base, openPhase: "COMPETITION" })).toBe("/etkinlik/kamp-2027-bahar");
    expect(applyHref(null)).toBe("/panel");
  });

  it("takvim bloğu gizliyse olmayan bir çapaya bağlantı vermez", () => {
    expect(calendarHref({ ...base, openPhase: null })).toBe("/etkinlik/kamp-2027-bahar#timeline");
    expect(calendarHref({ ...base, openPhase: null, timelineVisible: false })).toBe("/etkinlik/kamp-2027-bahar");
    expect(calendarHref(null)).toBe("/arsiv");
  });

  it("öne çıkan etkinlik yoksa yalnızca etkinlikten bağımsız bağlantılar kalır", () => {
    expect(mainNav(null).map((l) => l.href)).toEqual(["/oyunlar", "/arsiv"]);
    expect(mainNav({ ...base, openPhase: "APPLICATION" }).map((l) => l.label)).toEqual([
      "Oyuna Katıl",
      "Görev Haritası",
      "Oyun Salonu",
      "Kupa Odası",
      "Anı Duvarı",
      "Kayıtlı Oyunlar",
    ]);
  });

  it("odalar yeni adlarıyla aynı adreslere gider; panel yalnızca başvuru kapalıyken giriş ister", () => {
    const zones = (openPhase: "APPLICATION" | "COMPETITION" | "TRAINING") =>
      studioZones({ ...base, openPhase }).map((z) => [z.id, z.short, z.href, z.requiresLogin ?? false]);
    const event = "/etkinlik/kamp-2027-bahar";
    const others = [
      ["archive", "Kayıtlı Oyunlar", "/arsiv", false],
      ["gallery", "Anı Duvarı", `${event}/galeri`, false],
      ["jury", "Kupa Odası", `${event}/sonuclar`, false],
      ["arcade", "Oyun Salonu", "/oyunlar", false],
    ];
    const tail = [
      ["program", "Görev Haritası", `${event}#timeline`, false],
      ["stage", "Ana Sahne", event, false],
    ];
    expect(zones("APPLICATION")).toEqual([...others, ["desks", "Oyuna Katıl", `${event}/basvuru`, false], ...tail]);
    expect(zones("COMPETITION")).toEqual([...others, ["desks", "Oyununu Teslim Et", `${event}/takim`, true], ...tail]);
    const calm = studioZones({ ...base, openPhase: "TRAINING" }).find((z) => z.id === "desks");
    expect([calm?.short, calm?.href, calm?.requiresLogin]).toEqual(["Oyuncu Paneli", "/panel", true]);
  });

  it("jam sürerken menünün ilk bağlantısı oyun teslimine, takım sayfasına gider", () => {
    const nav = mainNav({ ...base, openPhase: "COMPETITION" });
    expect(nav[0]).toEqual({ href: "/etkinlik/kamp-2027-bahar/takim", label: "Oyununu Teslim Et" });
    expect(nav.map((l) => l.label)).not.toContain("Oyuna Katıl");
  });
});

describe("görevlinin menüsü", () => {
  const job = { href: "/yonetim/etkinlikler", label: "Yönetim", blurb: "Etkinlikleri yönet" };

  it("'Oyuna Katıl' ve 'Oyununu Teslim Et' yerine aynı yerde rolün ana işi durur", () => {
    for (const openPhase of ["APPLICATION", "COMPETITION", null] as const) {
      const labels = mainNav({ ...base, openPhase }, job).map((l) => l.label);
      expect(labels[0]).toBe("Yönetim");
      expect(labels).not.toContain("Oyuna Katıl");
      expect(labels).not.toContain("Oyununu Teslim Et");
      expect(labels.slice(1)).toEqual(["Görev Haritası", "Oyun Salonu", "Kupa Odası", "Anı Duvarı", "Kayıtlı Oyunlar"]);
    }
    expect(mainNav(null, job).map((l) => l.label)).toEqual(["Yönetim", "Oyun Salonu", "Kayıtlı Oyunlar"]);
  });

  it("odadaki masa da rolün ana işine gider; kaset kimliği aynı kalır", () => {
    const desks = studioZones({ ...base, openPhase: "COMPETITION" }, job).find((z) => z.id === "desks");
    expect(desks).toMatchObject({ id: "desks", href: "/yonetim/etkinlikler", label: "Yönetim", short: "Yönetim", requiresLogin: true });
  });

  it("yeni adlar da masa kasetini kullanır (kaset tasarımı değişmez)", async () => {
    const { cassetteFor } = await import("@/components/cassettes");
    for (const label of ["Yönetim", "Eğitimlerim", "Değerlendirme", "Rol İsteğim", "Oyuna Katıl", "Oyununu Teslim Et"]) {
      expect(cassetteFor(label)).toBe("desks");
    }
  });
});
