/**
 * Offline synthesis of every sound. Pure and deterministic, so it runs in Node and in tests.
 * A sound's loudness relative to the others is baked into its buffer by `level` (peak amplitude),
 * so playback needs no per-name mix table. Recipes partly ported from death-grid's sfx.ts.
 */
import type { SoundName } from '../data/sounds';

const TAU = Math.PI * 2;
export const DEFAULT_SAMPLE_RATE = 44100;

type Kind = 'lp' | 'hp' | 'bp';
type Freq = number | ((tt: number) => number);
type Layer = (t: number) => number;

/** mulberry32: the same sound on every load. */
function random(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ biquad. */
class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;

  set(kind: Kind, sr: number, freq: number, q: number): this {
    const w = (TAU * Math.min(Math.max(freq, 20), sr * 0.45)) / sr;
    const cs = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    const b0 = kind === 'lp' ? (1 - cs) / 2 : kind === 'hp' ? (1 + cs) / 2 : al;
    const b1 = kind === 'lp' ? 1 - cs : kind === 'hp' ? -(1 + cs) : 0;
    const b2 = kind === 'bp' ? -al : b0;
    const a0 = 1 + al;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = (-2 * cs) / a0; this.a2 = (1 - al) / a0;
    return this;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { const c = clamp01(x); return c * c * (3 - 2 * c); };

/** Building blocks bound to one render's sample rate and noise stream. */
function kit(sr: number, seed: number) {
  const rnd = random(seed);
  const white = () => rnd() * 2 - 1;

  /** Filtered noise; a function `freq` sweeps the filter. */
  function filtered(kind: Kind, freq: Freq, q: number): (tt: number) => number {
    const bq = new Biquad();
    let n = 0;
    if (typeof freq === 'number') bq.set(kind, sr, freq, q);
    return (tt) => {
      // Sweeps update every 16 samples: inaudible, and much cheaper.
      if (typeof freq === 'function' && (n++ & 15) === 0) bq.set(kind, sr, freq(tt), q);
      return bq.process(white());
    };
  }

  /** Noise burst starting at `at`, rising over `attack` and decaying with time constant `tau`. */
  function noise(at: number, kind: Kind, freq: Freq, q: number, tau: number, gain: number, attack = 0.0002): Layer {
    const src = filtered(kind, freq, q);
    return (t) => {
      const tt = t - at;
      if (tt < 0 || tt > tau * 9 + attack) return 0;
      return src(tt) * gain * Math.min(1, tt / attack) * Math.exp(-tt / tau);
    };
  }

  /** Decaying oscillator starting at `at`. */
  function tone(at: number, freq: Freq, tau: number, gain: number, attack = 0.0003, saw = false): Layer {
    let ph = 0;
    return (t) => {
      const tt = t - at;
      if (tt < 0 || tt > tau * 9 + attack) return 0;
      ph += (typeof freq === 'number' ? freq : freq(tt)) / sr;
      ph -= Math.floor(ph);
      const s = saw ? 2 * ph - 1 : Math.sin(TAU * ph);
      return s * gain * Math.min(1, tt / attack) * Math.exp(-tt / tau);
    };
  }

  /** Dry mechanical contact: a bright tick plus a short metal resonance. */
  function clack(at: number, freq: number, gain: number, tau = 0.006): Layer {
    const a = noise(at, 'bp', freq, 2.5, tau, gain * 1.6);
    const b = tone(at, freq * 0.43, tau * 1.8, gain * 0.35);
    return (t) => a(t) + b(t);
  }

  /** Soft-clip a low layer and keep only what that adds above 180 Hz, so small speakers still hear the thump. */
  function harmonics(src: Layer, drive: number, gain: number): Layer {
    const hp = new Biquad().set('hp', sr, 180, 0.7);
    const lp = new Biquad().set('lp', sr, 2500, 0.7);
    return (t) => lp.process(hp.process(Math.tanh(src(t) * drive))) * gain;
  }

  /** Sum layers for `dur` seconds, optionally saturated by tanh(drive * sum). */
  function mix(dur: number, layers: Layer[], drive = 0): Float32Array {
    const out = new Float32Array(Math.round(sr * dur));
    for (let i = 0; i < out.length; i++) {
      const t = i / sr;
      let s = 0;
      for (const layer of layers) s += layer(t);
      out[i] = drive > 0 ? Math.tanh(s * drive) : s;
    }
    return out;
  }

  return { rnd, filtered, noise, tone, clack, harmonics, mix };
}

type Kit = ReturnType<typeof kit>;

interface Spec {
  /** Peak amplitude of the finished buffer: the mix. */
  level: number;
  variants?: number;
  make: (k: Kit, v: number) => Float32Array;
}

/** Pitch drop from `from` to `to` Hz with time constant `tau`. */
const drop = (from: number, to: number, tau: number) => (tt: number) => to + (from - to) * Math.exp(-tt / tau);

/** Footfall on gritty concrete: heel thump, sole scuff, loose grit. */
function step(k: Kit, v: number, dur: number, weight: number): Float32Array {
  const f = [105, 92, 118, 99][v % 4];
  const grit: Layer[] = [];
  for (let i = 0; i < 3; i++) grit.push(k.noise(0.012 + k.rnd() * 0.045, 'bp', 2200 + k.rnd() * 2500, 2, 0.003, 0.18));
  return k.mix(dur, [
    k.noise(0, 'lp', 520 + v * 60, 0.7, 0.018, 0.9, 0.002),
    k.tone(0, drop(f, f * 0.6, 0.02), 0.028, 0.6 * weight, 0.002),
    k.noise(0.018 + v * 0.004, 'bp', 1300 + v * 180, 1.2, 0.016, 0.35 * weight, 0.004),
    ...grit,
  ], 1.3);
}

/** Growling throat: detuned saws through formants, with breath noise. */
function voice(k: Kit, dur: number, pitch: Freq, formants: number[], env: (t: number) => number, rough: number): Float32Array {
  const a = k.tone(0, pitch, 1e3, 1, 0.001, true);
  const b = k.tone(0, typeof pitch === 'number' ? pitch * 1.013 : (tt) => pitch(tt) * 1.013, 1e3, 0.5, 0.001, true);
  const bank = formants.map((f, i) => ({ bq: new Biquad().set('bp', DEFAULT_SAMPLE_RATE, f, 4 + i), g: [1, 0.6, 0.3][i] }));
  const breath = k.filtered('bp', 900, 1.5);
  return k.mix(dur, [(t) => {
    const src = a(t) + b(t);
    let s = 0;
    for (const f of bank) s += f.bq.process(src) * f.g;
    const am = 1 - rough * (0.5 + 0.5 * Math.sin(TAU * 27 * t));
    return Math.tanh((s * 0.8 + breath(t) * 0.25) * 2) * env(t) * am;
  }]);
}

const OWN: Record<Exclude<SoundName, `brute_${string}`>, Spec> = {
  // --- Guns: transient, saturated blast, 60-120 Hz thump, mechanics, tail. ---
  revolver_fire: {
    level: 0.95,
    variants: 4,
    make: (k, v) => k.mix(0.75, [
      k.noise(0, 'hp', 1700 + v * 160, 0.7, 0.004, 1.5),
      k.noise(0, 'lp', drop(6000 - v * 250, 600, 0.012), 0.8, 0.028, 1.4),
      k.noise(0.001, 'bp', 1300 + v * 90, 0.8, 0.045, 1.5),
      k.tone(0, drop(190 + v * 7, 72, 0.022), 0.075, 0.85),
      k.harmonics(k.tone(0, drop(190 + v * 7, 72, 0.022), 0.05, 1), 5, 0.55),
      // Crack body and bite.
      k.noise(0.001, 'bp', 1100 + v * 70, 0.55, 0.03, 1.6),
      k.noise(0, 'bp', 3600 + v * 250, 0.7, 0.006, 1.8),
      k.noise(0.006, 'lp', drop(1900, 280, 0.14), 0.6, 0.17, 0.3, 0.012),
      k.clack(0.001, 3900, 0.5, 0.002),
      k.tone(0.062, 2350 + v * 60, 0.012, 0.05),
    ], 1.8),
  },
  shotgun_fire: {
    level: 0.98,
    variants: 4,
    make: (k, v) => k.mix(0.95, [
      k.noise(0, 'hp', 900 + v * 90, 0.7, 0.006, 0.9),
      k.noise(0, 'lp', drop(3600 - v * 180, 420, 0.075), 0.8, 0.08, 2.1),
      k.noise(0.002, 'bp', 780 + v * 60, 0.7, 0.07, 1.2),
      k.tone(0, drop(155 + v * 5, 52, 0.04), 0.14, 0.95),
      k.harmonics(k.tone(0, drop(155 + v * 5, 52, 0.04), 0.1, 1), 5, 0.6),
      k.noise(0.003, 'bp', 520 + v * 40, 0.5, 0.045, 1.5),
      k.noise(0.001, 'bp', 1600 + v * 100, 0.6, 0.04, 1.1),
      k.noise(0, 'bp', 3000 + v * 200, 0.7, 0.008, 1.3),
      k.tone(0.002, 64 + v, 0.15, 0.45, 0.004),
      k.noise(0.008, 'lp', drop(1100, 170, 0.22), 0.5, 0.25, 0.75, 0.015),
      k.clack(0.001, 2600, 0.3, 0.003),
    ], 2),
  },
  smg_fire: {
    level: 0.8,
    variants: 4,
    // Everything decays within one 77 ms shot interval, so automatic fire stays articulate.
    make: (k, v) => k.mix(0.17, [
      k.noise(0, 'hp', 2300 + v * 180, 0.7, 0.003, 1.3),
      k.noise(0, 'lp', drop(5200, 900, 0.008), 0.8, 0.014, 1.2),
      k.noise(0, 'bp', 1700 + v * 130, 1.1, 0.016, 0.9),
      k.tone(0, drop(230 + v * 8, 92, 0.012), 0.022, 0.9),
      k.harmonics(k.tone(0, drop(230 + v * 8, 92, 0.012), 0.022, 1), 4, 0.45),
      k.noise(0.001, 'bp', 950 + v * 60, 0.6, 0.022, 1.1),
      k.noise(0, 'bp', 4200 + v * 250, 0.7, 0.004, 1.2),
      k.noise(0.006, 'lp', 1500, 0.6, 0.028, 0.18, 0.004),
      k.clack(0.031 + v * 0.001, 3300 + v * 110, 0.14, 0.003),
    ], 1.9),
  },
  // Sharper than the shotgun and longer than the revolver: a supersonic crack, then a roll over the hill.
  rifle_fire: {
    level: 0.98,
    variants: 4,
    make: (k, v) => k.mix(1.25, [
      k.noise(0, 'hp', 2100 + v * 170, 0.7, 0.005, 1.7),
      k.noise(0, 'lp', drop(7200 - v * 250, 520, 0.02), 0.8, 0.045, 1.8),
      k.noise(0.001, 'bp', 1500 + v * 90, 0.7, 0.05, 1.6),
      k.tone(0, drop(175 + v * 6, 56, 0.03), 0.12, 0.95),
      k.harmonics(k.tone(0, drop(175 + v * 6, 56, 0.03), 0.09, 1), 5, 0.6),
      k.noise(0, 'bp', 4300 + v * 260, 0.7, 0.007, 1.9),
      k.noise(0.004, 'bp', 820 + v * 50, 0.6, 0.06, 1.1),
      k.noise(0.012, 'lp', drop(2100, 210, 0.2), 0.5, 0.11, 0.7, 0.014),
      k.noise(0.13, 'lp', 900, 0.6, 0.12, 0.14, 0.05),
      k.clack(0.001, 3300, 0.4, 0.003),
    ], 2),
  },
  minigun_fire: {
    level: 0.87,
    variants: 4,
    make: (k, v) => k.mix(0.18, [
      k.noise(0, 'hp', 1500 + v * 140, 0.7, 0.003, 1.1),
      k.noise(0, 'lp', drop(3400, 500, 0.012), 0.8, 0.02, 1.3),
      k.tone(0, drop(180 + v * 6, 70, 0.014), 0.03, 0.85),
      k.harmonics(k.tone(0, drop(180 + v * 6, 70, 0.014), 0.028, 1), 5, 0.55),
      k.noise(0.001, 'bp', 1000 + v * 70, 0.6, 0.024, 1.4),
      k.noise(0, 'bp', 3200 + v * 200, 0.7, 0.005, 1.3),
      k.clack(0.022, 2100 + v * 100, 0.18, 0.004),
    ], 2),
  },
  minigun_spin: {
    level: 0.3,
    make: (k) => {
      const motor = k.tone(0, (t) => 52 + 140 * (1 - (1 - t) ** 2), 1e3, 0.25, 0.03, true);
      const whine = k.tone(0, (t) => 145 + 670 * (1 - (1 - t) ** 2), 1e3, 0.19, 0.03);
      const clatter = k.filtered('bp', (t) => 1250 + 1500 * t, 1.3);
      return k.mix(1, [(t) => {
        const teeth = (0.5 + 0.5 * Math.cos(TAU * (6 * t + 19 * t * t))) ** 4;
        return (motor(t) + whine(t) + clatter(t) * (0.2 + teeth * 1.4)) * smooth((1 - t) * 25);
      }]);
    },
  },

  // --- Weapon handling: dry, percussive, no tail. ---
  dry_fire: { level: 0.3, make: (k) => k.mix(0.07, [k.clack(0, 3400, 1, 0.0025), k.tone(0, 1200, 0.004, 0.3)]) },
  shotgun_pump: {
    level: 0.5,
    make: (k) => k.mix(0.3, [
      k.clack(0, 1700, 0.9, 0.01), k.noise(0.012, 'bp', 2600, 1.5, 0.018, 0.5, 0.006),
      k.clack(0.11, 2100, 1, 0.012), k.tone(0.11, 230, 0.018, 0.5),
    ], 1.5),
  },
  shell_insert: {
    level: 0.35,
    variants: 3,
    make: (k, v) => k.mix(0.13, [
      k.clack(0, 3300 + v * 150, 0.5, 0.003), k.noise(0.008, 'bp', 1800, 2, 0.012, 0.5, 0.004),
      k.clack(0.04, 2500 + v * 120, 1, 0.008), k.tone(0.04, 2800 + v * 90, 0.012, 0.15),
    ], 1.4),
  },
  revolver_open: {
    level: 0.38,
    make: (k) => k.mix(0.16, [
      k.clack(0, 3000, 0.9, 0.004), k.noise(0.031, 'bp', 1150, 2, 0.012, 0.8, 0.005), k.tone(0.054, 1490, 0.013, 0.45),
    ]),
  },
  revolver_load: {
    level: 0.38,
    make: (k) => k.mix(0.18, [
      ...[0, 0.007, 0.013, 0.016, 0.025, 0.03].map((at, i) => k.noise(at, 'bp', 3600 + i * 260, 3, 0.005, 0.7)),
      k.tone(0.009, 4100, 0.008, 0.12), k.clack(0.075, 2200, 1, 0.008),
    ]),
  },
  revolver_close: {
    level: 0.45,
    make: (k) => k.mix(0.12, [
      k.noise(0, 'bp', 1950, 1.1, 0.007, 1.8), k.tone(0, 560, 0.011, 0.55), k.clack(0.013, 3450, 0.7, 0.003),
    ], 1.3),
  },
  smg_mag_out: {
    level: 0.38,
    make: (k) => k.mix(0.22, [
      k.clack(0, 2700, 0.8, 0.004), k.noise(0.03, 'bp', 900, 1.5, 0.035, 0.7, 0.012), k.clack(0.1, 1500, 0.5, 0.006),
    ]),
  },
  smg_mag_in: {
    level: 0.45,
    make: (k) => k.mix(0.2, [
      k.noise(0, 'bp', 1100, 1.5, 0.02, 0.5, 0.01),
      k.clack(0.055, 1800, 1, 0.01), k.tone(0.055, drop(260, 130, 0.01), 0.022, 0.7), k.clack(0.082, 3100, 0.5, 0.003),
    ], 1.4),
  },
  smg_bolt: {
    level: 0.45,
    make: (k) => k.mix(0.22, [
      k.clack(0, 2300, 0.8, 0.008), k.noise(0.012, 'bp', 3200, 1.5, 0.016, 0.4, 0.006),
      k.clack(0.095, 1700, 1, 0.012), k.tone(0.095, 3150, 0.02, 0.1),
    ], 1.5),
  },
  // Handle up, the bolt runs back, stops.
  rifle_open: {
    level: 0.46,
    make: (k) => k.mix(0.3, [
      k.clack(0, 2500, 0.9, 0.006), k.tone(0, 640, 0.012, 0.3),
      k.noise(0.05, 'bp', drop(1700, 2900, 0.06), 1.6, 0.045, 0.5, 0.03),
      k.clack(0.165, 1500, 1, 0.011), k.tone(0.165, drop(280, 150, 0.012), 0.02, 0.55),
    ], 1.5),
  },
  // It runs forward over the next round, locks, handle down.
  rifle_close: {
    level: 0.5,
    make: (k) => k.mix(0.36, [
      k.noise(0, 'bp', drop(2800, 1500, 0.05), 1.6, 0.045, 0.5, 0.025), k.clack(0.045, 3300, 0.35, 0.004),
      k.clack(0.11, 1750, 1, 0.012), k.tone(0.11, drop(300, 140, 0.012), 0.022, 0.7),
      k.clack(0.2, 2300, 0.9, 0.007), k.tone(0.2, 2950, 0.014, 0.1),
    ], 1.5),
  },
  rifle_clip: {
    level: 0.36,
    make: (k) => k.mix(0.14, [
      k.clack(0, 3100, 0.9, 0.005), k.noise(0.008, 'bp', 2300, 2, 0.012, 0.4, 0.004), k.tone(0.002, 3700, 0.018, 0.14), k.clack(0.036, 2100, 0.6, 0.006),
    ]),
  },
  // Five rounds slide off the clip, one tick after the other.
  rifle_press: {
    level: 0.42,
    make: (k) => k.mix(0.34, [
      k.noise(0, 'bp', 1500, 1.4, 0.08, 0.35, 0.03),
      ...[0.02, 0.06, 0.1, 0.14, 0.18].flatMap((at, i) => [k.clack(at, 2500 + i * 130, 0.5 + i * 0.05, 0.005), k.tone(at, 3300 + i * 90, 0.01, 0.06)]),
      k.clack(0.2, 1450, 1, 0.01), k.tone(0.2, 240, 0.018, 0.45),
    ], 1.4),
  },
  rifle_round: {
    level: 0.36,
    variants: 3,
    make: (k, v) => k.mix(0.14, [
      k.noise(0, 'bp', 1900, 1.8, 0.016, 0.45, 0.006), k.clack(0.038, 2350 + v * 130, 1, 0.008), k.tone(0.038, 3150 + v * 110, 0.014, 0.12), k.tone(0.038, 210, 0.014, 0.3),
    ], 1.4),
  },
  weapon_switch: {
    level: 0.28,
    make: (k) => k.mix(0.36, [
      k.noise(0, 'lp', 1300, 0.6, 0.08, 0.5, 0.09),
      ...[0.02, 0.11, 0.21].map((at, i) => k.clack(at, 3200 + i * 600, 0.45, 0.005)),
      k.tone(0.21, 1700, 0.025, 0.12),
    ]),
  },
  ads_in: {
    level: 0.14,
    make: (k) => k.mix(0.14, [k.noise(0, 'bp', drop(900, 2400, 0.05), 1, 0.035, 0.8, 0.025), k.clack(0.07, 2900, 0.35, 0.003)]),
  },
  ads_out: {
    level: 0.11,
    make: (k) => k.mix(0.14, [k.noise(0, 'bp', drop(2200, 800, 0.05), 1, 0.035, 0.8, 0.02), k.clack(0.06, 2100, 0.3, 0.003)]),
  },

  // --- Melee. ---
  machete_swing: {
    level: 0.4,
    variants: 3,
    make: (k, v) => {
      const dur = 0.22 + v * 0.015;
      const air = k.filtered('bp', (t) => 500 + (2600 + v * 300) * Math.sin(Math.PI * clamp01(t / dur)) ** 2, 1.6);
      const edge = k.tone(0, (t) => 1800 - 4000 * t, 1e3, 0.035);
      return k.mix(dur, [(t) => (air(t) + edge(t)) * Math.sin(Math.PI * clamp01(t / dur)) ** 2]);
    },
  },
  machete_hit: {
    level: 0.74,
    variants: 3,
    make: (k, v) => k.mix(0.28, [
      k.noise(0, 'hp', 2500, 0.7, 0.006, 0.8), k.noise(0.004, 'lp', 1100 + v * 100, 0.8, 0.035, 1.2),
      k.tone(0, drop(190, 70, 0.02), 0.05, 0.75), k.harmonics(k.tone(0, drop(190, 70, 0.02), 0.04, 1), 5, 0.5),
      k.noise(0.002, 'bp', 1300 + v * 120, 0.7, 0.022, 1.3), k.noise(0.02, 'bp', 450 + v * 50, 3, 0.05, 1.2, 0.006),
      k.tone(0.001, 2650 + v * 130, 0.03, 0.08),
    ], 1.6),
  },
  kick_swing: {
    level: 0.25,
    make: (k) => {
      const air = k.filtered('bp', drop(900, 180, 0.08), 0.9);
      return k.mix(0.2, [(t) => air(t) * Math.sin(Math.PI * clamp01(t / 0.2)) ** 2]);
    },
  },
  kick_hit: {
    level: 0.65,
    make: (k) => k.mix(0.25, [
      k.tone(0, drop(170, 58, 0.025), 0.065, 1.2), k.noise(0, 'lp', 700, 0.8, 0.03, 1.2), k.noise(0, 'bp', 1900, 1, 0.008, 0.5),
    ], 1.7),
  },

  // --- Impacts. ---
  impact_flesh: {
    level: 0.45,
    variants: 4,
    make: (k, v) => k.mix(0.24, [
      k.noise(0, 'lp', 800 + v * 130, 0.8, 0.025 + v * 0.003, 1),
      k.tone(0, drop(200 - v * 12, 62, 0.018), 0.042, 0.65),
      k.noise(0.008 + v * 0.004, 'bp', 330 + v * 60, 3, 0.055, 1.1, 0.008),
      k.noise(0, 'bp', 2400 + v * 250, 1.5, 0.006, 0.25),
    ], 1.6),
  },
  impact_wall: {
    level: 0.3,
    variants: 3,
    make: (k, v) => k.mix(0.16, [
      k.noise(0, 'hp', 1100 + v * 250, 0.7, 0.007, 0.9), k.noise(0, 'bp', 2700 - v * 300, 1.5, 0.015, 0.9),
      k.tone(0, drop(320, 150, 0.01), 0.012, 0.35), k.noise(0.015, 'bp', 1500 + v * 200, 1, 0.03, 0.25, 0.01),
    ], 1.3),
  },
  impact_metal: {
    level: 0.36,
    variants: 3,
    make: (k, v) => k.mix(0.35, [
      k.noise(0, 'hp', 3000, 0.7, 0.003, 1),
      k.tone(0, 1870 + v * 260, 0.055, 0.35), k.tone(0, 3140 + v * 190, 0.035, 0.22), k.tone(0, 4730 - v * 210, 0.022, 0.16),
    ]),
  },
  impact_wood: {
    level: 0.36,
    variants: 3,
    make: (k, v) => k.mix(0.18, [
      k.noise(0, 'bp', 1400 + v * 150, 1.2, 0.008, 1.4),
      k.tone(0, 240 + v * 35, 0.022, 0.7), k.tone(0, 610 + v * 50, 0.012, 0.35),
      k.noise(0.012, 'bp', 2700, 2, 0.02, 0.25, 0.006),
    ], 1.4),
  },
  glass_break: {
    level: 0.5,
    variants: 2,
    make: (k) => {
      // Shards ring at random times as they land.
      const shards: Layer[] = [];
      for (let i = 0; i < 26; i++) {
        shards.push(k.tone(0.02 + k.rnd() ** 1.6 * 0.7, 2800 + k.rnd() * 4800, 0.02, 0.08 + k.rnd() * 0.14));
      }
      return k.mix(0.9, [k.noise(0, 'hp', 2400, 0.8, 0.06, 0.9), k.noise(0, 'bp', 6000, 1.2, 0.25, 0.3), ...shards], 1.4);
    },
  },
  target_hit: {
    level: 0.45,
    variants: 3,
    make: (k, v) => {
      const f = 620 * (1 + v * 0.025);
      return k.mix(1.1, [
        k.noise(0, 'hp', 2800, 0.7, 0.004, 0.7),
        // Inharmonic plate modes; the close pair beats like a hanging steel plate.
        k.tone(0, f, 0.28, 0.4), k.tone(0, f * 1.006, 0.28, 0.3), k.tone(0, f * 2.32, 0.18, 0.3),
        k.tone(0, f * 4.25, 0.09, 0.2), k.tone(0, f * 6.6, 0.05, 0.1),
      ]);
    },
  },

  // --- Feedback: short and dry so it reads through gunfire. ---
  hitmarker: {
    level: 0.45,
    make: (k) => k.mix(0.045, [k.noise(0, 'bp', 3200, 2, 0.0035, 1.4), k.tone(0, 1900, 0.006, 0.5)]),
  },
  headshot: {
    level: 0.5,
    make: (k) => {
      const crunch = k.filtered('bp', 4600, 0.9);
      return k.mix(0.2, [
        // Randomly gated noise reads as crackle rather than hiss.
        (t) => crunch(t) * (k.rnd() < 0.5 ? 1.8 : 0.5) * Math.exp(-t / 0.028),
        k.tone(0, 3150, 0.035, 0.4), k.tone(0, drop(900, 320, 0.012), 0.022, 0.6), k.noise(0, 'hp', 6000, 0.7, 0.004, 0.8),
      ], 2.2);
    },
  },
  kill: {
    level: 0.55,
    make: (k) => k.mix(0.26, [
      k.tone(0, 520, 0.035, 0.6), k.tone(0.055, 390, 0.06, 0.8), k.tone(0.055, 780, 0.03, 0.2),
      k.tone(0.055, drop(150, 80, 0.02), 0.04, 0.6), k.noise(0, 'bp', 1600, 2, 0.006, 0.7),
    ], 1.4),
  },

  // --- Movement. ---
  footstep: { level: 0.1, variants: 4, make: (k, v) => step(k, v, 0.15, 1) },
  sprint_step: { level: 0.14, variants: 4, make: (k, v) => step(k, v, 0.17, 1.5) },
  // The forest floor: soft and dull, leaves brushing past, and wading.
  step_earth: {
    level: 0.1,
    variants: 4,
    make: (k, v) => k.mix(0.18, [
      k.noise(0, 'lp', 300 + v * 40, 0.7, 0.026, 1, 0.004), k.tone(0, drop(92 - v * 4, 55, 0.025), 0.03, 0.6, 0.003),
      ...Array.from({ length: 4 }, () => k.noise(0.01 + k.rnd() * 0.07, 'bp', 1600 + k.rnd() * 2200, 1.6, 0.004, 0.16)),
    ], 1.2),
  },
  rustle: {
    level: 0.16,
    variants: 5,
    make: (k, v) => k.mix(0.34, [
      k.noise(0.02, 'lp', 320, 0.7, 0.025, 0.5, 0.004),
      k.noise(0, 'bp', drop(5200 - v * 300, 2600, 0.12), 0.7, 0.055, 0.6, 0.05), k.noise(0.1 + v * 0.012, 'bp', 3800 + v * 250, 0.9, 0.04, 0.4, 0.03),
      ...Array.from({ length: 9 }, () => k.noise(k.rnd() * 0.22, 'hp', 3000 + k.rnd() * 3000, 0.9, 0.003 + k.rnd() * 0.004, 0.25 + k.rnd() * 0.35, 0.001)),
    ]),
  },
  splash: {
    level: 0.18,
    variants: 4,
    make: (k, v) => k.mix(0.42, [
      k.noise(0, 'bp', drop(1500 + v * 120, 600, 0.09), 0.8, 0.07, 0.9, 0.008), k.noise(0.03, 'hp', 2600, 0.7, 0.045, 0.35, 0.02),
      ...Array.from({ length: 5 }, () => {
        const f = 500 + k.rnd() * 900;
        return k.tone(0.06 + k.rnd() * 0.22, (t) => f * (1 + t * 9), 0.012, 0.22, 0.002);
      }),
    ]),
  },
  jump: {
    level: 0.14,
    variants: 2,
    make: (k, v) => k.mix(0.2, [
      k.noise(0, 'bp', 700 + v * 90, 0.8, 0.045, 0.9, 0.02), k.noise(0, 'lp', 400, 0.7, 0.02, 0.8, 0.003),
    ]),
  },
  land: {
    level: 0.26,
    variants: 3,
    make: (k, v) => k.mix(0.28, [
      k.tone(0, drop(125 - v * 8, 60, 0.025), 0.055, 0.9, 0.002), k.noise(0, 'lp', 650, 0.7, 0.035, 1.1, 0.002),
      k.noise(0.03 + v * 0.008, 'bp', 1600, 1, 0.04, 0.3, 0.008),
    ], 1.4),
  },
  slide: {
    level: 0.3,
    make: (k) => {
      const dur = 0.72;
      const cloth = k.filtered('bp', drop(1900, 700, 0.35), 0.8);
      const gravel = k.filtered('bp', 3400, 1.2);
      const low = k.filtered('lp', 320, 0.7);
      let grain = 0;
      return k.mix(dur, [(t) => {
        if (k.rnd() < 0.004) grain = k.rnd();
        grain *= 0.993;
        const env = smooth(t / 0.04) * (1 - smooth((t - 0.2) / (dur - 0.2)));
        return (cloth(t) * 0.8 + gravel(t) * (0.2 + grain * 2) + low(t) * 0.7) * env;
      }]);
    },
  },
  mantle: {
    level: 0.3,
    make: (k) => k.mix(0.45, [
      k.noise(0, 'bp', 2100, 1, 0.014, 1.2, 0.001), k.tone(0, 180, 0.018, 0.4),
      k.noise(0.04, 'bp', 800, 0.8, 0.09, 0.8, 0.07),
      k.noise(0.19, 'bp', 1800, 1, 0.012, 0.8, 0.001), k.noise(0.2, 'lp', 450, 0.7, 0.05, 1, 0.02),
    ]),
  },

  // --- Player health and pickups. ---
  plate_insert: {
    level: 0.5,
    make: (k) => {
      // Velcro tearing is a fast irregular train of tiny snaps.
      const rip = k.filtered('bp', 2600, 0.7);
      let burst = 0;
      return k.mix(0.62, [
        (t) => {
          if (k.rnd() < 0.008) burst = 0.3 + k.rnd() * 0.7;
          burst *= 0.99;
          return rip(t) * burst * smooth(t / 0.02) * smooth((0.26 - t) / 0.05);
        },
        k.noise(0.28, 'lp', 900, 0.7, 0.04, 0.5, 0.02),
        k.clack(0.4, 1500, 0.9, 0.012), k.tone(0.4, 940, 0.025, 0.4), k.tone(0.4, drop(220, 110, 0.015), 0.035, 0.6),
        k.noise(0.46, 'bp', 1300, 1, 0.02, 0.6, 0.004),
      ], 1.3);
    },
  },
  plate_hit: {
    level: 0.65,
    variants: 3,
    make: (k, v) => k.mix(0.22, [
      k.noise(0, 'bp', 2100 + v * 200, 1, 0.009, 1.5), k.tone(0, 1180 + v * 90, 0.02, 0.45),
      k.tone(0, drop(170, 72, 0.02), 0.055, 1),
    ], 1.6),
  },
  plate_break: {
    level: 0.8,
    make: (k) => {
      const chips: Layer[] = [];
      for (let i = 0; i < 12; i++) {
        chips.push(k.clack(0.02 + k.rnd() ** 1.5 * 0.3, 2200 + k.rnd() * 3500, 0.15 + k.rnd() * 0.2, 0.005));
      }
      return k.mix(0.6, [
        k.noise(0, 'hp', 1500, 0.7, 0.018, 1.4), k.noise(0, 'bp', 3000, 1.5, 0.05, 0.9),
        k.tone(0, 1420, 0.035, 0.35), k.tone(0, 2270, 0.028, 0.25), k.tone(0, drop(200, 65, 0.02), 0.06, 1),
        ...chips,
      ], 1.8);
    },
  },
  player_hurt: {
    level: 0.6,
    variants: 3,
    make: (k, v) => {
      const vox = k.tone(0, drop(175 + v * 14, 120 + v * 8, 0.08), 0.09, 1, 0.01, true);
      const f1 = new Biquad().set('bp', DEFAULT_SAMPLE_RATE, 600 + v * 40, 4);
      const f2 = new Biquad().set('bp', DEFAULT_SAMPLE_RATE, 950 + v * 60, 3);
      return k.mix(0.32, [
        k.tone(0, drop(230, 90, 0.03), 0.065, 0.8),
        (t) => { const s = vox(t); return (f1.process(s) + 0.7 * f2.process(s)) * 0.9; },
        k.noise(0, 'bp', 400, 2, 0.05, 0.5),
      ], 1.4);
    },
  },
  player_death: {
    level: 0.6,
    make: (k) => {
      const dur = 2.8;
      const saw = k.tone(0, 55, 1e3, 0.5, 0.01, true);
      const sub = k.tone(0, 41.2, 1e3, 0.6);
      const lower = k.tone(0, 27.5, 1e3, 0.4);
      const lp = new Biquad();
      const wind = k.filtered('lp', 300, 0.7);
      let n = 0;
      return k.mix(dur, [(t) => {
        if ((n++ & 15) === 0) lp.set('lp', DEFAULT_SAMPLE_RATE, 500 - (300 * t) / dur, 0.9);
        const drone = lp.process(saw(t) + sub(t) + lower(t));
        return Math.tanh((drone + wind(t) * 0.2) * 1.2) * smooth(t / 0.2) * smooth((dur - t) / 1.2);
      }]);
    },
  },
  pickup_health: {
    level: 0.35,
    make: (k) => k.mix(0.45, [523.25, 659.25, 783.99, 1046.5].flatMap((f, i) => [
      k.tone(i * 0.055, f, 0.07, 0.5, 0.004), k.tone(i * 0.055, f * 2, 0.05, 0.15, 0.004),
    ])),
  },
  pickup_ammo: {
    level: 0.35,
    make: (k) => k.mix(0.24, [
      k.clack(0, 2600, 0.8, 0.004), k.tone(0, 1800, 0.035, 0.35), k.tone(0, 2730, 0.028, 0.2),
      k.clack(0.06, 3300, 0.6, 0.004), k.tone(0.06, 2400, 0.04, 0.3),
    ]),
  },
  pickup_armor: {
    level: 0.38,
    make: (k) => k.mix(0.4, [
      k.noise(0, 'lp', 800, 0.7, 0.05, 1, 0.015), k.clack(0.07, 1400, 0.8, 0.012),
      k.tone(0.09, 880, 0.08, 0.2, 0.005), k.tone(0.14, 1318.5, 0.07, 0.2, 0.005),
    ]),
  },

  // --- Raids. ---
  search: {
    level: 0.22,
    variants: 4,
    make: (k, v) => k.mix(0.3, [
      k.noise(0, 'bp', drop(1500 + v * 220, 700, 0.06), 1.1, 0.05, 0.8, 0.02), k.clack(0.08 + v * 0.02, 1900 + v * 260, 0.5, 0.004),
      k.noise(0.13, 'bp', 2600 - v * 200, 1.4, 0.035, 0.5, 0.015), k.clack(0.2, 1300 + v * 150, 0.4, 0.006),
    ]),
  },
  loot: {
    level: 0.34,
    make: (k) => k.mix(0.4, [k.clack(0, 3600, 0.4, 0.003), k.tone(0, 1174.7, 0.07, 0.4, 0.002), k.tone(0.07, 1760, 0.11, 0.45, 0.002)]),
  },
  // Fireworks: the thump of the mortar with a shell hissing upwards, and a round boom that crackles out.
  firework_launch: {
    level: 0.4,
    variants: 2,
    make: (k, v) => k.mix(1.5, [
      k.tone(0, drop(150, 55, 0.03), 0.07, 1), k.noise(0, 'lp', 700, 0.7, 0.05, 0.9),
      k.noise(0.05, 'bp', (t) => 1100 + v * 200 + t * 900, 3, 0.3, 0.35, 0.1),
    ], 1.2),
  },
  firework_burst: {
    level: 0.75,
    variants: 3,
    make: (k, v) => {
      const sparks: Layer[] = [];
      for (let i = 0; i < 26; i++) {
        const at = 0.3 + k.rnd() * 1.1;
        sparks.push(k.noise(at, 'bp', 2400 + k.rnd() * 3200, 1.5, 0.006, 0.5 * (1.6 - at)));
      }
      return k.mix(2.4, [
        k.noise(0, 'lp', drop(2600 - v * 300, 240, 0.06), 0.7, 0.13, 1.6), k.tone(0, drop(120 + v * 8, 42, 0.05), 0.16, 1.1),
        k.noise(0.03, 'lp', 420, 0.6, 0.25, 0.6, 0.03), ...sparks,
      ], 1.4);
    },
  },
  // Hand-cranked siren, far up the hill.
  alarm: {
    level: 0.4,
    make: (k) => {
      const pitch = (t: number) => 210 + 330 * smooth(t / 1.1) - 300 * smooth((t - 1.6) / 1.1);
      const a = k.tone(0, pitch, 1e3, 0.6, 0.05, true), b = k.tone(0, (t) => pitch(t) * 1.5, 1e3, 0.25, 0.05, true);
      const lp = k.filtered('lp', 900, 0.7);
      return k.mix(2.8, [(t) => (a(t) + b(t)) * smooth(t / 0.2) * (1 - smooth((t - 2) / 0.8)), (t) => lp(t) * 0.05 * smooth(t / 0.3) * (1 - smooth((t - 2) / 0.8))], 1.2);
    },
  },

  // The cable car: two strokes on a bell, wheels humming on the rope, and their clatter across a pylon.
  cable_bell: {
    level: 0.42,
    make: (k) => k.mix(2.4, [0, 0.42].flatMap((at) => [
      k.clack(at, 4200, 0.3, 0.003),
      k.tone(at, 1180, 0.28, 0.6), k.tone(at, 1187, 0.24, 0.4), k.tone(at, 2790, 0.12, 0.3), k.tone(at, 4630, 0.05, 0.18), k.tone(at, 588, 0.2, 0.25),
    ])),
  },
  cable_run: {
    level: 0.16,
    variants: 3,
    make: (k, v) => {
      // Longer than the pause between two, fading in and out, so they run into one another.
      const LONG = 2, rope = k.filtered('bp', 310 + v * 25, 1.6), air = k.filtered('lp', 240, 0.7), motor = k.tone(0, 94 + v, 1e3, 0.12, 0.01, true), sheave = k.tone(0, 188 + v * 3, 1e3, 0.1);
      return k.mix(LONG, [(t) => (rope(t) * (0.9 + 0.35 * Math.sin(TAU * 7 * t)) + air(t) * 1.3 + motor(t) + sheave(t)) * Math.sin((Math.PI * t) / LONG) ** 2]);
    },
  },
  cable_wheels: {
    level: 0.4,
    variants: 2,
    make: (k, v) => k.mix(1, [0, 0.09, 0.21, 0.3].flatMap((at, i) => [
      k.clack(at, 1500 + v * 180 - i * 90, 0.5, 0.012), k.tone(at, drop(130, 68, 0.03), 0.06, 0.7), k.noise(at, 'bp', 620 + v * 40, 1.5, 0.05, 0.5), k.tone(at, 415 + v * 22, 0.09, 0.14),
    ]), 1.3),
  },

  // --- Enemies (death-grid's zombie voices). ---
  enemy_groan: {
    level: 0.32,
    variants: 3,
    make: (k, v) => {
      const base = [72, 92, 110][v % 3];
      const wob = [4.2, 6, 3.4][v % 3];
      const scale = [0.9, 1, 1.12][v % 3];
      return voice(k, 1.2, (t) => base * (1 + 0.05 * Math.sin(TAU * wob * t)) * (1 - 0.1 * t),
        [500 * scale, 1200 * scale, 2600 * scale], (t) => smooth(t / 0.25) * smooth((1.2 - t) / 0.35), 0.25);
    },
  },
  enemy_alert: {
    level: 0.45,
    variants: 2,
    make: (k, v) => voice(k, 0.55, (t) => (120 + v * 20) + 110 * smooth(t / 0.18) - 90 * smooth((t - 0.25) / 0.3),
      [720, 1350, 2700], (t) => smooth(t / 0.04) * smooth((0.55 - t) / 0.2), 0.35),
  },
  enemy_attack: {
    level: 0.55,
    variants: 3,
    make: (k, v) => voice(k, 0.45, drop(170 + v * 18, 85, 0.12),
      [750 + v * 60, 1400, 2500], (t) => smooth(t / 0.008) * Math.exp(-t / 0.14), 0.45),
  },
  enemy_hurt: {
    level: 0.45,
    variants: 3,
    make: (k, v) => voice(k, 0.3, drop(230 + v * 25, 120 + v * 10, 0.06),
      [650 + v * 50, 1100, 2400], (t) => smooth(t / 0.01) * Math.exp(-t / 0.09), 0.15),
  },
  enemy_death: {
    level: 0.5,
    variants: 2,
    make: (k, v) => {
      const s = k.tone(0, drop(160 - v * 15, 40, 0.4), 1e3, 1, 0.001, true);
      const lp = new Biquad();
      const bubbles = k.filtered('bp', 500, 2);
      let n = 0;
      return k.mix(1.1, [
        (t) => {
          if ((n++ & 15) === 0) lp.set('lp', DEFAULT_SAMPLE_RATE, 650 - 350 * Math.min(1, t), 1.5);
          const gurgle = 0.5 + 0.5 * Math.sin(TAU * (11 + v * 2) * t + 0.5 * Math.sin(TAU * 3 * t));
          const env = smooth(t / 0.04) * Math.exp(-t / 0.35);
          return Math.tanh((lp.process(s(t)) * gurgle * 1.2 + bubbles(t) * gurgle * gurgle) * 1.5) * env;
        },
        // The body hitting the ground.
        k.tone(0.55, drop(130, 55, 0.02), 0.06, 0.6), k.noise(0.55, 'lp', 500, 0.7, 0.05, 0.8, 0.003),
      ]);
    },
  },

  // --- Humans: clearer voices than the dead, without words. ---
  human_mutter: {
    level: 0.24,
    variants: 3,
    make: (k, v) => {
      const beats = [[0.02, 0.2, 0.42], [0.02, 0.26, 0.38, 0.6], [0.02, 0.3]][v % 3];
      return voice(k, 0.85, (t) => 118 + v * 9 + 14 * Math.sin(TAU * 2.3 * t) - 22 * t, [540 + v * 70, 1250, 2450],
        (t) => beats.reduce((sum, b) => sum + smooth((t - b) / 0.04) * smooth((b + 0.17 - t) / 0.07), 0) * smooth((0.85 - t) / 0.05), 0.05);
    },
  },
  human_alert: {
    level: 0.5,
    variants: 3,
    // Two syllables, the second higher: calling the others over.
    make: (k, v) => voice(k, 0.62, (t) => (t < 0.2 ? 175 + v * 14 : 245 + v * 18) - 70 * smooth((t - 0.38) / 0.2), [640 + v * 60, 1300, 2600],
      (t) => (0.75 * smooth(t / 0.015) * smooth((0.17 - t) / 0.04) + smooth((t - 0.2) / 0.02) * smooth((0.6 - t) / 0.18)), 0.12),
  },
  human_hurt: {
    level: 0.45,
    variants: 3,
    make: (k, v) => voice(k, 0.32, drop(215 + v * 22, 130 + v * 8, 0.09), [700 + v * 40, 1200, 2500],
      (t) => smooth(t / 0.012) * Math.exp(-t / 0.08) * smooth((0.32 - t) / 0.05), 0.05),
  },
  human_death: {
    level: 0.48,
    variants: 2,
    make: (k, v) => {
      const cry = voice(k, 1, drop(225 - v * 25, 85, 0.35), [660, 1150, 2400], (t) => smooth(t / 0.02) * Math.exp(-t / 0.22) * smooth((1 - t) / 0.1), 0.12);
      // The body hitting the ground.
      const thud = k.mix(1, [k.tone(0.55, drop(130, 55, 0.02), 0.06, 0.6), k.noise(0.55, 'lp', 500, 0.7, 0.05, 0.8, 0.003)]);
      return cry.map((s, i) => s + thud[i] * 0.6);
    },
  },
  // In and out through the filters of a gas mask. The only thing that gives a hidden Scavenger away.
  mask_breath: {
    level: 0.22,
    variants: 2,
    make: (k, v) => {
      const inward = k.filtered('bp', (t) => 900 + v * 120 + 700 * t, 2.2), out = k.filtered('bp', (t) => 620 + v * 80 - 160 * t, 1.6);
      return k.mix(1.7, [
        (t) => inward(t) * smooth(t / 0.15) * smooth((0.62 - t) / 0.12), k.clack(0.68, 1500, 0.16, 0.004),
        (t) => out(t) * 1.3 * smooth((t - 0.74) / 0.12) * smooth((1.6 - t) / 0.6),
      ]);
    },
  },

  // --- Electric (death-grid). ---
  electric_charge: {
    level: 0.35,
    make: (k) => {
      const buzz = k.tone(0, (t) => 95 + 360 * (t / 0.36) ** 2, 1e3, 0.45, 0.001, true);
      const hiss = k.filtered('hp', 1000, 0.7);
      return k.mix(0.36, [(t) => (buzz(t) + hiss(t) * 0.15) * smooth((t / 0.36) * 4) * smooth((1 - t / 0.36) * 15)]);
    },
  },
  electric_release: {
    level: 0.65,
    make: (k) => k.mix(0.26, [
      k.noise(0, 'bp', drop(4500, 700, 0.033), 1, 0.06, 3), k.tone(0, drop(900, 75, 0.033), 0.06, 1),
    ], 1.4),
  },
  electric_impact: {
    level: 0.55,
    variants: 3,
    make: (k, v) => k.mix(0.32, [
      k.noise(0, 'bp', drop(4000 + v * 250, 1300, 0.045), 1.4, 0.045, 4),
      k.noise(0.06 + v * 0.006, 'bp', 2600, 1.4, 0.018, 1.8), k.tone(0, drop(240, 62, 0.023), 0.058, 0.9),
    ], 1.5),
  },

  ui_click: { level: 0.2, make: (k) => k.mix(0.04, [k.tone(0, 1500, 0.006, 0.6), k.noise(0, 'hp', 3000, 0.7, 0.0015, 0.6)]) },
};

// Until its own recordings arrive, the Bruiser sounds like the others.
const SPECS: Record<SoundName, Spec> = { ...OWN, brute_groan: OWN.enemy_groan, brute_alert: OWN.enemy_alert, brute_death: OWN.enemy_death };

export function variantCount(name: SoundName): number {
  return SPECS[name].variants ?? 1;
}

/** Remove DC, set the peak, and soften both ends so nothing clicks. */
function finish(d: Float32Array, sr: number, level: number): Float32Array {
  const r = 1 - (TAU * 18) / sr;
  let px = 0;
  let py = 0;
  let peak = 0;
  for (let i = 0; i < d.length; i++) {
    py = d[i] - px + r * py;
    px = d[i];
    d[i] = py;
  }
  const fadeIn = Math.round(sr * 0.00025);
  const fadeOut = Math.min(d.length - 1, Math.round(sr * 0.012));
  for (let i = 0; i < d.length; i++) {
    const fromEnd = d.length - 1 - i;
    if (i < fadeIn) d[i] *= i / fadeIn;
    if (fromEnd < fadeOut) d[i] *= fromEnd / fadeOut;
    peak = Math.max(peak, Math.abs(d[i]));
  }
  const g = peak > 0 ? level / peak : 0;
  for (let i = 0; i < d.length; i++) d[i] *= g;
  return d;
}

/**
 * Render one variation of a sound, mono.
 * Fixed-frequency formant filters in the voice recipes assume 44.1 kHz; at 48 kHz they sit 9% higher, which is harmless.
 */
export function renderSound(name: SoundName, variant = 0, sampleRate = DEFAULT_SAMPLE_RATE): Float32Array {
  const spec = SPECS[name];
  const v = variant % variantCount(name);
  let seed = 2166136261;
  for (const c of name) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  return finish(spec.make(kit(sampleRate, seed + v * 7919), v), sampleRate, spec.level);
}

/** Make a buffer that loops without a seam by crossfading its overrun into its start. */
function seamless(d: Float32Array, len: number): Float32Array {
  const fade = d.length - len;
  const out = d.slice(0, len);
  for (let i = 0; i < fade; i++) {
    const a = i / fade;
    out[i] = d[i] * Math.sqrt(a) + d[len + i] * Math.sqrt(1 - a);
  }
  return out;
}

function setPeak(d: Float32Array, level: number): Float32Array {
  let peak = 0;
  for (const s of d) peak = Math.max(peak, Math.abs(s));
  for (let i = 0; i < d.length; i++) d[i] *= level / (peak || 1);
  return d;
}

/** One lub-dub, with enough harmonics to carry on small speakers. */
export function renderHeartbeat(sr = DEFAULT_SAMPLE_RATE): Float32Array {
  const k = kit(sr, 99);
  const thump = (at: number, f: number, gain: number): Layer[] => [
    k.tone(at, drop(f * 1.7, f, 0.02), 0.05, gain, 0.006),
    k.harmonics(k.tone(at, drop(f * 1.7, f, 0.02), 0.035, 1, 0.006), 5, gain * 0.5),
  ];
  return finish(k.mix(0.42, [...thump(0, 58, 1), ...thump(0.17, 50, 0.7)]), sr, 0.8);
}

/** Looping city-hillside bed: distant traffic rumble and gusting air. */
export function renderAmbience(sr = DEFAULT_SAMPLE_RATE): Float32Array {
  const k = kit(sr, 4242);
  const rumble = k.filtered('lp', 160, 0.7);
  const wind = k.filtered('bp', (t) => 420 + 180 * Math.sin((TAU * t) / 3), 0.7);
  const raw = k.mix(7, [(t) => rumble(t) * 1.6 + wind(t) * (0.35 + 0.15 * Math.sin((TAU * t) / 2))]);
  return setPeak(seamless(raw, sr * 6), 0.5);
}

/** Looping night forest: crickets near and far, two kinds of frogs, and wind in the roof of leaves. `under`: without the crickets, for under recorded ones. */
export function renderForest(sr = DEFAULT_SAMPLE_RATE, under = false): Float32Array {
  const k = kit(sr, 9091), LENGTH = 12;
  const wind = k.filtered('bp', (t) => 520 + 240 * Math.sin((TAU * t) / 6 + 1), 0.5), leaves = k.filtered('hp', 3200, 0.6);
  /** Bursts of short pulses: a chirp every `every` seconds. */
  const cricket = (freq: number, every: number, pulses: number, rate: number, gain: number, from: number): Layer => {
    let ph = 0;
    return (t) => {
      ph += freq / sr;
      const at = (t + from) % every, n = at * rate;
      if (n >= pulses) return 0;
      const p = n % 1;
      return Math.sin(TAU * ph) * Math.sin(Math.PI * Math.min(1, p * 1.7)) ** 2 * (p < 0.59 ? 1 : 0) * gain * (0.5 + 0.5 * Math.sin((Math.PI * n) / pulses));
    };
  };
  const frogs: Layer[] = [];
  for (let t = 0.4; t < LENGTH; t += 1.1 + k.rnd() * 2.6) {
    const f = 1150 + k.rnd() * 260, calls = 1 + Math.floor(k.rnd() * 3);
    for (let i = 0; i < calls; i++) frogs.push(k.tone(t + i * 0.17, (tt) => f * (1 + tt * 1.2), 0.022, 0.05 + k.rnd() * 0.05, 0.008));
  }
  for (let t = 1.7; t < LENGTH; t += 3 + k.rnd() * 3) {
    for (let i = 0; i < 7; i++) frogs.push(k.tone(t + i * 0.042, 210 + k.rnd() * 14, 0.012, 0.16, 0.004, true));
  }
  const raw = k.mix(LENGTH + 1, [
    (t) => wind(t) * (0.42 + 0.2 * Math.sin((TAU * t) / 4)) + leaves(t) * 0.035 * (1 + 0.6 * Math.sin((TAU * t) / 3)),
    ...(under ? [] : [cricket(4350, 0.75, 4, 34, 0.12, 0), cricket(4720, 1, 5, 30, 0.07, 0.4), cricket(3980, 1.2, 3, 26, 0.06, 0.9), cricket(5600, 0.1, 5, 55, 0.022, 0)]),
    ...frogs,
  ]);
  return setPeak(seamless(raw, sr * LENGTH), 0.5);
}

/** Looping surf: three waves of uneven strength rolling in, breaking and hissing back over the sand, above a low roar.
 *  `under`: only an even roar, for under recorded waves. */
export function renderSea(sr = DEFAULT_SAMPLE_RATE, under = false): Float32Array {
  const k = kit(sr, 7717), LENGTH = 15;
  const roar = k.filtered('lp', 210, 0.6), wash = k.filtered('bp', 620, 0.4), hiss = k.filtered('hp', 2600, 0.5);
  /** When each wave breaks, and how strong it is. */
  const waves = [[2.4, 0.8], [7.1, 1], [12.3, 0.65]];
  const swell = (t: number, rise: number, fall: number, late: number) => {
    let sum = 0;
    // The ones before and after the loop too, so that its ends meet.
    for (const [at, power] of waves) {
      for (const turn of [-LENGTH, 0, LENGTH]) {
        const d = t - at - late - turn;
        sum += power * Math.exp(-((d / (d < 0 ? rise : fall)) ** 2));
      }
    }
    return sum;
  };
  if (under) return setPeak(seamless(k.mix(LENGTH + 1, [roar]), sr * LENGTH), 0.145);
  const raw = k.mix(LENGTH + 1, [(t) => roar(t) * (0.5 + 0.9 * swell(t, 1.5, 1.1, 0)) + wash(t) * 0.55 * swell(t, 0.5, 1.2, 0.2) + hiss(t) * 0.11 * swell(t, 0.4, 1.9, 0.7)]);
  return setPeak(seamless(raw, sr * LENGTH), 0.5);
}

/** Stereo impulse response for a narrow alley: a few hard slaps, then a short dark wash. */
export function renderImpulse(sr = DEFAULT_SAMPLE_RATE): [Float32Array, Float32Array] {
  const side = (seed: number, slaps: [number, number][]) => {
    const k = kit(sr, seed);
    return k.mix(0.8, [
      ...slaps.map(([at, gain]) => k.noise(at, 'lp', 3500, 0.7, 0.004, gain)),
      k.noise(0.02, 'lp', drop(3000, 700, 0.2), 0.6, 0.17, 0.16, 0.02),
    ]);
  };
  return [
    side(11, [[0.021, 0.9], [0.058, 0.55], [0.113, 0.35], [0.19, 0.2]]),
    side(12, [[0.029, 0.8], [0.047, 0.6], [0.097, 0.4], [0.165, 0.22]]),
  ];
}
