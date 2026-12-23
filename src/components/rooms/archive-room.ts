// Arşiv odasının içi: arşiv sayfalarının arka planı (320×180, ekranı kaplayacak şekilde ölçeklenir).
// Ana sayfadaki stüdyonun asma katındaki arşiv kütüphanesine "girilmiş" hâli.
// Hareketler yavaş ve düşük kontrastlıdır; içerik okunurken göz yormaz.

import { createScene, pixelDigits, seeded } from "@/components/pixel/kit";

export const ROOM_W = 320;
export const ROOM_H = 180;

const { root, r, blob, group } = createScene();

/* ---------- Duvar, lambri, zemin ---------- */
r(0, 0, ROOM_W, 180, "wall");
// Duvar kâğıdı deseni.
for (let y = 6; y < 118; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < ROOM_W; x += 8) r(x, y, 1, 1, "wallDot");
r(0, 0, ROOM_W, 6, "trim");
r(0, 6, ROOM_W, 1, "trimShade");
// Lambri.
r(0, 118, ROOM_W, 40, "panel");
r(0, 118, ROOM_W, 2, "trim");
for (let x = 6; x < ROOM_W; x += 26) {
  r(x, 124, 20, 28, "panelInset");
  r(x, 124, 20, 1, "panelShade");
}
// Zemin.
r(0, 158, ROOM_W, 22, "floor");
for (let y = 162; y < 180; y += 4) r(0, y, ROOM_W, 1, "floorLine");
const pl = seeded(8);
for (let y = 158; y < 180; y += 4) for (let x = Math.floor(pl() * 24); x < ROOM_W; x += 30 + Math.floor(pl() * 20)) r(x, y, 1, 4, "floorLine");

/* ---------- Kemerli pencere ---------- */
const WX = 128;
const WW = 64;
r(WX - 4, 22, WW + 8, 98, "frame");
r(WX, 34, WW, 84, "sky");
r(WX + 4, 28, WW - 8, 6, "sky");
r(WX + 10, 25, WW - 20, 3, "sky");
r(WX, 80, WW, 38, "skyLow");
// Gece: ay ve yıldızlar; gündüz: güneş ışığı ve bulut.
blob(WX + 40, 42, 10, 10, "#f4efd2", "sn");
r(WX + 43, 45, 2, 2, "#d9d2b0", "sn");
const st = seeded(4);
for (let i = 0; i < 16; i++) r(WX + 2 + Math.floor(st() * (WW - 4)), 30 + Math.floor(st() * 46), 1, 1, "#ffffff", `sn ${i % 2 ? "fx-twinkle" : "fx-twinkle2"}`);
blob(WX + 8, 50, 18, 4, "#ffffff", "sd fx-drift", 0.85);
blob(WX + 34, 62, 14, 3, "#ffffff", "sd fx-drift2", 0.75);
// Uzak kampüs silueti ve ağaçlar.
for (const [bx, bw, bh] of [
  [WX, 14, 22],
  [WX + 15, 10, 16],
  [WX + 26, 18, 28],
  [WX + 45, 19, 20],
] as const) {
  r(bx, 118 - bh, bw, bh, "bldg");
  for (let wy = 118 - bh + 4; wy < 114; wy += 5) for (let wx = bx + 2; wx < bx + bw - 2; wx += 4) r(wx, wy, 2, 2, "#ffd27a", "sn", 0.85);
}
for (let x = WX; x < WX + WW; x += 6) blob(x, 108 - (x % 4), 8, 8, "tree");
// Kayıtlar ve pervaz.
r(WX + WW / 2 - 1, 25, 2, 93, "frame");
r(WX, 70, WW, 2, "frame");
r(WX - 6, 118, WW + 12, 4, "wood");
// Perdeler (hafifçe dalgalanır).
group("fx-curtain-l", () => {
  r(WX - 14, 16, 12, 106, "curtain");
  for (let i = 0; i < 4; i++) r(WX - 13 + i * 3, 18, 1, 102, "curtainShade");
});
group("fx-curtain-r", () => {
  r(WX + WW + 2, 16, 12, 106, "curtain");
  for (let i = 0; i < 4; i++) r(WX + WW + 3 + i * 3, 18, 1, 102, "curtainShade");
});
r(WX - 18, 14, WW + 36, 3, "woodDark");
// Pencereden içeri düşen ışık (gece ay ışığı, gündüz güneş).
r(WX - 10, 122, WW + 20, 36, "#c9d8ff", "sn", 0.05);
r(WX - 10, 122, WW + 20, 36, "#fff2c2", "sd", 0.12);

