// Stüdyonun dışı: ana sayfanın arkasındaki kampüs manzarası (480×270, ekranı kaplar, ufuk altta).
// Gece: yıldızlar, ay, ışıkları yanan binalar, ara sıra kayan yıldız. Gündüz: güneş, bulutlar, kuşlar.
// Hareketler çok yavaş ve kenarlarda kalır; ortadaki stüdyo ve yazılar her zaman öndedir.

import { createScene, seeded } from "@/components/pixel/kit";

export const CAMPUS_W = 480;
export const CAMPUS_H = 270;

const { root, r, blob, group } = createScene();
const W = CAMPUS_W;
const H = CAMPUS_H;

/** Piksel daire: satır satır dikdörtgenlerle (ay, güneş). */
function disc(cx: number, cy: number, rad: number, f: string, cls?: string, o?: number) {
  for (let dy = -rad; dy <= rad; dy++) {
    const half = Math.round(Math.sqrt(rad * rad - dy * dy));
    if (half > 0) r(cx - half, cy + dy, half * 2, 1, f, cls, o);
  }
}
/** Ortada (stüdyonun ve yazıların arkası) alçak, kenarlarda yüksek siluet. */
const edge = (x: number) => Math.min(1, Math.abs(x - W / 2) / (W * 0.3));

/* ---------- Gökyüzü: piksel bantlarla gradyan ---------- */
const bands = ["sky0", "sky1", "sky2", "sky3", "sky4"];
const bandH = [70, 50, 40, 36, 74];
let y0 = 0;
bands.forEach((b, i) => {
  r(0, y0, W, bandH[i]!, b);
  // Bant geçişinde dişli piksel sınır: yumuşak ama piksel hissi.
  if (i > 0) for (let x = 0; x < W; x += 4) r(x + ((x / 4) % 2 ? 2 : 0), y0 - 1, 2, 1, b);
  y0 += bandH[i]!;
});

/* ---------- Gece: yıldızlar ve ay ---------- */
const rnd = seeded(41);
group("sn", () => {
  for (let i = 0; i < 140; i++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * 170);
    const big = rnd() > 0.88;
    const cls = rnd() > 0.55 ? `fx-twinkle fx-t${1 + Math.floor(rnd() * 6)}` : undefined;
    if (big) {
      r(x, y - 1, 1, 3, "star", cls);
      r(x - 1, y, 3, 1, "star", cls);
    } else r(x, y, 1, 1, rnd() > 0.5 ? "star" : "starDim", cls);
  }
  // Ay: hilal, etrafında hafif hale.
  disc(410, 40, 13, "moonGlow", undefined, 0.12);
  disc(410, 40, 9, "moonGlow", undefined, 0.18);
  disc(410, 40, 6, "moon");
  disc(413, 38, 5, "sky0");
  // Kayan yıldız: uzun aralıklarla bir kez.
  group("fx-shoot", () => {
    for (let i = 0; i < 10; i++) r(120 - i * 3, 24 + i, 3, 1, "star", undefined, 1 - i * 0.09);
  });
});

/* ---------- Gündüz: güneş ve kuşlar ---------- */
group("sd", () => {
  disc(410, 40, 14, "sunGlow", undefined, 0.35);
  disc(410, 40, 8, "sun");
  group("fx-birds", () => {
    for (const [bx, by] of [
      [60, 60],
      [72, 54],
      [84, 63],
    ] as const) {
      r(bx, by, 2, 1, "bird");
      r(bx + 2, by + 1, 1, 1, "bird");
      r(bx + 3, by, 2, 1, "bird");
    }
  });
});

/* ---------- Bulutlar: iki kat, farklı hızda süzülür ---------- */
function cloud(x: number, y: number, s: number, cls: string) {
  group(cls, () => {
    blob(x, y + 3 * s, 26 * s, 6 * s, "cloud");
    blob(x + 5 * s, y, 12 * s, 7 * s, "cloud");
    blob(x + 13 * s, y + 1 * s, 9 * s, 6 * s, "cloud");
    r(x + 2 * s, y + 8 * s, 22 * s, 1, "cloudShade");
  });
}
cloud(20, 40, 2, "fx-cloud fx-c1");
cloud(250, 70, 1, "fx-cloud fx-c2");
cloud(330, 110, 2, "fx-cloud fx-c3");
cloud(110, 128, 1, "fx-cloud fx-c4");

/* ---------- Ufuk: uzak kampüs silueti ---------- */
const far = seeded(7);
for (let x = -4; x < W; ) {
  const w = 14 + Math.floor(far() * 22);
  const h = Math.round((10 + Math.floor(far() * 20)) * (0.45 + 0.55 * edge(x)));
  r(x, H - 30 - h, w, h + 30, "far");
  x += w + Math.floor(far() * 3);
}

/* ---------- Yakın binalar: pencereleri gece yanar, bazıları yavaşça söner/yanar ---------- */
const near = seeded(19);
// Sol ve sağ uçlar daha yüksek (ortada stüdyo var); fakülte binaları gibi düz çatılı bloklar.
const blocks: [number, number, number][] = [
  [0, 46, 92],
  [44, 34, 64],
  [76, 40, 74],
  [114, 30, 40],
  [140, 44, 26],
  [186, 36, 18],
  [224, 50, 14],
  [276, 36, 18],
  [314, 44, 26],
  [356, 32, 48],
  [390, 48, 70],
  [440, 40, 96],
];
for (const [bx, bw, bh] of blocks) {
  const top = H - 20 - bh;
  r(bx, top, bw, bh + 20, "bldg");
  r(bx, top, bw, 2, "bldgTop");
  r(bx + bw - 3, top + 2, 3, bh, "bldgShade");
  for (let wy = top + 6; wy < H - 26; wy += 7) {
    for (let wx = bx + 4; wx < bx + bw - 6; wx += 6) {
      const lit = near() > 0.62;
      const flick = near() > 0.9 ? ` fx-win fx-w${1 + Math.floor(near() * 4)}` : "";
      r(wx, wy, 3, 4, "window");
      if (lit) r(wx, wy, 3, 4, "windowLit", `sn${flick}`, 0.7);
    }
  }
}
// Saat kulesi (kampüsün simgesi): sağ tarafta, kırmızı uyarı lambası yanıp söner.
r(420, H - 140, 14, 120, "bldg");
r(418, H - 146, 18, 6, "bldgTop");
r(424, H - 162, 6, 16, "bldg");
blob(422, H - 136, 10, 10, "clock");
r(426, H - 134, 1, 4, "bldg");
r(426, H - 131, 3, 1, "bldg");
r(426, H - 165, 2, 2, "#ff5a5a", "fx-beacon");

/* ---------- Ağaçlar ve zemin ---------- */
const tr = seeded(3);
for (let x = -6; x < W; x += 10 + Math.floor(tr() * 14)) {
  const s = 8 + Math.floor(tr() * 8);
  blob(x, H - 20 - s, s + 4, s + 2, tr() > 0.5 ? "tree" : "treeDark", "fx-sway");
  r(x + Math.floor(s / 2), H - 20, 2, 4, "trunk");
}
r(0, H - 18, W, 18, "ground");
r(0, H - 18, W, 2, "groundTop");
// Kampüs yolu ve yanan sokak lambaları.
r(0, H - 10, W, 3, "path");
for (let x = 16; x < W; x += 48) {
  r(x, H - 30, 1, 12, "lampPost");
  r(x - 1, H - 31, 3, 2, "lamp");
  r(x - 5, H - 29, 11, 10, "lampGlow", "sn fx-glow", 0.18);
}

export const CAMPUS_SCENE = root;
