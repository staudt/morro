import { GRAPHICS, PRESETS, type Graphics, type Preset } from '../data/graphics';

/** Player preferences, saved in localStorage. Gameplay tuning lives in src/data instead. */
const DEFAULTS = {
  sensitivity: 1,
  adsSensitivity: 0.8,
  invertY: false,
  /** Horizontal field of view in degrees at 16:9. */
  fov: 100,
  volume: 0.8,
  /** Exposure of the picture. */
  brightness: 1,
  /** Camera shake, bob, tilt and FOV kick: 0 off, 1 full. */
  motion: 1,
  /** Hold to aim, sprint and crouch, or toggle. */
  toggleAds: false,
  toggleSprint: true,
  toggleCrouch: false,
  /** 'crisp' native resolution, 'pixel' about 400 lines. */
  look: 'crisp' as 'crisp' | 'pixel',
  /** Sets all rows of graphics at once. */
  quality: 'high' as Preset | 'custom',
  ...PRESETS.high,
  /** Was `showFps`, off by default. The new name keeps old saves from hiding the counter. */
  fpsCounter: true,
  /** Grey arcs pointing to sounds other people make. */
  soundRing: true,
};
export type Settings = typeof DEFAULTS;

const ROWS = Object.keys(GRAPHICS) as (keyof Graphics)[];

/** Settings from a save, which may be older than some of them. */
export function restore(saved: Partial<Settings>): Settings {
  const s = { ...DEFAULTS, ...saved };
  // Saves name the preset, so whoever plays on one gets it as it is now.
  if (s.quality !== 'custom') return Object.assign(s, PRESETS[s.quality] ?? PRESETS.high);
  for (const row of ROWS) if (!(s[row] in GRAPHICS[row])) s[row] = DEFAULTS[row] as never;
  return s;
}

/** Changes one setting, and those that hang on it. */
export function change<K extends keyof Settings>(s: Settings, key: K, value: Settings[K]) {
  s[key] = value;
  if (key === 'quality' && s.quality !== 'custom') Object.assign(s, PRESETS[s.quality]);
  if (key in GRAPHICS) s.quality = (Object.keys(PRESETS) as Preset[]).find((p) => ROWS.every((row) => PRESETS[p][row] === s[row])) ?? 'custom';
}

const KEY = 'morro.settings.v1';
function load(): Settings {
  try {
    return restore(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings: Settings = load();
const listeners = new Set<(s: Settings) => void>();

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  change(settings, key, value);
  publish();
}
function publish() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  for (const f of listeners) f(settings);
}
export function resetSettings() {
  Object.assign(settings, DEFAULTS);
  publish();
}
export function onSettings(f: (s: Settings) => void) {
  listeners.add(f);
  f(settings);
}
