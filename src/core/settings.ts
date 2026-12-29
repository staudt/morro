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
  quality: 'high' as 'low' | 'medium' | 'high',
  /** Was `showFps`, off by default. The new name keeps old saves from hiding the counter. */
  fpsCounter: true,
  /** Grey arcs pointing to sounds other people make. */
  soundRing: true,
};
export type Settings = typeof DEFAULTS;

const KEY = 'morro.settings.v1';
function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings: Settings = load();
const listeners = new Set<(s: Settings) => void>();

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  settings[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  for (const f of listeners) f(settings);
}
export function resetSettings() {
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) setSetting(k, DEFAULTS[k] as never);
}
export function onSettings(f: (s: Settings) => void) {
  listeners.add(f);
  f(settings);
}
