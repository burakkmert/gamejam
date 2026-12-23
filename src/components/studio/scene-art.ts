// Ana sayfadaki canlı piksel stüdyonun çizimi: asma katlı, büyük camlı bir oyun geliştirme ofisi.
//
// Sahne 416×144 "piksellik" bir ızgaradır ve bir ağaç olarak üretilir:
// - back: duvarlar, tavan, asma kat, zemin (hareketsiz),
// - outside: camdan görünen kampüs; üç katman fare hareketiyle farklı hızda kayar (parallax),
// - zones: tıklanabilir bölümler; her biri bir bağlantıdır ve üzerine gelince canlanır,
// - actors: dolaşan insanlar (tıklanmaz).
//
// Şekil sınıfları (studio.css):
//   sd / sn       yalnızca gündüz / gece görünür (tema değişince yavaşça belirir)
//   fx-*          sürekli animasyon (hareket azaltma tercihinde durur)
//   rx-*          yalnızca bölümün üzerine gelince ya da odaklanınca oynayan tepki
// Renk: "#rrggbb" sabit; "brick" gibi ad → --sc-brick değişkeni (gündüz/gece paleti).

export const SCENE_W = 416;
export const SCENE_H = 144;

export type SceneNode =
  | { t: "r"; x: number; y: number; w: number; h: number; f: string; o?: number; cls?: string }
  | { t: "p"; points: string; f: string; o?: number; cls?: string }
  | { t: "g"; cls?: string; children: SceneNode[] };

export interface ZoneDef {
  /** Tıklanabilir alan. */
  area: { x: number; y: number; w: number; h: number };
  /** Etiketin sol üst köşesi. */
  label: { x: number; y: number };
  nodes: SceneNode[];
}

const root: SceneNode[] = [];
let cur: SceneNode[] = root;

function r(x: number, y: number, w: number, h: number, f: string, cls?: string, o?: number) {
  cur.push({ t: "r", x, y, w, h, f, cls, o });
}
function poly(points: string, f: string, cls?: string, o?: number) {
  cur.push({ t: "p", points, f, cls, o });
}
function group(cls: string | undefined, fn: () => void) {
  const g: SceneNode = { t: "g", cls, children: [] };
  cur.push(g);
  const prev = cur;
  cur = g.children;
  fn();
  cur = prev;
}
/** Köşeleri kırpılmış dikdörtgen. */
function blob(x: number, y: number, w: number, h: number, f: string, cls?: string, o?: number) {
  r(x + 1, y, w - 2, h, f, cls, o);
  r(x, y + 1, w, h - 2, f, cls, o);
}
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

/* ---------------- Küçük piksel yazı tipi ---------------- */

const GLYPHS: Record<string, { rows: string[]; dy?: number }> = {
  A: { rows: ["010", "101", "111", "101", "101"] },
  B: { rows: ["110", "101", "110", "101", "110"] },
  C: { rows: ["111", "100", "100", "100", "111"] },
  E: { rows: ["111", "100", "110", "100", "111"] },
  G: { rows: ["111", "100", "101", "101", "111"] },
  I: { rows: ["111", "010", "010", "010", "111"] },
  J: { rows: ["001", "001", "001", "101", "111"] },
  M: { rows: ["10001", "11011", "10101", "10001", "10001"] },
  N: { rows: ["1001", "1101", "1011", "1001", "1001"] },
  O: { rows: ["111", "101", "101", "101", "111"] },
  R: { rows: ["110", "101", "110", "101", "101"] },
  S: { rows: ["111", "100", "111", "001", "111"] },
  T: { rows: ["111", "010", "010", "010", "010"] },
  U: { rows: ["101", "101", "101", "101", "111"] },
  Ü: { rows: ["101", "000", "101", "101", "101", "101", "111"], dy: -2 },
  "0": { rows: ["111", "101", "101", "101", "111"] },
  "1": { rows: ["010", "110", "010", "010", "111"] },
  "2": { rows: ["111", "001", "111", "100", "111"] },
  "3": { rows: ["111", "001", "111", "001", "111"] },
  "4": { rows: ["101", "101", "111", "001", "001"] },
  "5": { rows: ["111", "100", "111", "001", "111"] },
  "6": { rows: ["111", "100", "111", "101", "111"] },
  "7": { rows: ["111", "001", "001", "001", "001"] },
  "8": { rows: ["111", "101", "111", "101", "111"] },
  "9": { rows: ["111", "101", "111", "001", "111"] },
  ":": { rows: ["0", "1", "0", "1", "0"] },
  "-": { rows: ["000", "000", "111", "000", "000"] },
  " ": { rows: ["00", "00", "00", "00", "00"] },
};

export function textWidth(text: string, scale = 1) {
  return [...text].reduce((w, ch) => w + ((GLYPHS[ch] ?? GLYPHS[" "]).rows[0].length + 1) * scale, -scale);
}

/** Piksel yazıyı şekil listesi olarak üretir (geri sayım gibi sunucuda değişen metinler için de kullanılır). */
export function pixelTextNodes(text: string, x: number, y: number, f: string, scale = 1, cls?: string): SceneNode[] {
  const out: SceneNode[] = [];
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch] ?? GLYPHS[" "];
    g.rows.forEach((row, gy) =>
      [...row].forEach((bit, gx) => {
        if (bit === "1") out.push({ t: "r", x: cx + gx * scale, y: y + (gy + (g.dy ?? 0)) * scale, w: scale, h: scale, f, cls });
      }),
    );
    cx += (g.rows[0].length + 1) * scale;
  }
  return out;
}
function pixelText(text: string, x: number, y: number, f: string, scale = 1, cls?: string) {
  cur.push(...pixelTextNodes(text, x, y, f, scale, cls));
}

