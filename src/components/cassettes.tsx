// Üst menüdeki kasetlerin rengi ve 8x8 piksel resmi (console-bar.css). "#" dolu pikseldir.
// Masaüstü kasetleri ve telefon menüsündeki kaset rafı aynı listeyi kullanır.

import type { StudioZoneId } from "./site-links";

export type CassetteId = StudioZoneId | "home";

export const CASSETTES: Record<CassetteId, { color: string; pixels: string[] }> = {
  home:    { color: "#4fd6c2", pixels: ["...##...", "..####..", ".######.", "########", ".######.", ".##..##.", ".##..##.", ".##..##."] },
  desks:   { color: "#c6f500", pixels: ["########", "#.#....#", "#.###..#", "#.####.#", "#.###..#", "#.#....#", "########", "..####.."] },
  program: { color: "#ff5fa8", pixels: [".##.....", ".#####..", ".######.", ".#####..", ".##.....", ".##.....", ".##.#.#.", "####...."] },
  arcade:  { color: "#a48bff", pixels: ["..##....", "..##....", "...#....", "...#..#.", ".######.", "########", "########", "#......#"] },
  jury:    { color: "#ffb02e", pixels: [".######.", "########", "#.####.#", ".######.", "..####..", "...##...", "...##...", "..####.."] },
  gallery: { color: "#25b8ff", pixels: ["########", "#......#", "#....#.#", "#.#....#", "#.###..#", "#.####.#", "########", "########"] },
  archive: { color: "#c3bfdc", pixels: [".######.", ".#....#.", ".#.##.#.", ".#....#.", ".######.", ".######.", ".#.##.#.", ".#.##.#."] },
  stage:   { color: "#c6f500", pixels: ["...##...", "..####..", "..####..", "..####..", ".#.##.#.", "..####..", "...##...", "..####.."] },
};

/** Üst menü bağlantısının kaseti adından bulunur; mainNav çıktısına alan eklenmez. */
const BY_LABEL: Record<string, CassetteId> = {
  "Ana Sayfa": "home",
  "Oyuna Katıl": "desks",
  "Oyununu Teslim Et": "desks",
  // Görevlilerde aynı yerde duran rolün ana işi; kaset aynıdır.
  Yönetim: "desks",
  Eğitimlerim: "desks",
  Değerlendirme: "desks",
  "Rol İsteğim": "desks",
  "Görev Haritası": "program",
  "Oyun Salonu": "arcade",
  "Kupa Odası": "jury",
  "Anı Duvarı": "gallery",
  "Kayıtlı Oyunlar": "archive",
};

export function cassetteFor(label: string): CassetteId {
  return BY_LABEL[label] ?? "home";
}

/** 8x8 piksel düzenini tek bir SVG yoluna çevirir. */
export function pixelPath(pixels: string[]): string {
  let d = "";
  pixels.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === "#") d += `M${x} ${y}h1v1h-1z`;
  });
  return d;
}

const PATHS = Object.fromEntries(Object.entries(CASSETTES).map(([id, c]) => [id, pixelPath(c.pixels)])) as Record<CassetteId, string>;

export function CassetteArt({ id }: { id: CassetteId }) {
  return (
    <span className="kb-resim" aria-hidden>
      <svg viewBox="0 0 8 8" shapeRendering="crispEdges">
        <path d={PATHS[id]} />
      </svg>
    </span>
  );
}
