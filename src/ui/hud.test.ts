import { describe, expect, it } from 'vitest';
import { v3 } from '../core/math';
import { damageAngle } from './hud';

describe('damageAngle', () => {
  it('is clockwise from the view direction, with yaw growing to the left', () => {
    const at = v3(5, 0, 5);
    const east = v3(8, 1, 5);
    expect(damageAngle(at, 0, v3(5, 0, 2))).toBeCloseTo(0);
    expect(damageAngle(at, 0, east)).toBeCloseTo(Math.PI / 2);
    expect(damageAngle(at, Math.PI / 2, east)).toBeCloseTo(-Math.PI);
    expect(damageAngle(at, -Math.PI / 2, east)).toBeCloseTo(0);
  });
});