/* ---------------- Karakterler ---------------- */

interface Look {
  shirt: string;
  hair: string;
  skin: string;
  pants?: string;
}
const LOOKS: Look[] = [
  { shirt: "#4b7bd9", hair: "#2b1d16", skin: "#e5b38e" },
  { shirt: "#e8668e", hair: "#6b3a2a", skin: "#c98f6b" },
  { shirt: "#6fcf97", hair: "#1d1d2b", skin: "#f1c7a3" },
  { shirt: "#f2b84b", hair: "#b9572e", skin: "#8d5a3f" },
  { shirt: "#b18cf0", hair: "#e8b04b", skin: "#f0bf98" },
  { shirt: "#f08a5d", hair: "#2b1d16", skin: "#c98f6b" },
  { shirt: "#5ec3e8", hair: "#3b2a20", skin: "#e5b38e" },
];

/** Ayakta duran kişi, 22 px boy, ayakları base'de. walk: bacaklar adım animasyonu alır. */
function person(x: number, base: number, look: Look, opts: { walk?: boolean; armUp?: string } = {}) {
  const y = base - 22;
  const pants = look.pants ?? "#2c2f4d";
  r(x + 1, y + 1, 5, 5, look.skin);
  r(x, y, 7, 2, look.hair);
  r(x, y + 2, 1, 2, look.hair);
  r(x + 2, y + 3, 1, 1, "#1b1630");
  r(x + 4, y + 3, 1, 1, "#1b1630");
  r(x, y + 6, 7, 8, look.shirt);
  r(x - 1, y + 7, 1, 6, look.shirt, opts.armUp ? opts.armUp : undefined);
  r(x + 7, y + 7, 1, 6, look.shirt);
  r(x - 1, y + 13, 1, 1, look.skin);
  r(x + 7, y + 13, 1, 1, look.skin);
  r(x + 1, y + 14, 2, 7, pants, opts.walk ? "fx-legA" : undefined);
  r(x + 4, y + 14, 2, 7, pants, opts.walk ? "fx-legB" : undefined);
  r(x + 1, y + 21, 2, 1, "#1b1630", opts.walk ? "fx-legA" : undefined);
  r(x + 4, y + 21, 2, 1, "#1b1630", opts.walk ? "fx-legB" : undefined);
}

/** Masada, monitörün arkasından görünen kişi. */
function seatedFront(x: number, y: number, look: Look, typing: number) {
  r(x + 2, y, 5, 5, look.skin);
  r(x + 1, y - 1, 7, 2, look.hair);
  r(x + 3, y + 2, 1, 1, "#1b1630");
  r(x + 5, y + 2, 1, 1, "#1b1630");
  r(x, y + 5, 9, 4, look.shirt);
  // Klavyedeki eller (yazma animasyonu, her kişide farklı gecikme).
  r(x + 1, y + 9, 2, 1, look.skin, `fx-type fx-d${typing % 4}`);
  r(x + 6, y + 9, 2, 1, look.skin, `fx-type fx-d${(typing + 2) % 4}`);
}

/** Sırtı dönük oturan kişi ve sandalyesi. */
function seatedBack(x: number, y: number, look: Look, typing: number) {
  r(x + 2, y, 5, 5, look.hair);
  r(x + 1, y + 1, 1, 3, look.hair);
  r(x + 7, y + 1, 1, 3, look.hair);
  r(x, y + 5, 9, 7, look.shirt);
  r(x - 1, y + 6, 1, 4, look.shirt, `fx-type fx-d${typing % 4}`);
  r(x + 9, y + 6, 1, 4, look.shirt, `fx-type fx-d${(typing + 1) % 4}`);
  r(x + 1, y + 10, 7, 5, "#2c2f4d");
  r(x + 3, y + 15, 3, 3, "#3a3d5c");
  r(x + 1, y + 18, 7, 1, "#3a3d5c");
}

/** Ön yüzü bize dönük monitör: kod satırları ve yanıp sönen imleç. */
function monitorFront(x: number, y: number, i: number) {
  r(x, y, 13, 9, "#20223a");
  r(x + 1, y + 1, 11, 7, "#0f1830", "rx-screen");
  const colors = ["#6fcf97", "#b18cf0", "#5ec3e8", "#f2b84b"];
  for (let li = 0; li < 3; li++) {
    r(x + 2 + ((i + li) % 2), y + 2 + li * 2, 3 + ((i * 3 + li * 5) % 6), 1, colors[(i + li) % 4], `fx-code fx-d${(i + li) % 4}`);
  }
  r(x + 9, y + 6, 2, 1, "#ffffff", "fx-blink");
  r(x - 1, y - 1, 15, 11, "#5ec3e8", "sn fx-glow", 0.08);
  r(x + 5, y + 9, 3, 2, "#20223a");
  r(x + 3, y + 11, 7, 1, "#3a3d5c");
}

