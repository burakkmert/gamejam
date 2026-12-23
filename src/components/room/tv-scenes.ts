// TV'nin arka plan çizimleri (960x540 tuval) ve odadaki parçacıklar (2240x920 tuval, oda pikselinin yarısı).
// Yalnızca süstür; içerik ve bağlantılar HTML katmanındadır.

import type { RoomPhase } from "./types";
import { BUG_COLORS, CONFETTI, drawSprite } from "./sprites";

export type TvScene = "stage" | "desks" | "bug" | "account" | "static" | "boot";

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

function gradient(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, ...stops: string[]) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

export interface TvPainter {
  draw(scene: TvScene, dt: number, time: number, since: number, opts: { phase: RoomPhase; open: boolean; kid: HTMLImageElement | null }): void;
}

export function createTvPainter(c: CanvasRenderingContext2D): TvPainter {
  const crowd = Array.from({ length: 34 }, (_, i) => ({ x: i * 30 - 10, h: rnd(60, 115), p: rnd(0, 6), c: pick(["#1d1542", "#241a52", "#16112f"]) }));
  const flakes = Array.from({ length: 90 }, () => ({ x: rnd(0, 960), y: rnd(0, 540), v: rnd(60, 190), c: pick(CONFETTI), p: rnd(0, 6) }));
  const team = Array.from({ length: 24 }, (_, i) => ({
    c: CONFETTI[Math.floor(i * 5 + i / 6) % 6],
    h: ["#3a2250", "#ffb02e", "#5a2fc8", "#7a3a1e"][(i * 7) % 4],
  }));

  return {
    draw(scene, dt, time, since, { phase, open, kid }) {
      const jam = phase === "COMPETITION";
      const results = phase === "RESULTS";
      if (scene === "stage") {
        c.fillStyle = jam
          ? gradient(c, 0, 0, 0, 540, "#1a0309", "#7a0c1e", "#d3222f")
          : results
            ? gradient(c, 0, 0, 0, 540, "#2a1404", "#8a4a08", "#ffb91f")
            : gradient(c, 0, 0, 0, 540, "#140d33", "#3a1f86", "#5a7a00");
        c.fillRect(0, 0, 960, 540);
        c.save();
        c.globalCompositeOperation = "lighter";
        for (let i = 0; i < 6; i++) {
          const a = Math.sin(time * 1.1 + i * 1.4) * 0.5;
          c.save();
          c.translate(90 + i * 156, -20);
          c.rotate(a);
          c.fillStyle = gradient(c, 0, 0, 0, 520, jam ? "#ff5a5a90" : results ? "#ffe08aa0" : i % 2 ? "#c6f500a0" : "#8b6cffb0", "#0000");
          c.beginPath();
          c.moveTo(-8, 0);
          c.lineTo(8, 0);
          c.lineTo(85, 520);
          c.lineTo(-85, 520);
          c.fill();
          c.restore();
        }
        c.restore();
        if (!jam) {
          for (const f of flakes) {
            f.y += f.v * dt;
            if (f.y > 550) f.y = -10;
            c.fillStyle = f.c;
            c.fillRect(f.x + Math.sin(time * 2 + f.p) * 14, f.y, 9, 4 + 4 * Math.abs(Math.sin(time * 5 + f.p)));
          }
        }
        for (const p of crowd) {
          const j = Math.abs(Math.sin(time * 5 + p.p)) * 20;
          const y = 540 - p.h - j;
          c.fillStyle = p.c;
          c.fillRect(p.x, y, 34, 200);
          c.fillRect(p.x + 5, y - 26, 24, 24);
          c.fillRect(p.x - 6, y - 32, 8, 44);
          c.fillRect(p.x + 32, y - 32, 8, 44);
        }
        return;
      }
      if (scene === "desks") {
        c.fillStyle = jam ? gradient(c, 0, 0, 0, 540, "#1a0309", "#5a0c1e", "#1a0309") : gradient(c, 0, 0, 0, 540, "#0a1636", "#123a86", "#0a1636");
        c.fillRect(0, 0, 960, 540);
        if (open) return;
        team.forEach((p, i) => {
          const x = 548 + (i % 6) * 66;
          const y0 = 318 + Math.floor(i / 6) * 66;
          const t = since - i * 0.07;
          if (t < 0) return;
          const y = y0 - Math.max(0, 1 - t * 2.4) ** 2 * 420 - Math.abs(Math.sin(time * 4 + i)) * 5 * (t > 0.5 ? 1 : 0);
          c.fillStyle = "#0005";
          c.fillRect(x, y0 + 40, 40, 5);
          c.fillStyle = p.c;
          c.fillRect(x, y + 18, 40, 22);
          c.fillStyle = "#f2b48c";
          c.fillRect(x + 6, y - 8, 28, 26);
          c.fillStyle = p.h;
          c.fillRect(x + 4, y - 14, 32, 11);
          c.fillStyle = "#10131a";
          c.fillRect(x + 13, y + 2, 4, 6);
          c.fillRect(x + 25, y + 2, 4, 6);
        });
        return;
      }
      if (scene === "bug") {
        c.fillStyle = "#0b0b1e";
        c.fillRect(0, 0, 960, 540);
        c.strokeStyle = "#4b36c4";
        c.lineWidth = 5;
        for (const y of [322, 442]) {
          c.beginPath();
          c.moveTo(500, y);
          c.lineTo(960, y);
          c.stroke();
        }
        const x = 490 + ((time * 130) % 640);
        c.fillStyle = "#ffffff";
        for (let i = 520; i < 960; i += 44) if (i > x) c.fillRect(i - 5, 377, 10, 10);
        drawSprite(c, x, 382, 74, "player", 1, 0, time);
        drawSprite(c, x - 125, 382, 70, "bug", 1, 0, time, BUG_COLORS[0]);
        drawSprite(c, x - 220, 382, 70, "bug", 1, 0, time, BUG_COLORS[1]);
        return;
      }
      if (scene === "account") {
        const x = 700;
        const g = c.createRadialGradient(x, 330, 20, x, 330, 480);
        g.addColorStop(0, "#7b5cff");
        g.addColorStop(0.6, "#251a5c");
        g.addColorStop(1, "#0d0d18");
        c.fillStyle = g;
        c.fillRect(0, 0, 960, 540);
        c.strokeStyle = "#c6f500";
        c.lineWidth = 3;
        for (let i = 0; i < 5; i++) {
          const z = (time * 0.35 + i / 5) % 1;
          c.globalAlpha = 1 - z;
          c.beginPath();
          c.ellipse(x, 500 - z * 330, 200 - z * 50, 40, 0, 0, 7);
          c.stroke();
        }
        c.globalAlpha = 1;
        if (kid?.complete && kid.naturalWidth) c.drawImage(kid, x - 165, 190 + Math.sin(time * 2) * 5, 315, 350);
        return;
      }
      if (scene === "static") {
        for (let y = 0; y < 540; y += 12) {
          for (let x = 0; x < 960; x += 16) {
            const v = Math.floor(Math.random() * 70);
            c.fillStyle = `rgb(${v},${v},${v + 14})`;
            c.fillRect(x, y, 16, 12);
          }
        }
        return;
      }
      c.fillStyle = gradient(c, 0, 0, 0, 540, "#0b1050", "#16209a", "#3a1f86");
      c.fillRect(0, 0, 960, 540);
      for (const f of flakes) {
        c.fillStyle = "#ffffff";
        c.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(time + f.p));
        c.fillRect(f.x, f.y, 4, 4);
      }
      c.globalAlpha = 1;
    },
  };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  vr: number;
  w: number;
  h: number;
  c: string;
  floor: number;
  life: number;
  ph: number;
  wait: number;
  /** Görev haritası izi: tek renkli kare. */
  trail: boolean;
}

