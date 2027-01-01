import { expect, test } from 'vitest';
import { v3 } from '../core/math';
import { WADE } from '../data/sea';
import { MAPS } from '../data/maps';
import { compileMap } from './compile';
import { FlowField, NavGrid } from './nav';
import { CollisionWorld, newHit } from './trace';

test('everything on the beach and in the town can be walked to, nobody stands in a wall, and the sea stops everybody waist deep', () => {
  const map = compileMap(MAPS.rio);
  expect(map.errors).toEqual([]);
  const world = new CollisionWorld(map.solids), sea = map.sea!;
  const field = new FlowField(new NavGrid(world));
  const starts = map.entities.filter((e) => e.type === 'player_start');
  field.setGoal(v3(...starts[0].at));
  field.finish();
  const lost = map.entities.filter((e) => {
    if (e.type === 'light') return false;
    // Whoever searches a container stands in front of it.
    const yaw = ((('yaw' in e && e.yaw) || 0) * Math.PI) / 180, ahead = e.type === 'container' ? 0.8 : 0;
    return field.distance(v3(e.at[0] - Math.sin(yaw) * ahead, e.at[1], e.at[2] - Math.cos(yaw) * ahead)) === Infinity;
  });
  expect(lost.map((e) => `${e.type} ${e.at}`)).toEqual([]);
  const stuck = map.entities.filter(({ type, at: [x, y, z] }) => (type === 'light'
    ? world.overlaps(v3(x, y, z), v3(0.03, 0.03, 0.03))
    : type !== 'container' && world.overlaps(v3(x, y + 0.92, z), v3(0.3, 0.9, 0.3))));
  expect(stuck.map((e) => `${e.type} ${e.at}`)).toEqual([]);

  // Whoever falls into the harbour can get out again.
  for (const x of [135, 166, 196]) expect(field.distance(v3(x, sea.y - WADE.deep, 206))).toBeLessThan(Infinity);

  // Straight out to sea from the open beach: as deep as `deep` says, and no farther.
  const hit = newHit(), half = v3(0.3, 0.9, 0.3);
  for (const x of [-210, -165, -80, 0, 30, 100]) {
    let z = sea.shore, feet = sea.y;
    for (; z < sea.shore + 30; z += 0.25) {
      if (world.overlaps(v3(x, sea.y + 1.5, z), half)) break;
      world.sweep(v3(x, sea.y + 1.5, z), v3(x, sea.y - 3, z), half, hit);
      feet = sea.y + 1.5 - 4.5 * hit.fraction - half.y;
    }
    expect(z).toBeLessThan(sea.shore + 20);
    expect(sea.y - feet).toBeGreaterThan(WADE.deep * 0.8);
    expect(sea.y - feet).toBeLessThan(WADE.deep * 1.35);
  }
}, 20_000);