function monitorBack(x: number, y: number) {
  r(x, y, 12, 8, "#2c2f4d");
  r(x + 1, y + 1, 10, 6, "#3a3d5c");
  r(x + 5, y + 8, 2, 3, "#2c2f4d");
  r(x - 1, y - 1, 14, 10, "#5ec3e8", "sn", 0.05);
}

function plant(x: number, base: number, tall: number, sway = true) {
  r(x, base - 6, 7, 6, "pot");
  r(x, base - 6, 7, 1, "potShade");
  group(sway ? "fx-sway" : undefined, () => {
    const leaf = seeded(x * 13 + base);
    for (let i = 0; i < tall; i++) {
      const lx = x + Math.floor(leaf() * 6) - 2;
      r(lx, base - 9 - i * 3, 3 + Math.floor(leaf() * 3), 2, i % 2 ? "leafDark" : "leaf");
    }
    r(x + 3, base - 6 - tall * 3, 1, tall * 3, "leafDark");
  });
}

function trophy(x: number, base: number, c: string, size = 1) {
  const w = 5 + size;
  r(x, base - 8 - size, w, 4 + size, c);
  r(x - 1, base - 7 - size, 1, 2, c);
  r(x + w, base - 7 - size, 1, 2, c);
  r(x + Math.floor(w / 2) - 1, base - 4, 2, 2, c);
  r(x, base - 2, w, 2, "#8a5a2b");
  r(x + 1, base - 8 - size, 1, 2, "#ffffff", undefined, 0.6);
  // Üzerine gelince parlayan yıldızcıklar.
  r(x - 2, base - 11 - size, 1, 1, "#fff6c4", "rx-sparkle");
  r(x + w + 1, base - 6 - size, 1, 1, "#fff6c4", "rx-sparkle rx-d1");
  r(x + 2, base - 13 - size, 1, 1, "#fff6c4", "rx-sparkle rx-d2");
}

/** Tavandaki çubuk lamba ve gece ışığı. */
function ceilingLamp(x: number, y: number, w = 16) {
  r(x, y, w, 2, "steelDark");
  r(x + 1, y + 2, w - 2, 1, "lampLine");
  for (let i = 0; i < 14; i++) {
    const half = Math.floor(w / 2) + Math.floor(i * 1.3);
    r(x + w / 2 - half, y + 3 + i * 2.5, half * 2, 2.5, "#ffe9a8", "sn", Math.round(0.09 * (1 - i / 14) * 1000) / 1000);
  }
}

/* ======================= ARKA PLAN ======================= */

const back: SceneNode[] = root;

// Tuğla duvarlar (sol ve sağ kanat).
for (const [from, to] of [
  [0, 136],
  [280, SCENE_W],
] as const) {
  r(from, 0, to - from, 132, "brick");
  for (let y = 12; y < 131; y += 5) {
    r(from, y, to - from, 1, "mortar");
    const offset = (y / 5) % 2 === 0 ? 0 : 6;
    for (let x = from + offset; x < to; x += 12) r(x, y + 1, 1, 4, "mortar");
  }
}

// Orta: çift yükseklikte büyük cam cephe (manzara outside katmanında, arkasında).
r(136, 6, 144, 126, "steel");

// Tavan kirişleri ve cam çatı şeridi.
r(0, 0, SCENE_W, 7, "beam");
r(0, 7, SCENE_W, 1, "beamShade");
for (let x = 140; x < 278; x += 12) r(x, 1, 10, 5, "skyGlass");
for (let x = 0; x < 136; x += 24) r(x, 0, 2, 8, "beamShade");
for (let x = 282; x < SCENE_W; x += 24) r(x, 0, 2, 8, "beamShade");

// Zemin.
r(0, 131, SCENE_W, 1, "baseboard");
r(0, 132, SCENE_W, 12, "floor");
const plank = seeded(9);
for (let y = 135; y < SCENE_H; y += 3) {
  r(0, y, SCENE_W, 1, "floorLine");
  for (let x = Math.floor(plank() * 20); x < SCENE_W; x += 22 + Math.floor(plank() * 16)) r(x, y - 2, 1, 2, "floorLine");
}

/* ======================= DIŞARISI (parallax) ======================= */

