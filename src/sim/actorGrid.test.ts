import { expect, test } from 'vitest';
import { Rng } from '../core/rng';
import { ActorGrid } from './actorGrid';

test('finds the same pairs as comparing everybody, in the same order', () => {
  const rng = new Rng(3), grid = new ActorGrid();
  for (const count of [0, 1, 30, 300]) {
    // Around zero and close together, so that squares, their borders and negative ones all matter.
    const list = Array.from({ length: count }, () => ({ pos: { x: rng.range(-40, 40), z: rng.range(-40, 40) } }));
    grid.fill(list);
    list.forEach((a, i) => {
      const near = list.flatMap((b, j) => (j > i && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) <= 7.9 ? [j] : []));
      expect([...grid.found.subarray(0, grid.after(i, 7.9))]).toEqual(near);
    });
  }
});
