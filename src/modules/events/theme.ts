// Görsel tema kuralları: yazı tipleri, ana sayfa blokları, renk kontrastı.
// Bu dosya hem sunucuda hem tarayıcıda (canlı kontrast uyarısı) kullanılır.

export const FONT_OPTIONS = {
  Inter: { label: "Inter (modern)", stack: 'Inter, "Helvetica Neue", Arial, sans-serif' },
  Geist: { label: "Geist", stack: "var(--font-geist-sans), Arial, sans-serif" },
  Serif: { label: "Serif (klasik)", stack: 'Georgia, "Times New Roman", serif' },
  Mono: { label: "Mono (kod)", stack: "var(--font-geist-mono), ui-monospace, monospace" },
  Rounded: { label: "Yuvarlak", stack: 'ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif' },
  Lexend: { label: "Lexend (okunaklı)", stack: "var(--font-lexend), system-ui, sans-serif" },
  Fraunces: { label: "Fraunces (zarif serif)", stack: "var(--font-fraunces), Georgia, serif" },
  Pixel: { label: "Pixelify (piksel)", stack: "var(--font-pixelify), system-ui, sans-serif" },
  Oswald: { label: "Oswald (dar, güçlü)", stack: 'var(--font-oswald), "Arial Narrow", sans-serif' },
} as const;

export type FontId = keyof typeof FONT_OPTIONS;
export const FONT_IDS = Object.keys(FONT_OPTIONS) as FontId[];

export function fontStack(id: string): string {
  return id in FONT_OPTIONS ? FONT_OPTIONS[id as FontId].stack : FONT_OPTIONS.Inter.stack;
}

/** Etkinlik ana sayfasında gösterilebilecek bloklar. */
export const HOME_BLOCKS = {
  hero: "Giriş (başlık ve açıklama)",
  countdown: "Geri sayım",
  about: "Etkinlik hakkında ve kurallar",
  timeline: "Takvim",
  organizers: "Organizatörler",
  trainers: "Eğitmenler",
  sponsors: "Sponsorlar",
  faq: "Sık sorulan sorular",
} as const;

export type HomeBlock = keyof typeof HOME_BLOCKS;
export const HOME_BLOCK_IDS = Object.keys(HOME_BLOCKS) as HomeBlock[];
export const DEFAULT_HOME_LAYOUT: HomeBlock[] = [...HOME_BLOCK_IDS];

/** Veritabanındaki homeLayout değerini güvenli biçimde okur: bilinmeyen ve tekrar eden bloklar atılır. */
export function parseHomeLayout(value: unknown): HomeBlock[] {
  if (!Array.isArray(value)) return DEFAULT_HOME_LAYOUT;
  const seen = new Set<HomeBlock>();
  for (const item of value) {
    if (typeof item === "string" && item in HOME_BLOCKS) seen.add(item as HomeBlock);
  }
  return [...seen];
}

/**
 * Formdaki sıra numaralarından düzen üretir. 0 ya da boş = blok gizli.
 * Aynı numarayı alan bloklar tanım sırasına göre dizilir.
 */
export function layoutFromOrder(order: Partial<Record<HomeBlock, number>>): HomeBlock[] {
  return HOME_BLOCK_IDS.filter((id) => (order[id] ?? 0) > 0).sort((a, b) => (order[a] ?? 0) - (order[b] ?? 0));
}

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** WCAG göreli parlaklık. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** İki renk arasındaki WCAG kontrast oranı (1 ile 21 arası). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Normal metin için WCAG AA en düşük oranı. */
export const MIN_CONTRAST = 4.5;
export const LIGHT_TEXT = "#FFFFFF";
export const DARK_TEXT = "#111827";

/**
 * Renk üzerinde en okunaklı yazı rengi: beyaz ya da koyu, kontrastı yüksek olan.
 * Organizatör hangi rengi seçerse seçsin tema rengi üzerindeki metin okunur kalır (WCAG AA).
 */
export function readableTextOn(background: string): string {
  if (!HEX_COLOR.test(background)) return DARK_TEXT;
  return contrastRatio(background, LIGHT_TEXT) >= contrastRatio(background, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/** Eski adlar (yazı rengi artık renge göre seçilir; bkz. readableTextOn). */
export const TEXT_ON_PRIMARY = LIGHT_TEXT;
export const TEXT_ON_SECONDARY = DARK_TEXT;

/**
 * Tema renkleri okunabilir değilse uyarı mesajları döner. Yazı rengi otomatik seçildiği için uyarı yalnızca
 * renk ne beyaz ne koyu yazıyla yeterli kontrast veremiyorsa (orta tonlar) çıkar.
 */
export function themeContrastWarnings(primary: string, secondary: string): string[] {
  const warnings: string[] = [];
  if (!HEX_COLOR.test(primary) || !HEX_COLOR.test(secondary)) return warnings;
  const best = (c: string) => contrastRatio(c, readableTextOn(c));
  const p = best(primary);
  if (p < MIN_CONTRAST) {
    warnings.push(
      `Ana renk üzerindeki yazı zor okunur (en iyi oran ${p.toFixed(1)}:1, en az ${MIN_CONTRAST}:1 olmalı). Daha koyu ya da daha açık bir ana renk seçin.`,
    );
  }
  const s = best(secondary);
  if (s < MIN_CONTRAST) {
    warnings.push(
      `İkincil renk üzerindeki yazı zor okunur (en iyi oran ${s.toFixed(1)}:1, en az ${MIN_CONTRAST}:1 olmalı). Daha koyu ya da daha açık bir ikincil renk seçin.`,
    );
  }
  return warnings;
}