function buildOutside(): { far: SceneNode[]; mid: SceneNode[]; near: SceneNode[] } {
  const save = cur;
  const far: SceneNode[] = [];
  const mid: SceneNode[] = [];
  const near: SceneNode[] = [];

  // Uzak: gökyüzü, güneş/ay, bulutlar, yıldızlar. Katman pencereden biraz geniş çizilir ki kayınca boşluk kalmasın.
  cur = far;
  r(126, 0, 164, 140, "sky");
  r(126, 52, 164, 90, "skyLow");
  blob(246, 18, 10, 10, "#ffd76a", "sd");
  blob(248, 18, 9, 9, "#f4efd2", "sn");
  r(250, 20, 2, 2, "#d9d2b0", "sn");
  group("fx-clouds", () => {
    for (const [cx, cy, cw] of [
      [140, 16, 18],
      [184, 26, 14],
      [222, 12, 20],
      [268, 30, 12],
    ] as const) {
      blob(cx, cy, cw, 4, "cloud", "sd", 0.9);
      blob(cx + 3, cy - 2, cw - 6, 3, "cloud", "sd", 0.9);
    }
  });
  const star = seeded(31);
  for (let i = 0; i < 34; i++) {
    r(138 + Math.floor(star() * 140), 8 + Math.floor(star() * 50), 1, 1, "#ffffff", `sn ${i % 2 ? "fx-twinkle" : "fx-twinkle2"}`);
  }

  // Orta: kampüs binaları (tuğla, pencereler; gece yanan ışıklar).
  cur = mid;
  const lit = seeded(12);
  const blds = [
    [128, 70, 34, 50],
    [166, 78, 22, 42],
    [196, 66, 30, 54],
    [232, 76, 20, 44],
    [256, 68, 36, 52],
  ] as const;
  for (const [bx, by, bw, bh] of blds) {
    r(bx, by, bw, bh, "bldg");
    r(bx, by, bw, 2, "bldgTop");
    for (let wy = by + 5; wy < by + bh - 4; wy += 6) {
      for (let wx = bx + 3; wx < bx + bw - 3; wx += 5) {
        r(wx, wy, 3, 3, "bldgWin", "sd");
        if (lit() > 0.45) r(wx, wy, 3, 3, "#ffd27a", "sn");
      }
    }
  }

  // Yakın: çim, yürüyüş yolu, sokak lambaları ve ağaçlar.
  cur = near;
  r(126, 104, 164, 36, "grass");
  poly("196,140 220,140 212,104 204,104", "path");
  for (const lx of [178, 238]) {
    r(lx, 92, 1, 16, "#3a3d5c");
    r(lx - 1, 91, 3, 2, "#3a3d5c");
    r(lx - 1, 93, 3, 1, "#ffe9a8");
    r(lx - 4, 93, 9, 12, "#ffe9a8", "sn", 0.12);
  }
  const tr = seeded(5);
  for (const tx of [130, 148, 166, 246, 262, 280]) {
    const th = 18 + Math.floor(tr() * 8);
    r(tx + 4, 116 - th / 2, 2, th / 2 + 4, "#6b4a2f");
    blob(tx, 112 - th, 11, th / 1.4, "treeDark");
    blob(tx + 1, 110 - th, 8, th / 2, "tree");
  }

  cur = save;
  return { far, mid, near };
}

export const OUTSIDE = buildOutside();
/** Cam cephenin iç alanı (manzara bu dikdörtgene kırpılır). */
export const WINDOW_CLIP = { x: 138, y: 8, w: 140, h: 123 };

// Cam cephe kayıtları (manzaranın önünde çizilsin diye ayrı bir katman).
const mullions: SceneNode[] = [];
{
  const save = cur;
  cur = mullions;
  for (let x = 138; x < 280; x += 23.3) r(Math.round(x), 8, 2, 123, "steel");
  r(278, 8, 2, 123, "steel");
  for (const y of [8, 36, 84, 108]) r(138, y, 142, 2, "steel");
  r(138, 8, 142, 123, "#ffffff", "sd", 0.06);
  cur = save;
}
export const MULLIONS = mullions;

/* ======================= ASMA KAT YAPISI ======================= */

const structure: SceneNode[] = [];
{
  const save = cur;
  cur = structure;
  // Taşıyıcı sütunlar.
  for (const x of [134, 278]) {
    r(x, 6, 4, 126, "steelDark");
    r(x + 1, 6, 1, 126, "steel");
  }
  // Döşeme ve alt gölgesi.
  r(0, 62, SCENE_W, 5, "slab");
  r(0, 62, SCENE_W, 1, "slabEdge");
  r(0, 67, SCENE_W, 2, "#000000", undefined, 0.18);
  // Cam korkuluk.
  r(0, 50, SCENE_W, 12, "glass", undefined, 0.22);
  r(0, 50, SCENE_W, 1, "steel");
  r(0, 56, SCENE_W, 1, "steel", undefined, 0.5);
  for (let x = 4; x < SCENE_W; x += 18) r(x, 50, 1, 12, "steel");
  cur = save;
}
export const STRUCTURE = structure;

// Tavan lambaları (yan kanatlar, her iki kat).
const lamps: SceneNode[] = [];
{
  const save = cur;
  cur = lamps;
  for (const x of [14, 56, 98, 296, 338, 382]) ceilingLamp(x, 9);
  for (const x of [14, 58, 296, 380]) ceilingLamp(x, 70, 14);
  cur = save;
}
export const LAMPS = lamps;

/* ======================= BÖLÜMLER ======================= */

const zones: Record<string, ZoneDef> = {};

function zone(id: string, area: ZoneDef["area"], label: ZoneDef["label"], fn: () => void) {
  const nodes: SceneNode[] = [];
  const save = cur;
  cur = nodes;
  fn();
  cur = save;
  zones[id] = { area, label, nodes };
}