export const UP = -Math.PI / 2;

/** Odadaki konfeti ve iz. Koordinatlar oda tuvalinin (yarım çözünürlük) pikselleridir. */
export function createRoomFx(c: CanvasRenderingContext2D, calm: boolean) {
  let parts: Particle[] = [];
  return {
    confetti(x: number, y: number, n: number, dir: number, pow = 1, colors: readonly string[] = CONFETTI) {
      const count = calm ? Math.min(n, 20) : n;
      for (let i = 0; i < count; i++) {
        const a = dir + rnd(-0.65, 0.65);
        const v = rnd(300, 900) * pow;
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(0, 6), vr: rnd(-9, 9), w: rnd(7, 15), h: rnd(5, 10), c: pick(colors), floor: rnd(690, 850), life: rnd(3, 5.5), ph: rnd(0, 6), wait: 0, trail: false });
      }
      if (parts.length > 700) parts.splice(0, parts.length - 700);
    },
    /** Görev haritasına doğru kıvrılan iz. */
    trail() {
      for (let i = 0; i < 34; i++) {
        const t = i / 33;
        parts.push({ x: 850 + t * 1230, y: 760 - Math.sin(t * Math.PI) * 90 - t * 250, vx: 0, vy: 0, r: 0, vr: 0, w: 16, h: 16, c: "#c6f500", floor: 0, life: 1.1 + t * 1.6, ph: 0, wait: t * 1.3, trail: true });
      }
    },
    fade() {
      for (const p of parts) p.life = Math.min(p.life, 0.7);
    },
    get busy() {
      return parts.length > 0;
    },
    draw(dt: number, time: number, parade: boolean, paradeTime: number) {
      c.clearRect(0, 0, 2240, 920);
      if (parade) {
        const q = (paradeTime * 230) % 1900;
        const x = 300 + q;
        const y = 838;
        c.fillStyle = "#ffffff";
        for (let i = 420; i < 2100; i += 52) if (i > x) c.fillRect(i - 5, y - 5, 10, 10);
        drawSprite(c, x, y, 62, "player", 1, 0, time);
        BUG_COLORS.slice(0, 3).forEach((col, i) => {
          if (x - 110 - i * 78 > 240) drawSprite(c, x - 110 - i * 78, y + Math.sin(time * 8 + i) * 4, 58, "bug", 1, 0, time, col);
        });
      }
      parts = parts.filter((p) => {
        if (p.wait > 0) {
          p.wait -= dt;
          return true;
        }
        p.life -= dt;
        return p.life > 0;
      });
      for (const p of parts) {
        if (p.wait > 0) continue;
        if (p.trail) {
          c.globalAlpha = Math.min(1, p.life);
          c.fillStyle = p.c;
          c.fillRect(p.x - 8, p.y - 8, 16, 16);
          c.globalAlpha = 1;
          continue;
        }
        if (p.y < p.floor || p.vy < 0) {
          p.vy += 720 * dt;
          p.vx *= 1 - 1.5 * dt;
          p.vy *= 1 - 1.7 * dt;
          p.x += (p.vx + Math.sin(time * 5 + p.ph) * 28) * dt;
          p.y += p.vy * dt;
          p.r += p.vr * dt;
        }
        c.save();
        c.globalAlpha = Math.min(1, p.life * 1.5);
        c.translate(p.x, p.y);
        c.rotate(p.r);
        c.scale(1, Math.abs(Math.cos(p.r * 1.7)) * 0.8 + 0.2);
        c.fillStyle = p.c;
        c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        c.restore();
      }
    },
  };
}

export type RoomFx = ReturnType<typeof createRoomFx>;
