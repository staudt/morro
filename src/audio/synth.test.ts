import { describe, expect, it } from 'vitest';
import { SOUNDS } from '../data/sounds';
import { renderForest, renderHeartbeat, renderSound, variantCount } from './synth';

// A low rate keeps this fast; the checks do not depend on it.
const SR = 22050;

describe('synth', () => {
  it('renders every sound finite, in range, centred, short and ending in silence', () => {
    for (const name of SOUNDS) {
      const d = renderSound(name, 0, SR);
      let peak = 0;
      let sum = 0;
      let finite = true;
      for (const s of d) {
        finite &&= Number.isFinite(s);
        peak = Math.max(peak, Math.abs(s));
        sum += s;
      }
      expect(finite, name).toBe(true);
      expect(peak, name).toBeGreaterThanOrEqual(0.05);
      expect(peak, name).toBeLessThanOrEqual(1);
      expect(Math.abs(sum / d.length), name).toBeLessThan(0.01);
      expect(Math.abs(d[d.length - 1]), name).toBeLessThan(0.001);
      expect(d.length / SR, name).toBeGreaterThan(0.02);
      expect(d.length / SR, name).toBeLessThan(3);
    }
  });

  it('renders a heartbeat that ends in silence', () => {
    const d = renderHeartbeat(SR);
    expect(d.every((s) => Math.abs(s) <= 1)).toBe(true);
    expect(Math.abs(d[d.length - 1])).toBeLessThan(0.001);
  });

  it('renders a forest that loops without a jump', () => {
    const d = renderForest(8000);
    expect(d.every((s) => Math.abs(s) <= 0.5001)).toBe(true);
    expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThan(0.2);
  });

  it('is deterministic and gives repeated sounds variations', () => {
    expect(renderSound('smg_fire', 1, SR)).toEqual(renderSound('smg_fire', 1, SR));
    for (const name of ['revolver_fire', 'shotgun_fire', 'smg_fire', 'rifle_fire', 'footstep', 'sprint_step', 'impact_flesh'] as const) {
      expect(variantCount(name), name).toBeGreaterThanOrEqual(3);
      expect(renderSound(name, 0, SR), name).not.toEqual(renderSound(name, 1, SR));
    }
  });
});