// ---------- Asma kat sol: etkinlik arşivi ----------
zone("archive", { x: 0, y: 8, w: 134, h: 56 }, { x: 22, y: 14 }, () => {
  // Sunucu dolabı ve yanıp sönen ışıklar.
  r(4, 26, 14, 36, "#20223a");
  r(5, 27, 12, 34, "#2c2f4d");
  for (let i = 0; i < 8; i++) {
    r(6, 29 + i * 4, 10, 2, "#1b1630");
    r(7, 29 + i * 4, 1, 1, ["#6fcf97", "#5ec3e8", "#f2b84b"][i % 3], `fx-blink fx-d${i % 4}`);
    r(9, 30 + i * 4, 1, 1, "#6fcf97", `rx-blink fx-d${(i + 1) % 4}`);
  }
  // Kitaplıklar.
  const colors = ["#7c6cf0", "#e8668e", "#5ec3e8", "#f2b84b", "#6fcf97", "#b18cf0", "#f08a5d", "#4b7bd9"];
  const bk = seeded(3);
  for (const sx of [22, 56]) {
    r(sx, 22, 32, 40, "woodDark");
    r(sx + 2, 24, 28, 36, "shelfBack");
    for (const shelfY of [33, 43, 53]) {
      r(sx + 2, shelfY, 28, 2, "wood");
      let bx = sx + 3;
      let k = 0;
      while (bx < sx + 28) {
        const bw = 2 + Math.floor(bk() * 2);
        const bh = 6 + Math.floor(bk() * 3);
        if (bx + bw > sx + 29) break;
        const pull = sx === 56 && shelfY === 43 && k === 3;
        r(bx, shelfY - bh, bw, bh, colors[Math.floor(bk() * colors.length)], pull ? "rx-pull" : undefined);
        bx += bw + (bk() > 0.85 ? 1 : 0);
        k++;
      }
    }
    // Alt raf: yıllara göre arşiv kutuları.
    for (let bx = sx + 3; bx < sx + 27; bx += 9) {
      r(bx, 54, 8, 6, "#c9935e");
      r(bx + 2, 56, 4, 1, "#f4e6d0");
    }
  }
  // Eski jam afişleri.
  for (const [px, c] of [
    [92, "#e8668e"],
    [106, "#5ec3e8"],
    [120, "#f2b84b"],
  ] as const) {
    r(px, 20, 11, 14, "#fbf8f1");
    r(px + 1, 21, 9, 8, c);
    r(px + 2, 30, 7, 1, "#9aa0b8");
    r(px + 2, 32, 5, 1, "#9aa0b8");
  }
  // Vitrin: eski oyun kutuları ve kartuşlar.
  r(92, 46, 38, 2, "wood");
  r(93, 48, 2, 14, "woodDark");
  r(127, 48, 2, 14, "woodDark");
  r(92, 38, 38, 8, "glass", undefined, 0.45);
  for (const [cx, c] of [
    [95, "#7c6cf0"],
    [103, "#e8566e"],
    [111, "#6fcf97"],
    [119, "#f2b84b"],
  ] as const) {
    r(cx, 40, 6, 6, c);
    r(cx + 1, 41, 4, 2, "#ffffff", undefined, 0.4);
  }
  // Kitap okuyan ziyaretçi.
  person(84, 62, LOOKS[4]);
  r(82, 47, 4, 5, "#fbf8f1");
});

// ---------- Asma kat orta: fotoğraf sergisi (galeri) ----------
zone("gallery", { x: 138, y: 8, w: 140, h: 56 }, { x: 178, y: 14 }, () => {
  // Cam önünde ip ve sallanan polaroidler.
  for (let i = 0; i < 46; i++) {
    const dy = Math.round(Math.sin((i / 45) * Math.PI) * 4);
    r(142 + i * 3, 21 + dy, 3, 1, "cord");
  }
  const photos = ["#ff9ec7", "#8fd3ff", "#ffd84d", "#7ee0a7", "#b9a6ff", "#f08a5d", "#9ee6ff"];
  photos.forEach((c, i) => {
    const px = 148 + i * 18;
    const dy = Math.round(Math.sin(((px - 142) / 138) * Math.PI) * 4);
    group(`fx-swing fx-d${i % 4} rx-swing`, () => {
      r(px + 3, 21 + dy, 2, 2, "#d6455e");
      r(px, 23 + dy, 8, 9, "#fbf8f1");
      r(px + 1, 24 + dy, 6, 5, c);
      r(px + 2, 27 + dy, 3, 2, "#ffffff", undefined, 0.4);
    });
  });
  // Sehpalarda büyük baskılar.
  for (const [ex, c] of [
    [160, "#7c6cf0"],
    [204, "#e8668e"],
  ] as const) {
    r(ex, 38, 18, 13, "#fbf8f1");
    r(ex + 1, 39, 16, 10, c);
    r(ex + 3, 44, 6, 4, "#ffffff", undefined, 0.3);
    r(ex + 9, 41, 4, 4, "#ffd84d", undefined, 0.8);
    r(ex + 8, 51, 2, 11, "woodDark");
    r(ex + 3, 51, 1, 11, "woodDark");
    r(ex + 14, 51, 1, 11, "woodDark");
  }
  // Fotoğrafçı ve makine sehpası.
  person(246, 62, LOOKS[2]);
  r(238, 42, 8, 5, "#2c2f4d");
  r(236, 43, 3, 3, "#3a3d5c");
  r(244, 41, 2, 1, "#2c2f4d");
  r(244, 44, 1, 1, "#ff4f6d", "fx-blink");
  r(241, 47, 1, 15, "#3a3d5c");
  r(238, 54, 1, 8, "#3a3d5c");
  r(244, 54, 1, 8, "#3a3d5c");
  // Flaş: ara sıra kendiliğinden, üzerine gelince sık sık patlar.
  r(138, 8, 140, 54, "#ffffff", "fx-flash rx-flash", 0);
});

