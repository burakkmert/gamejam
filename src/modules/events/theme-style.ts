// Etkinlik temasının sayfaya uygulanışı: CSS değişkenleri. Etkinlik ana sayfası ve alt sayfaları
// (başvuru, program, galeri, sonuçlar, takım, jam) aynı değerleri buradan alır.
// Yazı rengi her zaman renge göre seçilir (readableTextOn), kontrast kuralı burada da geçerlidir.

import type { CSSProperties } from "react";
import { fontStack, readableTextOn } from "./theme";

export const DEFAULT_PRIMARY = "#18181B";
export const DEFAULT_SECONDARY = "#F4F4F5";
export const DEFAULT_FONT = "Inter";

export interface ThemeColors {
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
}

export interface EventThemeVars {
  "--primary": string;
  "--secondary": string;
  "--on-primary": string;
  "--on-secondary": string;
  "--font-heading": string;
}

/** Temanın CSS değişkenleri. Tema yoksa varsayılan renk ve yazı tipi kullanılır. */
export function themeVars(theme: ThemeColors | null | undefined): EventThemeVars {
  const primary = theme?.primaryColor ?? DEFAULT_PRIMARY;
  const secondary = theme?.secondaryColor ?? DEFAULT_SECONDARY;
  return {
    "--primary": primary,
    "--secondary": secondary,
    "--on-primary": readableTextOn(primary),
    "--on-secondary": readableTextOn(secondary),
    "--font-heading": fontStack(theme?.fontFamily ?? DEFAULT_FONT),
  };
}

export function themeStyle(theme: ThemeColors | null | undefined): CSSProperties {
  return themeVars(theme) as CSSProperties;
}
