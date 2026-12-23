// Odanın sesleri: dosya yok, kısa sesler tarayıcıda üretilir (Web Audio).
// Ses kapalı başlar; tercih tarayıcıda saklanır. Tarayıcı ses bağlamını ancak bir dokunuştan sonra açar.

export const SOUND_KEY = "gj-ses";

export function readSoundPref(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSoundPref(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "1" : "0");
  } catch {
    // Depolama kapalıysa tercih yalnızca bu sayfada geçerli olur.
  }
}

export interface Synth {
  enabled: boolean;
  wake(): void;
  tone(freq: number, dur?: number, type?: OscillatorType, vol?: number, at?: number, to?: number): void;
  noise(dur?: number, vol?: number, freq?: number, at?: number): void;
}

export function createSynth(): Synth {
  let ctx: AudioContext | null = null;
  const ready = (s: Synth) => s.enabled && ctx !== null && ctx.state === "running";
  const synth: Synth = {
    enabled: false,
    wake() {
      if (!synth.enabled) return;
      if (!ctx) {
        try {
          ctx = new AudioContext();
        } catch {
          return;
        }
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
    },
    tone(f, d = 0.1, type = "square", v = 0.05, at = 0, to = f) {
      if (!ready(synth) || !ctx) return;
      const t = ctx.currentTime + at;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(to, t + d);
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + d);
    },
    noise(d = 0.2, v = 0.12, f = 1800, at = 0) {
      if (!ready(synth) || !ctx) return;
      const n = Math.floor(ctx.sampleRate * d);
      const buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      src.buffer = buf;
      filter.type = "bandpass";
      filter.frequency.value = f;
      g.gain.value = v;
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(ctx.currentTime + at);
    },
  };
  return synth;
}