// ---------- Asma kat sağ: jüri, ödüller ve sertifikalar ----------
zone("jury", { x: 282, y: 8, w: 134, h: 56 }, { x: 300, y: 14 }, () => {
  // Kupa dolapları.
  for (const cx of [286, 386]) {
    r(cx, 24, 26, 38, "woodDark");
    r(cx + 2, 26, 22, 26, "glassCase");
    r(cx + 3, 27, 1, 24, "#ffffff", undefined, 0.3);
    r(cx + 2, 38, 22, 1, "wood");
    r(cx + 2, 52, 22, 10, "wood");
    r(cx + 12, 52, 1, 10, "woodDark");
  }
  trophy(291, 38, "#f6c453", 2);
  trophy(301, 38, "#d9dde8", 0);
  trophy(291, 51, "#cd8a4c", 0);
  trophy(300, 51, "#f6c453", 1);
  trophy(391, 38, "#d9dde8", 1);
  trophy(401, 38, "#f6c453", 0);
  for (const mx of [392, 400]) {
    r(mx, 41, 1, 5, "#e8566e");
    r(mx + 2, 41, 1, 5, "#4b7bd9");
    blob(mx - 1, 45, 5, 5, mx === 392 ? "#f6c453" : "#d9dde8");
  }
  // Sertifikalar.
  for (const fx of [318, 336, 354, 372]) {
    r(fx, 22, 12, 9, "#c9a24a");
    r(fx + 1, 23, 10, 7, "#fbf8f1");
    r(fx + 2, 25, 7, 1, "#9aa0b8");
    r(fx + 2, 27, 5, 1, "#9aa0b8");
    r(fx + 8, 28, 2, 1, "#e8566e");
  }
  // Jüri masası, üç jüri üyesi ve puan kartları (üzerine gelince kaldırırlar).
  [LOOKS[0], LOOKS[1], LOOKS[6]].forEach((look, i) => {
    const jx = 324 + i * 18;
    r(jx + 2, 38, 5, 5, look.skin);
    r(jx + 1, 37, 7, 2, look.hair);
    r(jx, 43, 9, 6, look.shirt);
    group(`rx-raise rx-d${i}`, () => {
      r(jx + 10, 40, 6, 7, "#fbf8f1");
      r(jx + 10, 40, 6, 1, i === 1 ? "#f6c453" : "#7c6cf0");
      cur.push(...pixelTextNodes(["9", "8", "9"][i], jx + 12, 42, "#1b1630"));
    });
  });
  r(320, 49, 60, 2, "desk");
  r(320, 51, 60, 11, "#7c3a4f");
  r(320, 51, 60, 1, "#f6c453");
  // Flamalar.
  for (let i = 0; i < 14; i++) {
    const c = ["#e8566e", "#f6c453", "#5ec3e8", "#7ee0a7"][i % 4];
    r(316 + i * 5, 10 + (i % 2), 4, 2, c, `fx-swing fx-d${i % 4}`);
  }
});

