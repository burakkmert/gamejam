// Bug Avı: TV'de oynanan küçük labirent oyunu. Pikselleri topla, buglardan kaç; kahveyi içince
// bugları yakalayabilirsin. Yalnızca TV'de açılınca yüklenir (import()). Jam oyunlarının yerine geçmez.
// Tuval 960x540'tır; labirent üstte 82 piksellik bilgi şeridinin altına çizilir.

import { BUG_COLORS, drawSprite } from "./sprites";

export const BEST_KEY = "gj-bugavi";

const MW = 31;
const MH = 15;
const T = 30;
const OX = 15;
const OY = 82;
const DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

type Grid = number[][];
interface Mover {
  x: number;
  y: number;
  dx: number;
  dy: number;
  p: number;
}
interface Bug extends Mover {
  color: string;
  out: number;
}

export interface BugHuntHooks {
  tone(freq: number, dur?: number, type?: OscillatorType, vol?: number, at?: number, to?: number): void;
  say(text: string, ms?: number): void;
  pose(name: "steer" | "wow" | "joy", ms?: number): void;
  party(): void;
  /** Can bitince: puan ve en iyi puan. */
  onOver(score: number, best: number): void;
}

export interface BugHunt {
  step(dt: number, time: number): void;
  draw(c: CanvasRenderingContext2D, time: number, font: string): void;
  /** Yön isteği: ok tuşları, oyun kolu. */
  steer(dx: number, dy: number): void;
  /** Ekrana dokunulan nokta (tuval pikseli): oyuncu o yöne döner. */
  steerToward(px: number, py: number): void;
  restart(): void;
  readonly over: boolean;
}

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** Simetrik, çıkmaz sokağı olmayan labirent (1 duvar, 0 yol). */
function maze(): Grid {
  const m: Grid = Array.from({ length: MH }, () => Array(MW).fill(1));
  const ok = (c: number, r: number) => c >= 0 && c < 8 && r >= 0 && r < 7;
  const cut = (c: number, r: number, d: readonly [number, number]) => {
    for (const mirrored of [false, true]) {
      const x = mirrored ? MW - 1 - (1 + 2 * c) : 1 + 2 * c;
      const y = 1 + 2 * r;
      const s = mirrored ? -1 : 1;
      m[y][x] = 0;
      m[y + d[1]][x + d[0] * s] = 0;
      m[y + 2 * d[1]][x + 2 * d[0] * s] = 0;
    }
  };
  const seen = new Set(["7,3"]);
  const stack: [number, number][] = [[7, 3]];
  while (stack.length) {
    const [c, r] = stack[stack.length - 1];
    const next = DIRS.filter((d) => ok(c + d[0], r + d[1]) && !seen.has(`${c + d[0]},${r + d[1]}`));
    if (!next.length) {
      stack.pop();
      continue;
    }
    const d = pick(next);
    cut(c, r, d);
    seen.add(`${c + d[0]},${r + d[1]}`);
    stack.push([c + d[0], r + d[1]]);
  }
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 8; c++) {
      const x = 1 + 2 * c;
      const y = 1 + 2 * r;
      const shut = () => DIRS.filter((d) => ok(c + d[0], r + d[1]) && m[y + d[1]][x + d[0]]);
      const open = () => DIRS.filter((d) => m[y + d[1]][x + d[0]] === 0).length;
      while (open() < 2 && shut().length) cut(c, r, pick(shut()));
      if (Math.random() < 0.16 && shut().length) cut(c, r, pick(shut()));
    }
  }
  return m;
}

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function createBugHunt(hooks: BugHuntHooks): BugHunt {
  let m: Grid = [];
  let level = 1;
  let score = 0;
  let lives = 3;
  let over = false;
  let best = readBest();
  let dots = new Set<string>();
  let pow = new Set<string>();
  let fright = 0;
  let wait = 1.4;
  let me: Mover = { x: 15, y: 13, dx: 0, dy: 0, p: 0 };
  let want: [number, number] | null = null;
  let bugs: Bug[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];

  const free = (x: number, y: number) => m[y]?.[x] === 0;
  const at = (e: Mover): [number, number] => [e.x + e.dx * e.p, e.y + e.dy * e.p];

  function spawn() {
    me = { x: 15, y: 13, dx: 0, dy: 0, p: 0 };
    want = null;
    dots.delete("15,13");
    bugs = BUG_COLORS.slice(0, Math.min(4, 2 + level)).map((color, i) => ({ x: 15, y: 5, dx: 0, dy: 0, p: 0, color, out: i * 1.6 }));
    fright = 0;
    wait = 1.4;
  }

  function startLevel(n: number) {
    level = n;
    m = maze();
    dots = new Set();
    pow = new Set(["1,1", "29,1", "1,13", "29,13"]);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (!m[y][x] && !pow.has(`${x},${y}`)) dots.add(`${x},${y}`);
    spawn();
  }

  function go(e: Mover, sp: number, choose: (e: Mover) => void) {
    if (!e.dx && !e.dy) {
      choose(e);
      if (!e.dx && !e.dy) return;
    }
    e.p += sp;
    if (e.p >= 1) {
      e.x += e.dx;
      e.y += e.dy;
      e.p -= 1;
      choose(e);
      if (!e.dx && !e.dy) e.p = 0;
    }
  }

  function restart() {
    timers.forEach(clearTimeout);
    score = 0;
    lives = 3;
    over = false;
    startLevel(1);
    hooks.pose("steer", 0);
  }

  function step(dt: number) {
    if (over) return;
    if (wait > 0) {
      wait -= dt;
      return;
    }
    if (want && (me.dx || me.dy) && want[0] === -me.dx && want[1] === -me.dy) {
      me.x += me.dx;
      me.y += me.dy;
      me.dx = want[0];
      me.dy = want[1];
      me.p = 1 - me.p;
    }
    go(me, 7.2 * dt, (e) => {
      const k = `${e.x},${e.y}`;
      if (dots.delete(k)) {
        score += 10;
        hooks.tone(dots.size % 2 ? 330 : 392, 0.05, "square", 0.03);
      }
      if (pow.delete(k)) {
        score += 50;
        fright = 6.5;
        [523, 659, 880].forEach((f, i) => hooks.tone(f, 0.1, "square", 0.05, i * 0.07));
        hooks.say("Kahve molası!", 1300);
      }
      if (want && free(e.x + want[0], e.y + want[1])) [e.dx, e.dy] = want;
      else if (!free(e.x + e.dx, e.y + e.dy)) e.dx = e.dy = 0;
    });
    fright = Math.max(0, fright - dt);
    const [mx, my] = at(me);
    for (const b of bugs) {
      if ((b.out -= dt) > 0) continue;
      go(b, (fright ? 3.4 : 4.9 + level * 0.35) * dt, (e) => {
        let options = DIRS.filter((d) => free(e.x + d[0], e.y + d[1]) && !(d[0] === -e.dx && d[1] === -e.dy && (e.dx || e.dy)));
        if (!options.length) options = [[-e.dx, -e.dy]];
        const dist = (d: readonly [number, number]) => (e.x + d[0] - me.x) ** 2 + (e.y + d[1] - me.y) ** 2;
        options = [...options].sort((a, c) => (fright ? dist(c) - dist(a) : dist(a) - dist(c)));
        [e.dx, e.dy] = Math.random() < 0.72 ? options[0] : pick(options);
      });
      const [x, y] = at(b);
      if (Math.hypot(x - mx, y - my) < 0.7) {
        if (fright) {
          score += 200;
          Object.assign(b, { x: 15, y: 5, dx: 0, dy: 0, p: 0, out: 2.5 });
          hooks.tone(300, 0.25, "square", 0.06, 0, 1300);
          hooks.say(pick(["Bug çözüldü!", "Düzeltildi!", "Commit!"]), 1200);
        } else {
          lives--;
          hooks.tone(400, 0.7, "sawtooth", 0.07, 0, 60);
          if (lives < 1) {
            over = true;
            best = Math.max(best, score);
            try {
              localStorage.setItem(BEST_KEY, String(best));
            } catch {
              // Depolama kapalıysa en iyi puan yalnızca bu sayfada kalır.
            }
            hooks.pose("wow", 0);
            hooks.onOver(score, best);
          } else {
            hooks.pose("wow", 900);
            timers.push(setTimeout(() => !over && hooks.pose("steer", 0), 950));
            spawn();
          }
          return;
        }
      }
    }
    if (!dots.size) {
      hooks.party();
      hooks.say(`Bölüm ${level + 1}!`);
      startLevel(level + 1);
    }
  }

  function draw(c: CanvasRenderingContext2D, time: number, font: string) {
    c.fillStyle = "#0b0b1e";
    c.fillRect(0, 0, 960, 540);
    c.lineCap = "round";
    const wall = (x: number, y: number) => m[y]?.[x] === 1;
    for (const [w, col] of [
      [15, "#4b36c4"],
      [9, "#0b0b1e"],
    ] as const) {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.beginPath();
      for (let y = 0; y < MH; y++) {
        for (let x = 0; x < MW; x++) {
          if (!wall(x, y)) continue;
          const X = OX + x * T + 15;
          const Y = OY + y * T + 15;
          c.moveTo(X, Y);
          c.lineTo(X + 0.01, Y);
          if (wall(x + 1, y)) {
            c.moveTo(X, Y);
            c.lineTo(X + T, Y);
          }
          if (wall(x, y + 1)) {
            c.moveTo(X, Y);
            c.lineTo(X, Y + T);
          }
        }
      }
      c.stroke();
    }
    c.lineCap = "butt";
    const pos = (k: string) => {
      const [x, y] = k.split(",").map(Number);
      return [OX + x * T + 15, OY + y * T + 15];
    };
    c.fillStyle = "#ffffff";
    for (const k of dots) {
      const [x, y] = pos(k);
      c.fillRect(x - 2.5, y - 2.5, 5, 5);
    }
    for (const k of pow) {
      const [x, y] = pos(k);
      const bob = Math.sin(time * 5) * 1.5;
      c.fillStyle = "#ffffff";
      c.fillRect(x - 8, y - 6 + bob, 13, 14);
      c.strokeStyle = "#ffffff";
      c.lineWidth = 2.5;
      c.strokeRect(x + 5, y - 3 + bob, 5, 7);
      c.fillStyle = "#8a5a2e";
      c.fillRect(x - 6, y - 5 + bob, 9, 4);
    }
    const [px, py] = at(me);
    drawSprite(c, OX + px * T + 15, OY + py * T + 15, 26, "player", me.dx || (me.dy ? 0 : 1), me.dy, time);
    for (const b of bugs) {
      const [x, y] = at(b);
      drawSprite(c, OX + x * T + 15, OY + y * T + 15, 27, "bug", b.dx, b.dy, time, b.color, fright);
    }
    // Bilgi şeridi: puan, bölüm, can.
    c.fillStyle = "#ffffff";
    c.font = `850 34px ${font}`;
    c.textBaseline = "middle";
    c.fillText(`${score} puan`, 22, 42);
    c.fillText(`Bölüm ${level}`, 330, 42);
    c.fillStyle = "#ffffff";
    c.fillText("♥".repeat(lives), 560, 42);
    c.fillStyle = "#ffffff55";
    c.fillText("♥".repeat(3 - lives), 560 + lives * 30, 42);
    c.fillStyle = "#ffffffaa";
    c.font = `650 22px ${font}`;
    c.fillText(`En iyi: ${best}`, 760, 42);
  }

  startLevel(1);

  return {
    step: (dt) => step(dt),
    draw,
    steer(dx, dy) {
      want = [dx, dy];
    },
    steerToward(cx, cy) {
      if (over) return;
      const [x, y] = at(me);
      const dx = cx - (OX + x * T + 15);
      const dy = cy - (OY + y * T + 15);
      want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy) || 1];
    },
    restart,
    get over() {
      return over;
    },
  };
}
