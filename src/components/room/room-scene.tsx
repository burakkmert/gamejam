"use client";

/* eslint-disable @next/next/no-img-element -- oda görselleri ve pozlar sabit boyutlu sahneye piksel konumla yerleşir; galeri ve kapak görselleri erişim kontrollü adresten gelir. */

// Ana sayfadaki oyun odası. Çocuk konsolda oynuyor; TV menüsü, atari makineleri, kupa dolabı,
// fotoğraf ipi, görev haritası ve kaset rafı birer bölgedir. Bölgeler gerçek <a href> bağlantısıdır:
// JavaScript kapalıyken ya da yeni sekmede açınca sayfaya gider; normal tıklamada kamera yaklaşır ve
// gerçek veriyle dolu panel açılır. Hareket ve ses yalnızca bu istemci bileşenindedir; veri sunucudan gelir.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { StudioZoneId, StudioZoneLink } from "@/components/site-links";
import { RETURN_KEY, ROOM_START_EVENT } from "@/components/studio/room-return";
import type { BugHunt } from "./bug-hunt";
import { cameraFor, isObjectZone, OBJECTS, tvTransform, WALK_ORDER, type Camera, type CameraTarget, type ObjectZone } from "./geometry";
import { createSynth, readSoundPref, saveSoundPref, SOUND_KEY, type Synth } from "./sound";
import { GOLD } from "./sprites";
import { createRoomFx, createTvPainter, UP, type RoomFx, type TvPainter, type TvScene } from "./tv-scenes";
import type { RoomCassette, RoomData } from "./types";
import "./room.css";

type TvItem = "stage" | "desks" | "bug" | "account";
type Pose = "idle" | "blink" | "wow" | "joy" | "steer" | "kaset";
type Place =
  | { kind: "home" }
  | { kind: "tv"; item: Exclude<TvItem, "account"> }
  | { kind: "object"; id: ObjectZone }
  | { kind: "boot"; game: RoomCassette; color: string; step: "wait" | "fly" | "on" };
type Key = "up" | "down" | "left" | "right" | "ok" | "back";

const POSES: Pose[] = ["idle", "blink", "wow", "joy", "steer", "kaset"];
const CASSETTE_COLORS = ["#c6f500", "#8b6cff", "#ff5fa8"];
const TV_TINT: Record<TvItem, string | null> = { stage: null, desks: "#25b8ff", bug: "#4a5bff", account: "#7b5cff" };
const PHASE_TINT = { COMPETITION: "#ff0050", RESULTS: "#ffa51f" } as const;
/** Polaroidlerin ipteki yerleri (oda pikseli) ve eğimleri. */
const ROPE: [number, number, number][] = [
  [1010, 300, -8],
  [330, 1150, 7],
  [1040, 760, -6],
  [60, 740, 8],
  [700, 1220, -10],
  [980, 1230, 5],
];
const TV_MATRIX = tvTransform();
const BOOT_NAV_MS = 2400;

const two = (n: number) => String(n).padStart(2, "0");
const pickOne = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const plainClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}
function clock(ms: number) {
  const p = parts(ms);
  return `${two(p.days * 24 + p.hours)}:${two(p.minutes)}:${two(p.seconds)}`;
}

/** TV'nin üstünde duran geri sayım saati. Rakamlar iki hanelidir; ekran okuyucu tek cümle duyar. */
function RoomClock({ label, remaining, phase, hidden }: { label: string; remaining: number; phase: RoomData["phase"]; hidden: boolean }) {
  const p = parts(remaining);
  return (
    <div
      className={`oda-saat${hidden ? " gizli" : ""}`}
      data-asama={phase ?? undefined}
      role="timer"
      aria-label={`${label}: ${p.days} gün ${p.hours} saat ${p.minutes} dakika`}
    >
      <em aria-hidden>{label}</em>
      <span aria-hidden>
        <b>{two(p.days)}</b>gün
      </span>
      <span aria-hidden>
        <b>{two(p.hours)}</b>saat
      </span>
      <span aria-hidden>
        <b>{two(p.minutes)}</b>dk
      </span>
    </div>
  );
}

// --- tarayıcı tercihleri (sunucuda varsayılan değer)
const motionQuery = "(prefers-reduced-motion: reduce)";
const tallQuery = "(max-aspect-ratio: 11/10)";
function subscribeMedia(q: string) {
  return (cb: () => void) => {
    const m = window.matchMedia(q);
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  };
}
const subscribeMotion = subscribeMedia(motionQuery);
const subscribeTall = subscribeMedia(tallQuery);
function subscribeSound(cb: () => void) {
  const onStorage = (e: StorageEvent) => (e.key === SOUND_KEY || e.key === null) && cb();
  window.addEventListener("storage", onStorage);
  window.addEventListener("gj-ses", cb);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("gj-ses", cb);
  };
}

/** Sunucudan gelen kalan süreyle başlar, sonra saniyede bir güncellenir. */
function useRemaining(cd: RoomData["countdown"]): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!cd) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [cd]);
  if (!cd) return null;
  return now === null ? cd.remainingMs : Date.parse(cd.target) - now;
}

interface Engine {
  synth: Synth;
  fx: RoomFx | null;
  painter: TvPainter | null;
  game: BugHunt | null;
  time: number;
  since: number;
  parade: number;
  timers: ReturnType<typeof setTimeout>[];
  scene: TvScene;
  open: boolean;
  visible: boolean;
}

