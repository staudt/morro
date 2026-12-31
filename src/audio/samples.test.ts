import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BED_LOOPS, SAMPLE_BUDGET, SAMPLES } from '../data/samples';
import { SOUNDS } from '../data/sounds';
import { loudness, matchLoudness } from './samples';

const DIR = new URL('../../public/sounds/', import.meta.url);

describe('recorded sounds', () => {
  it('lists exactly the clips in public/sounds, within the budget', () => {
    const files = readdirSync(DIR);
    const listed = Object.entries(SAMPLES).flatMap(([name, n]) => Array.from({ length: n }, (_, i) => `${name}_${i}.mp3`))
      .concat(Object.keys(BED_LOOPS).map((name) => `bed_${name}.mp3`));
    expect(files.sort()).toEqual(listed.sort());
    expect(files.reduce((sum, f) => sum + statSync(new URL(f, DIR)).size, 0)).toBeLessThan(SAMPLE_BUDGET);
  });

  it('are told apart from the generated ones in docs/SOUNDS.md', () => {
    const doc = readFileSync(new URL('../../docs/SOUNDS.md', import.meta.url), 'utf8');
    const [recorded, generated] = doc.split('## Generated').map((part) => [...part.matchAll(/^\| `(\w+)`/gm)].map((m) => m[1]).sort());
    expect(recorded).toEqual(Object.keys(SAMPLES).sort());
    expect(generated).toEqual(SOUNDS.filter((n) => !(n in SAMPLES)).sort());
  });

  it('makes a clip as loud as the sound it replaces, but never clips it', () => {
    const wave = (level: number) => Float32Array.from({ length: 4000 }, (_, i) => level * Math.sin(i / 5));
    const quiet = wave(0.1), model = wave(0.4);
    matchLoudness(quiet, model, 8000);
    expect(loudness(quiet, 8000)).toBeCloseTo(loudness(model, 8000), 3);
    const spike = new Float32Array(4000);
    spike[10] = 0.5;
    matchLoudness(spike, model, 8000);
    expect(Math.max(...spike)).toBeCloseTo(1, 5);
  });
});