// ---------- Alt kat sol: oyun vitrini (atari köşesi) ----------
zone("arcade", { x: 0, y: 70, w: 112, h: 62 }, { x: 8, y: 74 }, () => {
  // Neon oyun kolu tabelası.
  group("fx-flicker", () => {
    r(10, 82, 14, 7, "#ff5fd2", undefined, 0.9);
    r(11, 83, 12, 5, "#2a1d48");
    r(13, 84, 1, 3, "#5ee7f5");
    r(12, 85, 3, 1, "#5ee7f5");
    r(19, 84, 1, 1, "#ffd84d");
    r(21, 86, 1, 1, "#ff7fe0");
    r(16, 78, 1, 4, "#ff5fd2");
    r(15, 76, 3, 2, "#ff5fd2");
  });
  r(6, 74, 22, 18, "#ff5fd2", "sn", 0.1);
  // Atari makineleri.
  const cabs = [
    { x: 6, body: "#5b3fd6", side: "#45309f", screen: "#2bd9c5" },
    { x: 23, body: "#d6457a", side: "#a8335f", screen: "#ffcf4d" },
    { x: 40, body: "#2f8fd6", side: "#2470a8", screen: "#9b7bff" },
  ];
  cabs.forEach((c, i) => {
    const top = 96;
    r(c.x - 1, top + 5, 16, 31, c.side);
    r(c.x, top, 14, 36, c.body);
    r(c.x, top, 14, 5, "#1b1630");
    // Tepedeki ışıklı yazı şeridi: üzerine gelince ışıklar sırayla akar.
    for (let k = 0; k < 4; k++) r(c.x + 2 + k * 3, top + 2, 2, 1, c.screen, `rx-chase rx-d${k}`);
    r(c.x + 2, top + 1, 10, 3, c.screen, undefined, 0.35);
    r(c.x + 2, top + 6, 10, 9, "#0b0d1f");
    r(c.x + 3, top + 7, 8, 7, c.screen, "rx-screen", 0.25);
    r(c.x + 3, top + 12, 8, 1, c.screen, undefined, 0.85);
    // Ekrandaki minik oyun: zıplayan karakter, düşman ve üzerine gelince "GO" yazısı.
    r(c.x + 4, top + 10, 2, 2, "#ffffff", `fx-hop fx-d${i}`);
    r(c.x + 8, top + 9, 2, 2, c.screen, `fx-patrol fx-d${i}`);
    cur.push(...pixelTextNodes("GO", c.x + 4, top + 8, "#ffffff", 1, "rx-show"));
    r(c.x - 1, top + 5, 16, 12, c.screen, "sn fx-glow", 0.09);
    r(c.x - 1, top + 16, 16, 3, "#1b1630");
    r(c.x + 3, top + 15, 1, 1, "#e0e0e0");
    r(c.x + 2, top + 14, 3, 1, "#ff4f6d");
    r(c.x + 8, top + 17, 2, 1, "#ffd84d");
    r(c.x + 11, top + 17, 2, 1, "#5ee7f5");
    r(c.x + 5, top + 25, 4, 5, "#1b1630");
    r(c.x + 6, top + 27, 2, 1, "#ff4f6d", "fx-blink");
  });
  // Ayakta oynayan oyuncu (sırtı dönük).
  r(25, 112, 5, 5, "#2b1d16");
  r(24, 117, 7, 8, "#4b7bd9");
  r(23, 118, 1, 4, "#4b7bd9", "fx-type fx-d1");
  r(31, 118, 1, 4, "#4b7bd9", "fx-type fx-d3");
  r(25, 125, 2, 7, "#2c2f4d");
  r(28, 125, 2, 7, "#2c2f4d");
  // Kanepe, sehpa ve oyun oynayan kişi.
  r(60, 118, 44, 12, "sofaDark");
  r(62, 113, 40, 8, "sofa");
  r(58, 118, 6, 12, "sofa");
  r(100, 118, 6, 12, "sofa");
  r(64, 121, 34, 5, "sofa");
  r(81, 121, 1, 5, "sofaDark");
  r(62, 130, 2, 2, "woodDark");
  r(100, 130, 2, 2, "woodDark");
  seatedFront(68, 108, LOOKS[3], 1);
  r(68, 117, 9, 2, "#3a3d5c");
  r(70, 117, 5, 1, "#5ee7f5", "fx-blink");
  // Kanepe kolunda uyuyan kedi; kuyruğu sallanır, üzerine gelince kulaklarını diker.
  r(88, 116, 8, 4, "#8b8fa8");
  r(94, 114, 4, 3, "#8b8fa8");
  r(94, 113, 1, 1, "#8b8fa8", "rx-perk");
  r(97, 113, 1, 1, "#8b8fa8", "rx-perk");
  r(95, 115, 1, 1, "#2c2f4d");
  r(85, 117, 3, 1, "#8b8fa8", "fx-tail");
  // Sehpa ve kupa (buharı yükselir).
  r(70, 126, 22, 2, "wood");
  r(72, 128, 2, 4, "woodDark");
  r(88, 128, 2, 4, "woodDark");
  r(84, 123, 3, 3, "#fbf8f1");
  r(85, 120, 1, 2, "#ffffff", "fx-steam", 0.6);
  // Ayaklı lamba.
  r(108, 96, 1, 36, "#3a3d5c");
  r(105, 94, 7, 3, "lampShade");
  r(104, 97, 9, 16, "#ffe9a8", "sn", 0.1);
});

// ---------- Alt kat orta: başvuru ve katılımcı paneli (geliştirici masaları) ----------
zone("desks", { x: 114, y: 70, w: 120, h: 62 }, { x: 150, y: 74 }, () => {
  plant(116, 131, 5);
  // Arka sıra: monitörleri bize dönük üç geliştirici.
  for (let k = 0; k < 3; k++) {
    seatedFront(136 + k * 26, 90, LOOKS[k], k);
    monitorFront(134 + k * 26, 94, k);
  }
  r(130, 106, 82, 2, "desk");
  r(132, 108, 2, 23, "deskLeg");
  r(208, 108, 2, 23, "deskLeg");
  r(200, 102, 3, 4, "#fbf8f1");
  r(201, 99, 1, 2, "#ffffff", "fx-steam fx-d2", 0.6);
  // Ön sıra: sırtı dönük üç geliştirici; masaları ve monitörleri onların önünde (bize göre arkada).
  r(136, 118, 80, 2, "desk");
  for (let k = 0; k < 3; k++) {
    monitorBack(141 + k * 26, 107);
    seatedBack(142 + k * 26, 112, LOOKS[3 + k], k + 1);
  }
  // Üzerine gelince: "git push" balonu.
  group("rx-show", () => {
    r(176, 78, 22, 9, "#fbf8f1");
    r(184, 87, 3, 2, "#fbf8f1");
    cur.push(...pixelTextNodes("PUSH", 178, 80, "#7c6cf0"));
  });
  r(226, 96, 1, 35, "#3a3d5c");
  r(222, 94, 9, 3, "lampShade");
  r(221, 97, 11, 18, "#ffe9a8", "sn", 0.1);
});