export function RoomScene({ data }: { data: RoomData }) {
  const router = useRouter();
  const uid = useId();
  const zone = useCallback((id: StudioZoneId) => data.zones.find((z) => z.id === id)!, [data.zones]);
  const calm = useSyncExternalStore(subscribeMotion, () => window.matchMedia(motionQuery).matches, () => false);
  const tall = useSyncExternalStore(subscribeTall, () => window.matchMedia(tallQuery).matches, () => false);
  const sound = useSyncExternalStore(subscribeSound, readSoundPref, () => false);

  const phase = data.phase;
  // Masanın (desks) aşaması: görevlide başvuru ve teslim metinleri çıkmaz, masa rolünün ana işini gösterir.
  const deskPhase = data.staffDesk ? null : phase;
  const phaseKey = phase === "COMPETITION" ? "jam" : phase === "RESULTS" ? "sonuc" : phase === "APPLICATION" ? "basvuru" : "sakin";
  const tvItems: TvItem[] = data.account ? ["stage", "desks", "bug", "account"] : ["stage", "desks", "bug"];

  const [place, setPlace] = useState<Place>({ kind: "home" });
  const [sel, setSel] = useState<TvItem>("stage");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [entry, setEntry] = useState<ObjectZone | null>(null);
  const [animate, setAnimate] = useState(false);
  const [pose, setPoseState] = useState<Pose>("idle");
  const [bubble, setBubble] = useState<{ text: string; on: boolean }>({ text: "", on: false });
  const [tint, setTint] = useState<string | null>(null);
  const [dim, setDim] = useState(false);
  const [rewind, setRewind] = useState(false);
  const [flash, setFlash] = useState(0);
  const [rings, setRings] = useState(0);
  const [pins, setPins] = useState<{ key: number; src: string; x: number; y: number; r: number }[]>([]);
  const [gameReady, setGameReady] = useState(false);
  const [gameOver, setGameOver] = useState<{ score: number; best: number } | null>(null);
  const [inView, setInView] = useState(true);
  const remaining = useRemaining(data.countdown);

  const viewRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const tvCanvas = useRef<HTMLCanvasElement>(null);
  const roomCanvas = useRef<HTMLCanvasElement>(null);
  const kidRef = useRef<HTMLButtonElement>(null);
  const joyRef = useRef<HTMLImageElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const tvLinks = useRef<Map<TvItem, HTMLElement>>(new Map());
  const zoneLinks = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const lastZone = useRef<HTMLElement | null>(null);
  const keyRef = useRef<(k: Key) => void>(() => {});
  const startRef = useRef<() => void>(() => {});
  const poseTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const bubbleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pinKey = useRef(0);
  const eng = useRef<Engine | null>(null);

  // --- motor: ses, tuvaller ve döngü (yalnızca tarayıcıda)
  useEffect(() => {
    const e: Engine = { synth: createSynth(), fx: null, painter: null, game: null, time: 0, since: 0, parade: 0, timers: [], scene: "stage", open: false, visible: true };
    eng.current = e;
    const tv = tvCanvas.current?.getContext("2d");
    const room = roomCanvas.current?.getContext("2d");
    if (tv) e.painter = createTvPainter(tv);
    if (room) e.fx = createRoomFx(room, window.matchMedia(motionQuery).matches);
    const font = getComputedStyle(document.body).fontFamily;
    const io = new IntersectionObserver(([en]) => {
      e.visible = en.isIntersecting;
      setInView(en.isIntersecting);
    });
    if (rootRef.current) io.observe(rootRef.current);
    let held = "";
    let last = performance.now();
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      if (!e.visible || document.hidden) return;
      const still = window.matchMedia(motionQuery).matches;
      e.time += still ? 0 : dt;
      e.since += dt;
      e.parade += dt;
      // Gerçek oyun kolu: ilk bağlı kol, düğme basıldığı anda bir kez.
      try {
        const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
        if (pad) {
          const b = (i: number) => pad.buttons[i]?.pressed;
          const [x = 0, y = 0] = pad.axes;
          const k: Key | "" = b(0) ? "ok" : b(1) ? "back" : b(12) || y < -0.6 ? "up" : b(13) || y > 0.6 ? "down" : b(14) || x < -0.6 ? "left" : b(15) || x > 0.6 ? "right" : "";
          if (k && k !== held) keyRef.current(k);
          held = k;
        }
      } catch {
        // Oyun kolu izni yoksa yok sayılır.
      }
      if (tv) {
        if (e.scene === "bug" && e.open && e.game) {
          e.game.step(dt, e.time);
          e.game.draw(tv, e.time, font);
        } else {
          e.painter?.draw(e.scene, dt, e.time, e.since, { phase, open: e.open, kid: joyRef.current });
        }
      }
      e.fx?.draw(dt, e.time, e.scene === "bug" && !e.open && !still, e.parade);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      e.timers.forEach(clearTimeout);
    };
  }, [phase]);

  useEffect(() => {
    if (eng.current) {
      eng.current.synth.enabled = sound;
      if (sound) eng.current.synth.wake();
    }
  }, [sound]);

  // TV'de hangi sahne çiziliyor.
  const scene: TvScene =
    place.kind === "boot" ? (place.step === "on" ? "boot" : "static") : place.kind === "tv" ? place.item : sel;
  const tvOpen = place.kind === "tv" || place.kind === "boot";
  useEffect(() => {
    const e = eng.current;
    if (!e) return;
    if (e.scene !== scene) e.since = 0;
    e.scene = scene;
    e.open = tvOpen;
  }, [scene, tvOpen]);

  // --- ölçü ve kamera
  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Başka bir sayfadan "Odaya dön" ile gelindiyse kamera o eşyadan geri çekilir.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      let from: string | null = null;
      try {
        from = sessionStorage.getItem(RETURN_KEY);
        sessionStorage.removeItem(RETURN_KEY);
      } catch {
        // Oturum deposu kapalıysa dönüş hareketi yapılmaz.
      }
      if (from && isObjectZone(from) && !window.matchMedia(motionQuery).matches) setEntry(from);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setEntry(null);
        setAnimate(true);
      }));
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const camTarget: CameraTarget = entry
    ? { kind: "object", id: entry }
    : place.kind === "object"
      ? { kind: "object", id: place.id }
      : tvOpen
        ? { kind: "tv" }
        : { kind: "home" };
  const cam: Camera | null = size ? cameraFor(camTarget, size.w, size.h, tall) : null;

  // --- çocuk, balon, ışık
  const setPose = useCallback((p: Pose, ms = 2600) => {
    clearTimeout(poseTimer.current);
    setPoseState(p);
    const k = kidRef.current;
    if (k) {
      k.classList.remove("pop");
      void k.offsetWidth;
      k.classList.add("pop");
    }
    if (ms) poseTimer.current = setTimeout(() => setPoseState("idle"), ms);
  }, []);
  const say = useCallback((text: string, ms = 2200) => {
    clearTimeout(bubbleTimer.current);
    setBubble({ text, on: true });
    bubbleTimer.current = setTimeout(() => setBubble((b) => ({ ...b, on: false })), ms);
  }, []);
  const poseRef = useRef<Pose>("idle");
  useEffect(() => {
    poseRef.current = pose;
  }, [pose]);
  useEffect(() => {
    let blink: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(() => {
      if (poseRef.current !== "idle") return;
      setPoseState("blink");
      blink = setTimeout(() => setPoseState((q) => (q === "blink" ? "idle" : q)), 140);
    }, 3700);
    return () => {
      clearInterval(id);
      clearTimeout(blink);
    };
  }, []);

  const later = (f: () => void, ms: number) => eng.current?.timers.push(setTimeout(f, ms));
  const clearLater = () => {
    const e = eng.current;
    if (!e) return;
    e.timers.forEach(clearTimeout);
    e.timers = [];
  };
  const tone: Synth["tone"] = (...a) => eng.current?.synth.tone(...a);
  const noise: Synth["noise"] = (...a) => eng.current?.synth.noise(...a);
  const wake = () => eng.current?.synth.wake();
  const fx = () => eng.current?.fx;

  const party = useCallback(() => {
    const f = eng.current?.fx;
    f?.confetti(980, 615, 90, UP - 0.45);
    f?.confetti(1595, 625, 90, UP + 0.35);
    f?.confetti(1280, 255, 70, UP, 0.8);
    eng.current?.synth.noise(0.35, 0.3, 900);
    eng.current?.synth.noise(0.25, 0.2, 2400, 0.09);
    [523, 659, 784, 1047].forEach((fr, i) => eng.current?.synth.tone(fr, 0.16, "square", 0.04, 0.08 + i * 0.08));
  }, []);
  const levelUp = () => {
    setRings((n) => n + 1);
    [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, "triangle", 0.12, i * 0.09));
  };

  const baseTint = phase === "COMPETITION" ? PHASE_TINT.COMPETITION : phase === "RESULTS" ? PHASE_TINT.RESULTS : null;

  /** Bir eşyaya ya da TV satırına geçince oda ışığı, çocuğun pozu ve efekt. */
  function mood(id: TvItem | ObjectZone, effects = true) {
    clearLater();
    if (eng.current) eng.current.since = 0;
    fx()?.fade();
    setRewind(false);
    setPins([]);
    const object = isObjectZone(id) ? OBJECTS[id] : null;
    setTint(object ? object.tint : TV_TINT[id as TvItem] ?? baseTint);
    setDim(id === "account");
    if (!effects) return;
    if (object) {
      setPose("idle", 0);
      objectFx(id as ObjectZone);
      return;
    }
    const item = id as TvItem;
    const lines: Record<TvItem, [Pose, string]> = {
      stage: phase === "COMPETITION" ? ["steer", "Kod yetişecek mi?!"] : phase === "RESULTS" ? ["joy", "Kupalar dağıtıldı!"] : ["joy", "Konfeti zamanı!"],
      desks:
        deskPhase === "COMPETITION"
          ? ["kaset", "Kaset hazır mı?"]
          : deskPhase === "APPLICATION"
            ? ["wow", data.event?.quota ? `${data.event.quota} kişilik yer var!` : "Takımını kur!"]
            : ["wow", "Görevlerin seni bekliyor!"],
      bug: ["steer", "Bugları yakala!"],
      account: ["wow", data.account?.href === "/giris" ? "1. oyuncu benim!" : "Hoş geldin!"],
    };
    const [p, text] = lines[item];
    setPose(p);
    say(text);
    if (item === "stage") {
      if (phase === "COMPETITION") {
        [0, 0.5, 1, 1.5].forEach((t) => tone(660, 0.22, "sawtooth", 0.035, t, 440));
      } else {
        party();
        later(() => fx()?.confetti(850, 505, 50, UP), 500);
        if (phase === "RESULTS") [392, 392, 392, 523, 659, 784].forEach((f, i) => tone(f, i > 2 ? 0.25 : 0.1, "triangle", 0.12, 0.4 + i * 0.13));
      }
    } else if (item === "desks") {
      for (let i = 0; i < 24; i++) tone(260 + i * 28, 0.05, "square", 0.025, i * 0.07);
    } else if (item === "bug") {
      [196, 247, 294, 392, 294, 392].forEach((f, i) => tone(f, 0.1, "square", 0.05, i * 0.1));
    } else {
      levelUp();
    }
  }

  function snap() {
    setFlash((n) => n + 1);
    noise(0.07, 0.35, 3200);
    noise(0.1, 0.25, 1500, 0.11);
    if (data.photos.length === 0) return;
    const n = pinKey.current++;
    const [x, y, r] = ROPE[n % ROPE.length];
    const photo = data.photos[n % data.photos.length];
    setPins((list) => [...list.slice(-5), { key: n, src: photo.src, x, y, r }]);
  }

  function objectFx(id: ObjectZone) {
    const f = fx();
    if (id === "arcade") {
      f?.confetti(385, 560, 35, UP, 0.7);
      f?.confetti(150, 560, 35, UP, 0.7);
      [523, 784, 659, 1047].forEach((fr, i) => tone(fr, 0.1, "square", 0.05, i * 0.09));
    } else if (id === "gallery") {
      later(snap, 500);
      later(snap, 1300);
    } else if (id === "jury") {
      later(() => {
        fx()?.confetti(1845, 420, 90, UP, 0.9, GOLD);
        noise(0.3, 0.2, 1200);
      }, 550);
      [392, 392, 392, 523, 659, 784].forEach((fr, i) => tone(fr, i > 2 ? 0.25 : 0.1, "triangle", 0.12, 0.3 + i * 0.13));
    } else if (id === "program") {
      f?.trail();
      for (let i = 0; i < 9; i++) tone(400 + i * 60, 0.07, "triangle", 0.09, i * 0.14);
    } else {
      setRewind(true);
      later(() => {
        setRewind(false);
        tone(700, 0.15, "triangle", 0.1);
      }, 1900);
      for (let i = 0; i < 12; i++) tone(300 + i * 70, 0.09, "sawtooth", 0.025, i * 0.15, 900 + i * 60);
    }
  }

  // --- gezinme
  function select(item: TvItem, effects = true) {
    if (item === sel && place.kind === "home") return;
    setSel(item);
    tone(420 + tvItems.indexOf(item) * 60, 0.07, "square", 0.05);
    mood(item, effects);
  }

  /** Eşyadan, TV'den ya da oyun yüklenirken odaya dönüş. Bekleyen zamanlayıcılar (oyun sayfasına geçiş dahil) iptal olur. */
  function home() {
    if (place.kind === "home") return;
    clearLater();
    if (eng.current) eng.current.game = null;
    setGameReady(false);
    setGameOver(null);
    tone(520, 0.12, "square", 0.05, 0, 300);
    setPose("idle", 0);
    setPlace({ kind: "home" });
    mood(sel, false);
    const back = lastZone.current;
    if (back) requestAnimationFrame(() => back.focus({ preventScroll: true }));
  }

  /** Menüdeki "Ana Sayfa": oda ilk açıldığı görünüme döner (kamera odada, TV menüsünde ilk satır). */
  function start() {
    clearLater();
    if (eng.current) eng.current.game = null;
    setGameReady(false);
    setGameOver(null);
    setPose("idle", 0);
    setBubble((b) => ({ ...b, on: false }));
    lastZone.current = null;
    setPlace({ kind: "home" });
    setSel("stage");
    mood("stage", false);
  }

  function visit(id: ObjectZone, from?: HTMLElement | null) {
    if (from) lastZone.current = from;
    if (eng.current) eng.current.game = null;
    setGameReady(false);
    setGameOver(null);
    tone(480, 0.08, "square", 0.05, 0, 760);
    setPlace({ kind: "object", id });
    mood(id);
  }

  async function startBug() {
    const { createBugHunt } = await import("./bug-hunt");
    const e = eng.current;
    if (!e) return;
    e.game = createBugHunt({
      tone: (...a) => e.synth.tone(...a),
      say,
      pose: (p, ms) => setPose(p, ms),
      party,
      onOver: (score, best) => setGameOver({ score, best }),
    });
    setPose("steer", 0);
    say("Ok tuşlarıyla kaç, kahveyi kap!", 3200);
    setGameReady(true);
  }

  function enter(item: TvItem, from?: HTMLElement | null) {
    if (item === "account") return;
    if (from) lastZone.current = from;
    clearLater();
    setSel(item);
    if (sel !== item) mood(item);
    setGameOver(null);
    setPlace({ kind: "tv", item });
    tone(520, 0.09, "square", 0.06);
    tone(780, 0.14, "square", 0.06, 0.08);
    if (item === "bug") void startBug();
  }

  function walk(d: 1 | -1) {
    const here: (typeof WALK_ORDER)[number] = place.kind === "object" ? place.id : "home";
    const next = WALK_ORDER[(WALK_ORDER.indexOf(here) + d + WALK_ORDER.length) % WALK_ORDER.length];
    if (next === "home") home();
    else visit(next, zoneLinks.current.get(next));
  }

  /** Kaset seçilince: çocuk kaseti gösterir, kaset konsola uçar, TV açılır, sonra oyun sayfası. */
  function launch(e: React.MouseEvent, game: RoomCassette, color: string) {
    if (!plainClick(e) || calm) return;
    e.preventDefault();
    const href = `/oyunlar/${game.slug}`;
    router.prefetch(href);
    clearLater();
    fx()?.fade();
    setPins([]);
    setTint(null);
    setPlace({ kind: "boot", game, color, step: "wait" });
    setPose("kaset", 0);
    say(`${game.title}!`, 1500);
    tone(500, 0.12, "triangle", 0.1, 0, 900);
    later(() => {
      setPose("steer", 0);
      setPlace({ kind: "boot", game, color, step: "fly" });
      tone(300, 0.5, "triangle", 0.08, 0, 900);
    }, 650);
    later(() => {
      noise(0.06, 0.4, 500);
      tone(140, 0.15, "square", 0.08);
      setPlace({ kind: "boot", game, color, step: "on" });
      [262, 330, 392, 523].forEach((f, i) => tone(f, 0.14, "square", 0.05, 0.1 + i * 0.1));
    }, 1450);
    later(() => router.push(href), BOOT_NAV_MS);
  }

  function key(k: Key) {
    wake();
    if (k === "back") return home();
    if (place.kind === "boot") {
      router.push(`/oyunlar/${place.game.slug}`);
      return;
    }
    const d = k === "up" || k === "left" ? -1 : 1;
    const vertical = k === "up" || k === "down";
    if (place.kind === "tv") {
      const game = eng.current?.game;
      if (place.item === "bug" && game) {
        if (k === "ok") {
          if (game.over) {
            setGameOver(null);
            game.restart();
          }
          return;
        }
        if (vertical) game.steer(0, d);
        else game.steer(d, 0);
        return;
      }
      if (k === "ok") return;
      if (vertical) {
        home();
        return;
      }
      return walk(d);
    }
    if (k === "ok") {
      if (place.kind === "home") {
        if (sel === "account" && data.account) router.push(data.account.href);
        else enter(sel, tvLinks.current.get(sel));
      }
      else if (place.id === "gallery") snap();
      return;
    }
    if (vertical) {
      if (place.kind === "home") {
        const next = tvItems[(tvItems.indexOf(sel) + d + tvItems.length) % tvItems.length];
        select(next);
        tvLinks.current.get(next)?.focus({ preventScroll: true });
      } else {
        panelRef.current?.scrollBy({ top: d * 140, behavior: calm ? "auto" : "smooth" });
      }
      return;
    }
    walk(d);
  }
  useEffect(() => {
    keyRef.current = key;
    startRef.current = start;
  });
  useEffect(() => {
    const on = () => startRef.current();
    window.addEventListener(ROOM_START_EVENT, on);
    return () => window.removeEventListener(ROOM_START_EVENT, on);
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.matches("input, textarea, select")) return;
    const map: Record<string, Key> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Escape: "back", Enter: "ok" };
    const k = map[e.key];
    if (!k) return;
    // Bağlantı ya da düğme üzerindeyken Enter onun kendi işini yapar.
    if (k === "ok" && t.matches("a, button")) return;
    if (k === "back" && place.kind === "home") return;
    e.preventDefault();
    if (e.repeat && k === "ok") return;
    key(k);
  }

  // Panel ya da TV ekranı açılınca (oyun yüklenirken de) odak oraya geçer (klavyeyle gelen kaybolmasın, Esc çalışsın).
  const placeId = place.kind === "object" ? place.id : place.kind === "tv" ? place.item : place.kind;
  useEffect(() => {
    if (placeId === "home") return;
    if (isObjectZone(placeId)) panelRef.current?.focus({ preventScroll: true });
    else screenRef.current?.focus({ preventScroll: true });
  }, [placeId]);

  // Sonuç aşamasında oda açılırken konfeti.
  useEffect(() => {
    if (phase !== "RESULTS") return;
    const id = setTimeout(() => eng.current?.fx?.confetti(2190, 600, 120, UP, 1.1, GOLD), 700);
    return () => clearTimeout(id);
  }, [phase]);

  function toggleSound() {
    const next = !sound;
    saveSoundPref(next);
    if (eng.current) {
      eng.current.synth.enabled = next;
      if (next) eng.current.synth.wake();
    }
    window.dispatchEvent(new Event("gj-ses"));
  }

  // --- metinler
  const desks = zone("desks");
  const stage = zone("stage");
  const preview = (item: TvItem): React.ReactNode => {
    if (item === "stage") {
      // Kalan süre hemen üstteki saatte yazıyor; önizleme onu tekrarlamaz.
      if (phase === "COMPETITION")
        return (
          <h2>
            JAM
            <br />
            SÜRÜYOR
          </h2>
        );
      if (phase === "RESULTS")
        return data.awards?.current && data.awards.items[0] ? (
          <h2>
            KAZANAN
            <br />
            {data.awards.items[0].title}
          </h2>
        ) : (
          <h2>
            KUPALAR
            <br />
            DAĞITILDI
          </h2>
        );
      if (phase === "TRAINING" || (phase === null && data.event))
        return (
          <>
            <h2>
              SIRADAKİ
              <br />
              GÖREV
            </h2>
            {data.nextTraining ? <p>{data.nextTraining.title}</p> : data.event && <p>{data.event.status}</p>}
          </>
        );
      return (
        <h2>
          PARTİ
          <br />
          BAŞLASIN
        </h2>
      );
    }
    if (item === "desks")
      return data.staffDesk ? (
        <h2>{desks.short.toLocaleUpperCase("tr")}</h2>
      ) : deskPhase === "COMPETITION" ? (
        <h2>
          KASETİNİ
          <br />
          YÜKLE
        </h2>
      ) : deskPhase === "APPLICATION" ? (
        <>
          <h2>
            TAKIMINI
            <br />
            KUR
          </h2>
          {data.event?.quota ? <p>{data.event.quota} kişilik kontenjan</p> : null}
        </>
      ) : (
        <h2>
          OYUNCU
          <br />
          PANELİ
        </h2>
      );
    if (item === "bug")
      return (
        <h2>
          BUG
          <br />
          AVI
        </h2>
      );
    return data.account?.href === "/giris" ? (
      <h2>
        1. OYUNCU
        <br />
        HAZIR MI?
      </h2>
    ) : (
      <h2>{data.account?.label.toLocaleUpperCase("tr-TR")}</h2>
    );
  };

  const tvLabel = (item: TvItem) => (item === "stage" ? stage.label : item === "desks" ? desks.label : item === "bug" ? "Bug Avı" : data.account?.label ?? "");

  // --- parçalar
  const zoneLink = (z: StudioZoneLink) => (z.requiresLogin ? `${z.label} (giriş gerekir)` : z.label);
  const objects = (["gallery", "arcade", "jury", "program", "archive"] as const).map((id) => ({ id, z: zone(id), o: OBJECTS[id] }));
  const panelOpen = place.kind === "object";
  const panelSide = panelOpen ? OBJECTS[place.id].side : "r";
  const headingId = `${uid}-panel`;

  const countdownBlock =
    remaining !== null && data.countdown ? (
      <>
        <div className="oda-cd" role="timer" aria-live="off">
          {(
            [
              ["days", "gün"],
              ["hours", "saat"],
              ["minutes", "dakika"],
              ["seconds", "saniye"],
            ] as const
          ).map(([k, label]) => (
            <div key={k}>
              <b>{parts(remaining)[k]}</b>
              {label}
            </div>
          ))}
        </div>
        <p className="oda-sub">{data.countdown.label}</p>
      </>
    ) : null;

  const cassettes = (list: RoomCassette[], empty: React.ReactNode) => (
    <div className="oda-kasetler">
      {list.map((g, i) => {
        const color = CASSETTE_COLORS[i % CASSETTE_COLORS.length];
        return (
          <a
            key={g.slug}
            href={`/oyunlar/${g.slug}`}
            className="oda-kaset"
            style={{ "--k": color } as React.CSSProperties}
            onClick={(e) => launch(e, g, color)}
          >
            <span className="oda-etiket" aria-hidden>
              {g.cover ? <img src={g.cover} alt="" loading="lazy" /> : <span className="oda-harf">{g.title.slice(0, 2)}</span>}
            </span>
            <b>{g.title}</b>
            <small>{g.team}</small>
          </a>
        );
      })}
      {empty}
    </div>
  );

  function panelBody(id: ObjectZone) {
    const z = zone(id);
    const go = (text: string) => (
      <Link href={z.href} className="oda-btn">
        {text}
        {z.requiresLogin && <span className="sr-only"> (giriş gerekir)</span>}
      </Link>
    );
    if (id === "arcade")
      return (
        <>
          <p>Jamde yapılan oyunlar burada. Bir kaset seç, konsola takılsın.</p>
          {cassettes(
            data.games,
            <Link href={desks.href} className="oda-bos">
              {data.staffDesk ? desks.label : data.games.length ? "Sıradaki oyun seninki olsun" : "İlk kaset seninki olsun"}
            </Link>,
          )}
          <div className="oda-satir">
            {go(data.gamesTotal > data.games.length ? `Bütün oyunlar (${data.gamesTotal})` : "Oyun Salonu'na git")}
            <button type="button" className="oda-btn o" onClick={() => enter("bug")}>
              Mola ver: Bug Avı
            </button>
          </div>
        </>
      );
    if (id === "gallery")
      return (
        <>
          <p>Jamde çekilen kareler ipe asılıyor.</p>
          {data.photos.length ? (
            <ul className="oda-foto">
              {data.photos.slice(0, 4).map((p) => (
                <li key={p.id} className="oda-pol">
                  <img src={p.src} alt={p.alt} loading="lazy" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="oda-bos-metin">Henüz fotoğraf yok. İlk kareyi jamde sen çek.</p>
          )}
          <div className="oda-satir">
            {go("Anı Duvarı'na git")}
            {data.photos.length > 0 && (
              <button type="button" className="oda-btn o" onClick={snap}>
                Fotoğraf çek
              </button>
            )}
          </div>
        </>
      );
    if (id === "jury")
      return (
        <>
          <p>Ödüller, jüri sonuçları ve katılım belgeleri.</p>
          {data.awards && data.awards.items.length ? (
            <>
              <h3 className="oda-ara">{data.awards.current ? `${data.awards.title} kazananları` : `${data.awards.title}: son şampiyonlar`}</h3>
              <ul className="oda-liste">
                {data.awards.items.map((a) => (
                  <li key={a.award}>
                    <span aria-hidden className="oda-kupa">
                      🏆
                    </span>
                    <p>
                      <em>{a.award}</em>
                      <b>{a.slug ? <Link href={`/oyunlar/${a.slug}`}>{a.title}</Link> : a.title}</b>
                      {a.team}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="oda-bos-metin">Kupalar henüz sahibini bekliyor.</p>
          )}
          <div className="oda-satir">
            {go("Kupa Odası'na git")}
            <Link href="/belge-dogrula" className="oda-btn o">
              Belge doğrula
            </Link>
          </div>
        </>
      );
    if (id === "program")
      return (
        <>
          <p>Görevleri sırayla geç, final bölümüne ulaş.</p>
          {data.nextTraining && (
            <p className="oda-kart">
              <b>Sıradaki eğitim</b>
              {data.nextTraining.title}
              <br />
              {data.nextTraining.when}
            </p>
          )}
          {data.phases.length ? (
            <ol className="oda-yol">
              {data.phases.map((p, i) => (
                <li key={p.label} className={p.open ? "acik" : p.done ? "bitti" : undefined}>
                  <i aria-hidden>{i === data.phases.length - 1 ? "★" : i + 1}</i>
                  <span>
                    <b>
                      {p.label}
                      {p.open && <span className="oda-simdi"> · şu an</span>}
                    </b>
                    {p.when}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="oda-bos-metin">{data.event ? "Takvim etkinlik sayfasında açıklanacak." : "Şu an yayında bir etkinlik yok."}</p>
          )}
          <div className="oda-satir">{go("Görev Haritası'na git")}</div>
        </>
      );
    const s = data.shelf;
    return (
      <>
        <p>Her jam oyunu bu rafta bir kaset. Birini seç, konsola takılsın.</p>
        {s.events > 0 ? (
          <dl className="oda-sayilar">
            <div>
              <dt>etkinlik</dt>
              <dd>{s.events.toLocaleString("tr-TR")}</dd>
            </div>
            <div>
              <dt>oyun</dt>
              <dd>{s.games.toLocaleString("tr-TR")}</dd>
            </div>
            <div>
              <dt>ödül</dt>
              <dd>{s.awards.toLocaleString("tr-TR")}</dd>
            </div>
            <div>
              <dt>fotoğraf</dt>
              <dd>{s.photos.toLocaleString("tr-TR")}</dd>
            </div>
          </dl>
        ) : null}
        {cassettes(
          data.awards && !data.awards.current
            ? data.awards.items.flatMap((a) => (a.slug ? [{ slug: a.slug, title: a.title, team: a.team, note: a.award, cover: null }] : []))
            : [],
          <Link href={desks.href} className="oda-bos">
            {data.staffDesk ? desks.label : "İlk kaset seninki olsun"}
          </Link>,
        )}
        <div className="oda-satir">{go("Kayıtlı Oyunlar'a git")}</div>
      </>
    );
  }

  function screen() {
    if (place.kind === "boot") {
      return place.step === "on" ? (
        <div className="oda-boot">
          <h2>{place.game.title}</h2>
          <p>{place.game.team}</p>
          <div className="oda-bar">
            <i />
          </div>
        </div>
      ) : (
        <div className="oda-boot">
          <h2>Kaset bekleniyor</h2>
        </div>
      );
    }
    if (place.kind !== "tv") return null;
    if (place.item === "bug") {
      return (
        <>
          {!gameReady && <p className="oda-sub">Yükleniyor…</p>}
          {gameOver && (
            <div className="oda-msg" role="status">
              <h2>BUGLAR KAZANDI</h2>
              <p>
                {gameOver.score} puan. En iyi: {gameOver.best}
              </p>
              <button
                type="button"
                className="oda-cta"
                onClick={() => {
                  setGameOver(null);
                  eng.current?.game?.restart();
                }}
              >
                ✕ Tekrar oyna
              </button>
            </div>
          )}
          <p className="sr-only">Ok tuşlarıyla yön ver, Esc ile çık.</p>
        </>
      );
    }
    if (place.item === "desks") {
      if (deskPhase === "COMPETITION")
        return (
          <>
            <h2>Oyununu teslim et</h2>
            <p className="oda-sub">Süre dolmadan oyununu kasete yükle, jüriye gitsin.</p>
            {remaining !== null && <div className="oda-koca">{clock(remaining)}</div>}
            <Link href={desks.href} className="oda-cta">
              ✕ Takım sayfasına git<span className="sr-only"> (giriş gerekir)</span>
            </Link>
          </>
        );
      if (deskPhase === "APPLICATION")
        return (
          <>
            <h2>Oyuna Katıl</h2>
            <p className="oda-sub">{data.event?.quota ? `${data.event.quota} kişilik kontenjan var. Önce e-postanı doğrula, sonra karakterini yarat.` : "Önce e-postanı doğrula, sonra karakterini yarat."}</p>
            {countdownBlock}
            <Link href={desks.href} className="oda-cta">
              ✕ Başvuru formuna git
            </Link>
          </>
        );
      return (
        <>
          <h2>{desks.label}</h2>
          <p className="oda-sub">{data.staffDesk ? `${desks.blurb}: rolünün işi seni bekliyor.` : "Takımın, görevlerin ve belgelerin seni bekliyor."}</p>
          <Link href={desks.href} className="oda-cta">
            ✕ {data.staffDesk ? `${desks.label} sayfasına git` : "Panele git"}
            <span className="sr-only"> (giriş gerekir)</span>
          </Link>
        </>
      );
    }
    if (!data.event)
      return (
        <>
          <h2>Ana Sahne</h2>
          <p className="oda-sub">Şu an yayında bir etkinlik yok. Geçmiş jamlerin kasetleri rafta.</p>
          <Link href="/arsiv" className="oda-cta">
            ✕ Kayıtlı oyunlara bak
          </Link>
        </>
      );
    if (phase === "COMPETITION")
      return (
        <>
          <h2>Jam başladı!</h2>
          <p className="oda-sub">{data.staffDesk ? "Takımlar süre dolmadan oyunlarını teslim ediyor." : "Süre dolmadan oyununu teslim et."}</p>
          {remaining !== null && <div className="oda-koca">{clock(remaining)}</div>}
          <div className="oda-iki">
            <Link href={desks.href} className="oda-cta">
              {data.staffDesk ? desks.label : "Oyununu teslim et"}
            </Link>
            <button type="button" className="oda-cta o" onClick={() => enter("bug")}>
              Mola ver: Bug Avı
            </button>
          </div>
        </>
      );
    if (phase === "RESULTS") {
      const top = data.awards?.current ? data.awards.items[0] : null;
      return (
        <>
          <h2>Ve kazanan…</h2>
          {top ? (
            <div className="oda-kaz">
              <b>{top.title}</b>
              {top.team} · {top.award}
            </div>
          ) : (
            <p className="oda-sub">Sonuçlar Kupa Odası&apos;nda.</p>
          )}
          <div className="oda-iki">
            {top?.slug && (
              <Link href={`/oyunlar/${top.slug}`} className="oda-cta">
                Oyna
              </Link>
            )}
            <button type="button" className={`oda-cta${top?.slug ? " o" : ""}`} onClick={() => visit("jury", zoneLinks.current.get("jury"))}>
              Bütün kupalar
            </button>
          </div>
        </>
      );
    }
    return (
      <>
        <h2>{data.event.name}</h2>
        <p className="oda-sub">{data.event.status}</p>
        {countdownBlock}
        <div className="oda-iki">
          <Link href={stage.href} className="oda-cta">
            Etkinlik sayfası
          </Link>
          <button type="button" className="oda-cta o" onClick={() => visit("program", zoneLinks.current.get("program"))}>
            Görev haritasını aç
          </button>
        </div>
      </>
    );
  }

  const sx = (box: readonly number[]) => {
    if (!cam || !size || place.kind !== "home") return 0;
    const mid = ((box[0] + box[2]) / 2) * cam.scale + cam.x;
    const half = 90;
    return (Math.max(half, Math.min(size.w - half, mid)) - mid) / cam.scale;
  };

  return (
    <section
      ref={rootRef}
      className={`oda ${panelOpen ? "panel-acik" : ""} ${place.kind !== "home" ? "mesgul" : ""}`}
      data-phase={phaseKey}
      aria-label="Oyun odası"
      onKeyDown={onKeyDown}
      onPointerDown={() => wake()}
      onClickCapture={(e) => {
        // Yüklenirken odaya tıklamak oyunu hemen açar; "Odaya dön" düğmesi bunun dışındadır.
        if (place.kind === "boot" && !(e.target as Element).closest(".oda-don")) {
          e.preventDefault();
          e.stopPropagation();
          router.push(`/oyunlar/${place.game.slug}`);
        }
      }}
    >
      <div ref={viewRef} className="oda-view">
        <div
          className={`oda-stage${cam ? "" : " bekle"}${animate ? " hareket" : ""}`}
          style={
            cam
              ? ({ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale})`, "--inv": 1 / cam.scale } as React.CSSProperties)
              : undefined
          }
        >
          <div className="oda-bg tam" aria-hidden />
          <div className="oda-tint tam" aria-hidden style={{ opacity: (tint ?? baseTint) ? 1 : 0, background: tint ?? baseTint ?? undefined }} />
          <div className="oda-karanlik tam" aria-hidden style={{ opacity: dim ? 1 : 0 }} />

          {objects.map(({ id, z, o }) => (
            <a
              key={id}
              ref={(el) => {
                if (el) zoneLinks.current.set(id, el);
                else zoneLinks.current.delete(id);
              }}
              href={z.href}
              className={`zone oda-spot${place.kind === "object" && place.id === id ? " on" : ""}${id === "program" && (phase === "TRAINING" || phase === null) ? " one" : ""}`}
              data-zone={id}
              aria-label={zoneLink(z)}
              style={
                {
                  left: o.box[0],
                  top: o.box[1],
                  width: o.box[2] - o.box[0],
                  height: o.box[3] - o.box[1],
                  "--sx": `${sx(o.box)}px`,
                } as React.CSSProperties
              }
              onClick={(e) => {
                wake();
                if (!plainClick(e)) return;
                e.preventDefault();
                visit(id, e.currentTarget);
              }}
            >
              <span aria-hidden>{z.label}</span>
            </a>
          ))}

          <div className="oda-mid">
            <div className={`oda-halka${rings ? " go" : ""}`} key={rings} aria-hidden>
              <i />
              <i />
              <i />
            </div>
            <button
              ref={kidRef}
              type="button"
              className="oda-cocuk"
              aria-label="Oyuncuya dokun"
              onAnimationEnd={(e) => e.currentTarget.classList.remove("pop")}
              onClick={() => {
                wake();
                tone(500, 0.12, "triangle", 0.1, 0, 900);
                setPose(pickOne(["joy", "wow"] as const), 1500);
                say(pickOne(["Hey, oynuyorum!", "Bir el daha!", "Takımını kurdun mu?", "48 saat yeter mi?"]));
              }}
            >
              {POSES.map((p) => (
                <img key={p} ref={p === "joy" ? joyRef : undefined} src={`/room/${p}.webp`} alt="" className={pose === p ? "on" : undefined} />
              ))}
            </button>
          </div>

          {remaining !== null && data.countdown && <RoomClock label={data.countdown.label} remaining={remaining} phase={phase} hidden={tvOpen} />}

          <div className={`oda-tv${tvOpen ? " acik" : ""}`} style={{ transform: TV_MATRIX }}>
            <canvas ref={tvCanvas} width={960} height={540} aria-hidden />
            <div className="oda-golge" aria-hidden />
            <div className="oda-menu" inert={tvOpen}>
              <p className="oda-baslik" aria-hidden>
                BAÜN GAME JAM
                <br />
                <b>&amp; GELİŞTİRME KAMPI{data.event ? ` ’${String(data.event.year).slice(-2)}` : ""}</b>
              </p>
              <ul className="oda-liste-tv">
                {tvItems.map((item) => {
                  const on = item === sel;
                  const keep = (el: HTMLElement | null) => {
                    if (el) tvLinks.current.set(item, el);
                    else tvLinks.current.delete(item);
                  };
                  const hover = (e: React.PointerEvent) => {
                    if (e.pointerType === "mouse") select(item);
                  };
                  const inner = (
                    <>
                      {tvLabel(item)}
                      <i aria-hidden>✕</i>
                    </>
                  );
                  if (item === "stage" || item === "desks") {
                    const z = item === "stage" ? stage : desks;
                    return (
                      <li key={item}>
                        <a
                          ref={keep}
                          href={z.href}
                          className={`zone${on ? " s" : ""}`}
                          data-zone={z.id}
                          aria-label={zoneLink(z)}
                          aria-current={on ? "true" : undefined}
                          onPointerEnter={hover}
                          onFocus={() => select(item, false)}
                          onClick={(e) => {
                            wake();
                            if (!plainClick(e)) return;
                            e.preventDefault();
                            enter(item, e.currentTarget);
                          }}
                        >
                          {inner}
                        </a>
                      </li>
                    );
                  }
                  if (item === "bug")
                    return (
                      <li key={item}>
                        <button
                          ref={keep}
                          type="button"
                          className={on ? "s" : undefined}
                          aria-current={on ? "true" : undefined}
                          onPointerEnter={hover}
                          onFocus={() => select(item, false)}
                          onClick={(e) => enter("bug", e.currentTarget)}
                        >
                          {inner}
                        </button>
                      </li>
                    );
                  return (
                    <li key={item}>
                      <Link
                        ref={keep}
                        href={data.account?.href ?? "/giris"}
                        className={on ? "s" : undefined}
                        aria-current={on ? "true" : undefined}
                        onPointerEnter={hover}
                        onFocus={() => select(item, false)}
                      >
                        {inner}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="oda-pv" aria-hidden key={`${sel}-${phaseKey}`}>
              {preview(sel)}
            </div>
            {tvOpen && (
              <div
                ref={screenRef}
                tabIndex={-1}
                className="oda-ekran"
                role="group"
                aria-label={place.kind === "tv" ? tvLabel(place.item) : "Oyun yükleniyor"}
                onClick={(e) => {
                  const game = eng.current?.game;
                  if (place.kind !== "tv" || place.item !== "bug" || !game || game.over) return;
                  if ((e.target as HTMLElement).closest("button, a")) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  game.steerToward(((e.clientX - r.left) / r.width) * 960, ((e.clientY - r.top) / r.height) * 540);
                }}
              >
                {screen()}
              </div>
            )}
          </div>

          <canvas ref={roomCanvas} className="tam oda-parca" width={2240} height={920} aria-hidden />
          {phase === "RESULTS" && <img className="oda-buyuk-kupa" src="/room/kupa.webp" alt="" aria-hidden />}
          {place.kind === "boot" && (
            <div className={`oda-ucan${place.step === "fly" ? " go" : ""}`} style={{ "--k": place.color } as React.CSSProperties} aria-hidden>
              <span>{place.game.title}</span>
            </div>
          )}
          <div className="oda-pinler" aria-hidden>
            {pins.map((p) => (
              <Pin key={p.key} src={p.src} x={p.x} y={p.y} r={p.r} />
            ))}
          </div>
          <div className={`oda-balon${bubble.on ? " on" : ""}`} aria-hidden>
            {bubble.text}
          </div>
        </div>
        <div className="oda-vhs" aria-hidden style={{ opacity: rewind ? 1 : 0 }}>
          <b>◀◀ GERİ SARILIYOR</b>
        </div>
        <div className={`oda-flas${flash ? " go" : ""}`} key={`f${flash}`} aria-hidden />
        <p className="oda-ipucu" aria-hidden>
          <kbd>◀</kbd>
          <kbd>▶</kbd> odada gez <kbd>▲</kbd>
          <kbd>▼</kbd> menü <kbd>Enter</kbd> seç <kbd>Esc</kbd> dön
        </p>
        <button type="button" className="oda-ses" aria-pressed={sound} onClick={toggleSound}>
          {sound ? "Ses açık" : "Ses kapalı"}
        </button>
      </div>

      {/* Tek geri düğmesi: sahnenin (kameranın) dışında, ekranın sabit köşesinde; TV, eşya ve oyun yüklenirken. */}
      {place.kind !== "home" && inView && (
        <button type="button" className="oda-don" onClick={home}>
          <span aria-hidden>←</span> Odaya dön
        </button>
      )}

      {panelOpen && (
        <aside
          ref={panelRef}
          tabIndex={-1}
          className={`oda-panel ${panelSide}`}
          aria-labelledby={headingId}
          key={place.id}
        >
          <h2 id={headingId}>{zone(place.id).label}</h2>
          {panelBody(place.id)}
        </aside>
      )}

      <div className="oda-kol" aria-label="Oyun kolu" role="group" hidden={panelOpen}>
        <div className="oda-dp">
          {(
            [
              ["up", "Yukarı", "▲"],
              ["left", "Sol", "◀"],
              ["right", "Sağ", "▶"],
              ["down", "Aşağı", "▼"],
            ] as const
          ).map(([k, label, icon]) => (
            <button key={k} type="button" data-k={k} aria-label={label} onPointerDown={(e) => {
              e.preventDefault();
              key(k);
            }} onClick={(e) => {
              if (e.detail === 0) key(k);
            }}>
              {icon}
            </button>
          ))}
        </div>
        <output className="oda-simdiki">
          {place.kind === "object" ? zone(place.id).label : place.kind === "tv" ? tvLabel(place.item) : place.kind === "boot" ? "Oyun Salonu" : tvLabel(sel)}
        </output>
        <div className="oda-ab">
          <button type="button" data-k="back" aria-label="Geri" onPointerDown={(e) => {
            e.preventDefault();
            key("back");
          }} onClick={(e) => {
            if (e.detail === 0) key("back");
          }}>
            ○
          </button>
          <button type="button" data-k="ok" aria-label="Seç" onPointerDown={(e) => {
            e.preventDefault();
            key("ok");
          }} onClick={(e) => {
            if (e.detail === 0) key("ok");
          }}>
            ✕
          </button>
        </div>
      </div>
    </section>
  );
}

/** İpe asılan fotoğraf: TV'nin önünden uçup yerine oturur. */
function Pin({ src, x, y, r }: { src: string; x: number; y: number; r: number }) {
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setPlaced(true)));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className="oda-pol uc" style={{ transform: placed ? `translate(${x}px, ${y}px) rotate(${r}deg)` : "translate(560px, 360px) scale(.2) rotate(50deg)" }}>
      <img src={src} alt="" />
    </div>
  );
}

