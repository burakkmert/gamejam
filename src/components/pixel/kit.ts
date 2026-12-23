// Piksel sahne çizim takımı: oda arka planları bu küçük kurucuyla üretilir.
// Her sahne bir ağaçtır (dikdörtgen, çokgen, grup). Renk "#rrggbb" sabit; "wall" gibi ad
// → --px-wall CSS değişkeni (gündüz/gece paletleri ilgili odanın CSS dosyasında).
// Sınıflar: sd / sn (yalnızca gündüz / gece), fx-* (yavaş sürekli hareket).

export type PixelNode =
  | { t: "r"; x: number; y: number; w: number; h: number; f: string; o?: number; cls?: string }
  | { t: "p"; points: string; f: string; o?: number; cls?: string }
  | { t: "g"; cls?: string; children: PixelNode[] };

export function createScene() {
  const root: PixelNode[] = [];
  let cur = root;

  const r = (x: number, y: number, w: number, h: number, f: string, cls?: string, o?: number) => {
    cur.push({ t: "r", x, y, w, h, f, cls, o });
  };
  const poly = (points: string, f: string, cls?: string, o?: number) => {
    cur.push({ t: "p", points, f, cls, o });
  };
  const blob = (x: number, y: number, w: number, h: number, f: string, cls?: string, o?: number) => {
    r(x + 1, y, w - 2, h, f, cls, o);
    r(x, y + 1, w, h - 2, f, cls, o);
  };
  const group = (cls: string | undefined, fn: () => void) => {
    const g: PixelNode = { t: "g", cls, children: [] };
    cur.push(g);
    const prev = cur;
    cur = g.children;
    fn();
    cur = prev;
  };
  return { root, r, poly, blob, group };
}

/** Tekrarlanabilir sözde rastgele sayı: sahne her çizimde aynı kalır. */
export function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

const GLYPHS: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "001", "001", "001"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
};

/** Küçük piksel rakamlar (ör. arşiv kutularındaki yıllar). */
export function pixelDigits(text: string, x: number, y: number, f: string, out: PixelNode[]) {
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) g.forEach((row, gy) => [...row].forEach((bit, gx) => bit === "1" && out.push({ t: "r", x: cx + gx, y: y + gy, w: 1, h: 1, f })));
    cx += 4;
  }
}
