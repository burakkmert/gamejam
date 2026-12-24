// Etkinlik temasının ortak CSS değişkenleri: ana sayfa ve alt sayfalar aynı değerleri kullanır.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, fontStack, MIN_CONTRAST } from "@/modules/events/theme";
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, themeVars } from "@/modules/events/theme-style";

describe("themeVars", () => {
  it("tema yoksa varsayılan renk ve yazı tipini verir", () => {
    const vars = themeVars(null);
    expect(vars["--primary"]).toBe(DEFAULT_PRIMARY);
    expect(vars["--secondary"]).toBe(DEFAULT_SECONDARY);
    expect(vars["--font-heading"]).toBe(fontStack("Inter"));
  });

  it("temanın rengini ve yazı tipini taşır", () => {
    const vars = themeVars({ primaryColor: "#1D4ED8", secondaryColor: "#FDE68A", fontFamily: "Fraunces" });
    expect(vars["--primary"]).toBe("#1D4ED8");
    expect(vars["--secondary"]).toBe("#FDE68A");
    expect(vars["--font-heading"]).toBe(fontStack("Fraunces"));
  });

  it.each(["#000000", "#FFFFFF", "#1D4ED8", "#FDE68A", "#18181B", "#F4F4F5", "#C6F500", "#7C3AED"])(
    "%s üzerindeki yazı rengi kontrast kuralını sağlar",
    (color) => {
      const vars = themeVars({ primaryColor: color, secondaryColor: color, fontFamily: "Inter" });
      expect(contrastRatio(color, vars["--on-primary"])).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(color, vars["--on-secondary"])).toBeGreaterThanOrEqual(MIN_CONTRAST);
    },
  );

  it("bilinmeyen yazı tipi varsayılana düşer", () => {
    expect(themeVars({ primaryColor: "#000000", secondaryColor: "#FFFFFF", fontFamily: "Comic" })["--font-heading"]).toBe(fontStack("Inter"));
  });
});

describe("tema alt sayfalarda", () => {
  const pages = ["basvuru", "program", "galeri", "sonuclar", "takim", "takim/[teamId]", "jam"];
  it.each(pages)("%s sayfası temalı şeridi kullanır", (page) => {
    const text = readFileSync(join(process.cwd(), "src/app/etkinlik/[slug]", page, "page.tsx"), "utf8");
    expect(text).toContain("<EventThemeBand event={event} />");
  });

  it("ana sayfa temayı ortak yükleyiciden ve ortak değişkenlerden alır", () => {
    const text = readFileSync(join(process.cwd(), "src/app/etkinlik/[slug]/page.tsx"), "utf8");
    expect(text).toContain("loadEventTheme(event, preview)");
    expect(text).toContain("themeStyle(theme)");
  });
});