// ---------- Alt kat orta-sağ: etkinlik programı ve görev panosu ----------
zone("program", { x: 236, y: 70, w: 84, h: 62 }, { x: 240, y: 74 }, () => {
  // Bölme duvar.
  r(236, 70, 84, 61, "partition");
  r(236, 70, 1, 61, "steelDark");
  // Pano ekran duvarı: grafikler ve görev kartları.
  r(240, 82, 46, 24, "#1b1630");
  for (let i = 0; i < 4; i++) {
    const sx = 242 + (i % 2) * 22;
    const sy = 84 + Math.floor(i / 2) * 11;
    r(sx, sy, 20, 9, "#0f1830", "rx-screen");
  }
  // Çubuk grafik: üzerine gelince çubuklar büyür.
  [5, 3, 6, 4].forEach((h, i) => r(244 + i * 4, 92 - h, 2, h, ["#6fcf97", "#5ec3e8", "#f2b84b", "#e8566e"][i], "rx-grow"));
  for (let i = 0; i < 3; i++) r(267, 86 + i * 2, 6 + i * 3, 1, "#b18cf0", `fx-code fx-d${i}`);
  r(244, 97, 16, 1, "#6fcf97", "fx-code");
  r(244, 100, 10, 1, "#5ec3e8", "fx-code fx-d1");
  r(266, 97, 4, 6, "#f2b84b");
  r(272, 99, 4, 4, "#e8566e");
  r(238, 80, 50, 28, "#5ec3e8", "sn fx-glow", 0.07);
  // Kanban panosu: üzerine gelince notlar sallanır.
  r(290, 90, 28, 30, "#fbf8f1");
  r(290, 90, 28, 1, "#9aa0b8");
  ["#e8566e", "#f2b84b", "#6fcf97"].forEach((c, i) => {
    r(291 + i * 9, 92, 8, 1, c);
    for (let k = 0; k < 3 - (i === 1 ? 1 : 0); k++) r(292 + i * 9, 95 + k * 6, 6, 5, c, `rx-wiggle rx-d${(i + k) % 3}`, 0.75);
  });
  r(293, 120, 1, 9, "#3a3d5c");
  r(314, 120, 1, 9, "#3a3d5c");
  r(291, 129, 4, 2, "#1b1630");
  r(312, 129, 4, 2, "#1b1630");
  // Takım masası.
  seatedBack(246, 114, LOOKS[0], 2);
  seatedBack(266, 114, LOOKS[5], 3);
  r(242, 112, 44, 2, "desk");
  r(250, 108, 9, 4, "#3a3d5c");
  r(251, 109, 7, 2, "#5ec3e8", undefined, 0.8);
  person(306, 131, LOOKS[1]);
});

// ---------- Alt kat sağ: sahne ve etkinlik sayfası ----------
zone("stage", { x: 322, y: 70, w: 94, h: 62 }, { x: 340, y: 74 }, () => {
  r(322, 70, 94, 61, "stageWall");
  r(322, 70, 1, 61, "steelDark");
  // Işık kirişi ve dönen spot ışıkları.
  r(324, 72, 90, 2, "#3a3d5c");
  for (const [sx, cls] of [
    [334, "fx-spotL"],
    [392, "fx-spotR"],
  ] as const) {
    r(sx - 2, 74, 5, 4, "#2c2f4d");
    group(`${cls} rx-spot`, () => {
      poly(`${sx - 2},78 ${sx + 3},78 ${sx + 16},131 ${sx - 15},131`, "#fff0b8", "spot", 0.16);
    });
  }
  // Neon tabela.
  r(338, 82, 50, 26, "#1a1530");
  group("fx-flicker rx-bright", () => {
    pixelText("BAÜN", 352, 86, "#ff7fe0", 2);
    pixelText("GAME JAM", 342, 98, "#5ee7f5", 1);
    r(341, 105, 44, 1, "#ff7fe0", undefined, 0.7);
  });
  r(334, 78, 58, 34, "#ff5fd2", "sn fx-glow", 0.1);
  // Sahne platformu ve kürsü.
  r(330, 122, 66, 9, "#2c2f4d");
  r(330, 122, 66, 1, "#7c6cf0");
  r(360, 112, 8, 10, "woodDark");
  r(359, 111, 10, 2, "wood");
  r(363, 107, 1, 4, "#3a3d5c");
  r(362, 106, 3, 1, "#3a3d5c");
  // Bar rafı.
  r(400, 86, 14, 1, "wood");
  r(400, 98, 14, 1, "wood");
  for (let i = 0; i < 4; i++) {
    r(401 + i * 3, 82, 2, 4, ["#7ee0a7", "#e8566e", "#f2b84b", "#5ec3e8"][i]);
    r(401 + i * 3, 94, 2, 4, ["#f2b84b", "#7c6cf0", "#7ee0a7", "#e8566e"][i]);
  }
  r(398, 116, 18, 15, "woodDark");
  r(398, 116, 18, 2, "wood");
  // Puflar.
  blob(324, 124, 12, 8, "#f2b84b");
  blob(340, 126, 11, 6, "#e8566e");
  // Üzerine gelince yağan konfeti.
  const cf = seeded(77);
  for (let i = 0; i < 18; i++) {
    r(326 + Math.floor(cf() * 86), 76 + Math.floor(cf() * 20), 1, 2, ["#ff7fe0", "#ffd84d", "#5ee7f5", "#7ee0a7"][i % 4], `rx-confetti rx-d${i % 3}`);
  }
});

export const ZONES = zones as Record<
  "archive" | "gallery" | "jury" | "arcade" | "desks" | "program" | "stage",
  ZoneDef
>;
export type ZoneId = keyof typeof ZONES;

/* ======================= DOLAŞAN İNSANLAR ======================= */

const actors: SceneNode[] = [];
{
  const save = cur;
  cur = actors;
  // Alt katta bölümler arasında yürüyen iki kişi.
  group("walker walk-low", () => person(118, 131, LOOKS[6], { walk: true }));
  group("walker walk-low2", () => person(250, 131, LOOKS[4], { walk: true }));
  // Asma katta yürüyen kişi.
  group("walker walk-high", () => person(150, 62, LOOKS[5], { walk: true }));
  cur = save;
}
export const ACTORS = actors;

export const BACK = back;
