import { BED_LOOPS, SAMPLES } from '../data/samples';
import type { SoundName } from '../data/sounds';

/** Seconds over which loudness is compared: about what the ear takes in at once. */
const WINDOW = 0.05;

/** The level of the loudest moment, as RMS. */
export function loudness(d: Float32Array, rate: number): number {
  const win = Math.min(d.length, Math.round(rate * WINDOW));
  let sum = 0, most = 0;
  for (let i = 0; i < d.length; i++) {
    sum += d[i] ** 2 - (i >= win ? d[i - win] ** 2 : 0);
    if (sum > most) most = sum;
  }
  return Math.sqrt(most / (win || 1));
}

/** Makes a clip as loud as the generated sound, times `trim`, without letting its peak pass full scale. */
export function matchLoudness(d: Float32Array, model: Float32Array, rate: number, trim = 1): void {
  let peak = 0;
  for (const s of d) peak = Math.max(peak, Math.abs(s));
  const now = loudness(d, rate);
  if (!now) return;
  const gain = Math.min((loudness(model, rate) / now) * trim, 1 / peak);
  for (let i = 0; i < d.length; i++) d[i] *= gain;
}

export type Clips = Map<SoundName, Promise<ArrayBuffer[] | null>>;

async function load(url: string): Promise<ArrayBuffer> {
  const answer = await fetch(url, { priority: 'low' });
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return answer.arrayBuffer();
}

const missing = (e: unknown) => {
  console.warn('No recording, using the generated sound:', e);
  return null;
};

export type LoopName = keyof typeof BED_LOOPS;
/** The recorded parts of the background, or null where the game has to do without. */
export function fetchLoops(base: string): Record<LoopName, Promise<ArrayBuffer | null>> {
  const get = (name: LoopName) => load(`${base}sounds/bed_${name}.mp3`).catch(missing);
  return { sea: get('sea'), forest: get('forest') };
}

/** Starts loading every clip, behind whatever the page needs more. null for a sound that lacks one: it stays generated. */
export function fetchClips(base: string): Clips {
  const clips: Clips = new Map();
  for (const [name, count] of Object.entries(SAMPLES) as [SoundName, number][]) {
    const files = Array.from({ length: count }, (_, i) => load(`${base}sounds/${name}_${i}.mp3`));
    clips.set(name, Promise.all(files).catch(missing));
  }
  return clips;
}
