// Tuvale çizilen küçük figürler: piksel yiyen oyuncu ve bug. Hem odadaki geçit hem TV önizlemesi
// hem de Bug Avı oyunu kullanır.

export const BUG_COLORS = ["#ff5fa8", "#25d0ff", "#ffb02e", "#a58bff"] as const;
export const CONFETTI = ["#c6f500", "#c6f500", "#8b6cff", "#ffffff", "#ff5fa8", "#25d0ff"] as const;
export const GOLD = ["#ffb91f", "#ffe08a", "#ffffff", "#ff9a2e"] as const;

/**
 * k: "player" sağa bakan, ağzı açılıp kapanan oyuncu; "bug" altı bacaklı böcek.
 * scared: Bug Avı'nda kahve içilince bugların korkma süresi (saniye); 0 ise normal renk.
 */
export function drawSprite(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  k: "player" | "bug",
  dx: number,
  dy: number,
  time: number,
  color = "#ff5fa8",
  scared = 0,
): void {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  if (k === "player") {
    const m = 0.08 + 0.62 * Math.abs(Math.sin(time * 11));
    g.rotate(Math.atan2(dy, dx));
    if (dx < 0) g.scale(1, -1);
    g.fillStyle = "#c6f500";
    g.beginPath();
    g.moveTo(-0.05, 0);
    g.lineTo(0.5, -0.5 * m);
    g.lineTo(0.5, -0.5);
    g.lineTo(-0.36, -0.5);
    g.quadraticCurveTo(-0.5, -0.5, -0.5, -0.36);
    g.lineTo(-0.5, 0.36);
    g.quadraticCurveTo(-0.5, 0.5, -0.36, 0.5);
    g.lineTo(0.5, 0.5);
    g.lineTo(0.5, 0.5 * m);
    g.closePath();
    g.fill();
    g.fillStyle = "#10131a";
    g.fillRect(0, -0.38, 0.17, 0.2);
  } else {
    const c = scared ? (Math.sin(time * 9) > 0 && scared < 1.6 ? "#ffffff" : "#4f6bff") : color;
    g.strokeStyle = c;
    g.lineWidth = 0.09;
    for (const q of [-1, 1]) {
      for (let i = -1; i < 2; i++) {
        const w = Math.sin(time * 13 + i * 2 + q) * 0.07;
        g.beginPath();
        g.moveTo(q * 0.25, i * 0.2 + 0.08);
        g.lineTo(q * 0.52, i * 0.26 + 0.08 + w);
        g.stroke();
      }
    }
    g.beginPath();
    g.moveTo(-0.14, -0.34);
    g.lineTo(-0.25, -0.54);
    g.moveTo(0.14, -0.34);
    g.lineTo(0.25, -0.54);
    g.stroke();
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(0, 0.04, 0.36, 0.42, 0, 0, 7);
    g.fill();
    g.fillStyle = "#10131a";
    g.fillRect(-0.025, 0.02, 0.05, 0.42);
    for (const q of [-1, 1]) {
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(q * 0.15, -0.15, 0.125, 0, 7);
      g.fill();
      g.fillStyle = "#10131a";
      g.beginPath();
      g.arc(q * 0.15 + dx * 0.05, -0.15 + dy * 0.05, 0.062, 0, 7);
      g.fill();
    }
  }
  g.restore();
}
