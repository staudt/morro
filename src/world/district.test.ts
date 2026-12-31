import { expect, test } from 'vitest';
import { v3 } from '../core/math';
import { MAPS } from '../data/maps';
import { compileMap } from './compile';
import { FlowField, NavGrid } from './nav';
import { CollisionWorld } from './trace';

// Path grids of the whole district are the slowest thing the tests build. Bruisers need one of their own, which is in
// districtGiant.test.ts because files run side by side. The time limits are only there to catch a hang on a slow machine.
test('everything in the district can be walked to from every start', () => {
  const map = compileMap(MAPS.sereno);
  expect(map.errors).toEqual([]);
  const world = new CollisionWorld(map.solids);
  const field = new FlowField(new NavGrid(world));
  const lost: string[] = [];
  const check = (what: string, x: number, y: number, z: number) => { if (field.distance(v3(x, y, z)) === Infinity) lost.push(`${what} ${x},${y},${z}`); };
  const [start] = map.entities.filter((e) => e.type === 'player_start');
  field.setGoal(v3(...start.at));
  field.finish();
  for (const e of map.entities) {
    if (e.type === 'light') continue;
    // Whoever searches a container stands in front of it.
    const yaw = ((('yaw' in e && e.yaw) || 0) * Math.PI) / 180, ahead = e.type === 'container' ? 0.8 : 0;
    check(e.type, e.at[0] - Math.sin(yaw) * ahead, e.at[1], e.at[2] - Math.cos(yaw) * ahead);
  }
  // The platforms of the cable car, up their stairs.
  for (const { at: [x, y, z], deck } of map.cableway!.def.stations) check('station', x, y + deck, z);
  expect(lost).toEqual([]);
  // The path grid is coarser than a body, so it misses someone standing half inside a wall. A lamp in a wall lights nothing.
  // Downtown only: its ground is flat, while a box on the forest's slopes always cuts into the hill.
  const stuck = map.entities.filter(({ type, at: [x, y, z] }) => z > 49 && (type === 'light'
    ? world.overlaps(v3(x, y, z), v3(0.03, 0.03, 0.03))
    : type !== 'container' && world.overlaps(v3(x, y + 0.92, z), v3(0.3, 0.9, 0.3))));
  expect(stuck.map((e) => `${e.type} ${e.at}`)).toEqual([]);
}, 20_000);