/* ---------- Kitaplıklar ---------- */
const bookColors = ["#7c6cf0", "#e8668e", "#5ec3e8", "#f2b84b", "#6fcf97", "#b18cf0", "#f08a5d", "#4b7bd9", "#c6f135"];
const bk = seeded(21);
function shelfUnit(x: number, w: number, withBoxes: boolean, boxArea = w) {
  r(x, 10, w, 148, "woodDark");
  r(x + 3, 13, w - 6, 142, "shelfBack");
  const rows = [38, 64, 90, 116, 142];
  rows.forEach((sy, ri) => {
    r(x + 3, sy, w - 6, 3, "wood");
    r(x + 3, sy + 3, w - 6, 1, "#000000", undefined, 0.2);
    if (withBoxes && ri >= 3) {
      // Alt raflar: yıllara göre arşiv kutuları.
      const years = ri === 3 ? ["2021", "2022", "2023"] : ["2024", "2025", "2026"];
      years.forEach((yr, k) => {
        const bx = x + 5 + k * Math.floor((boxArea - 10) / 3);
        const bw = Math.floor((boxArea - 10) / 3) - 2;
        r(bx, sy - 18, bw, 18, k % 2 ? "box" : "boxLight");
        r(bx + 2, sy - 14, bw - 4, 7, "#f4e6d0");
        pixelDigits(yr, bx + Math.floor((bw - 15) / 2), sy - 13, "#6b4a2f", root);
      });
      return;
    }
    let bx = x + 4;
    while (bx < x + w - 5) {
      const bw = 2 + Math.floor(bk() * 3);
      const bh = 15 + Math.floor(bk() * 7);
      if (bx + bw > x + w - 4) break;
      const tilt = bk() > 0.93;
      const c = bookColors[Math.floor(bk() * bookColors.length)];
      if (tilt) {
        r(bx + 1, sy - bh + 2, bw, bh - 2, c);
      } else {
        r(bx, sy - bh, bw, bh, c);
        r(bx, sy - bh + 3, bw, 1, "#ffffff", undefined, 0.25);
        r(bx, sy - 4, bw, 1, "#000000", undefined, 0.2);
      }
      bx += bw + (bk() > 0.85 ? 2 : 0);
    }
  });
}
shelfUnit(4, 110, false);
shelfUnit(206, 110, true, 88);

// Rafta usulca parlayan "öne çıkan" kitap.
r(56, 43, 4, 21, "#c6f135", "fx-breathe", 0.9);
r(52, 39, 12, 29, "#c6f135", "fx-breathe-glow", 0.12);

// Kayan merdiven (sağ kitaplık).
r(294, 14, 2, 146, "wood");
r(308, 14, 2, 146, "wood");
for (let y = 24; y < 156; y += 11) r(294, y, 16, 2, "wood");
r(290, 12, 24, 2, "woodDark");

// Duvar saati ve sarkacı (pencere ile sol kitaplık arası).
blob(116, 24, 10, 10, "woodDark");
blob(117, 25, 8, 8, "#f4e6d0");
r(120, 27, 1, 3, "#2c2f4d");
r(120, 29, 3, 1, "#2c2f4d");
r(119, 34, 4, 18, "woodDark");
group("fx-pendulum", () => {
  r(120, 34, 1, 12, "#c9a24a");
  blob(118, 45, 5, 5, "#c9a24a");
});

/* ---------- Tavan lambaları ---------- */
for (const lx of [60, 260]) {
  r(lx, 0, 1, 12, "cord");
  r(lx - 6, 12, 13, 4, "lampShade");
  r(lx - 4, 16, 9, 1, "#ffe9a8");
  for (let i = 0; i < 22; i++) {
    const half = 5 + Math.floor(i * 1.6);
    r(lx - half, 17 + i * 5, half * 2 + 1, 5, "#ffe9a8", "sn fx-lamp", Math.round(0.07 * (1 - i / 22) * 1000) / 1000);
  }
}

/* ---------- Halı, okuma masası, kedi ---------- */
r(96, 164, 128, 12, "rug");
r(100, 166, 120, 8, "rugInner");
for (let x = 104; x < 218; x += 8) r(x, 169, 4, 2, "rug");

r(118, 132, 84, 4, "wood");
r(118, 136, 84, 2, "woodDark");
r(122, 138, 4, 22, "woodDark");
r(194, 138, 4, 22, "woodDark");
// Banker lambası (yeşil abajur, hafif titreşen ışık).
r(178, 126, 2, 6, "#c9a24a");
r(173, 130, 12, 2, "#c9a24a");
blob(170, 120, 16, 6, "#2f8f4e");
r(171, 125, 14, 1, "#ffe9a8");
r(162, 127, 32, 26, "#ffe9a8", "fx-lamp", 0.06);
// Açık kitap ve kitap yığını.
r(136, 128, 22, 4, "#fbf8f1");
r(147, 128, 1, 4, "#c9c3d8");
for (let i = 0; i < 4; i++) r(138 + i * 1, 129 + (i % 2), 7, 1, "#9aa0b8", undefined, 0.6);
r(124, 124, 10, 3, "#e8668e");
r(125, 121, 9, 3, "#4b7bd9");
r(124, 118, 10, 3, "#f2b84b");
// Okuyan kişinin bıraktığı kupa ve buharı.
r(162, 128, 4, 4, "#fbf8f1");
r(163, 124, 1, 3, "#ffffff", "fx-steam", 0.5);

// Halıda uyuyan kedi.
r(140, 160, 14, 6, "#8b8fa8");
r(151, 157, 6, 5, "#8b8fa8");
r(151, 156, 1, 1, "#8b8fa8");
r(155, 156, 1, 1, "#8b8fa8");
r(153, 159, 2, 1, "#2c2f4d");
group("fx-tail", () => {
  r(134, 163, 6, 2, "#8b8fa8");
});
r(141, 160, 12, 1, "#ffffff", "fx-breath", 0.15);

/* ---------- Işıkta süzülen toz ---------- */
const dust = seeded(99);
for (let i = 0; i < 22; i++) {
  r(WX - 8 + Math.floor(dust() * (WW + 16)), 40 + Math.floor(dust() * 110), 1, 1, "#ffffff", `fx-dust fx-d${i % 5}`, 0.55);
}
for (let i = 0; i < 10; i++) {
  r(150 + Math.floor(dust() * 50), 110 + Math.floor(dust() * 20), 1, 1, "#ffe9a8", `fx-dust fx-d${(i + 2) % 5}`, 0.6);
}

export const ARCHIVE_ROOM = root;
