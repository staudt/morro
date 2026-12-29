import { describe, expect, test } from 'vitest';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { GROWTH } from '../data/flora';
import { MAPS } from '../data/maps';
import { MOVEMENT } from '../data/movement';
import { Sim } from '../sim/sim';
import { compileMap } from './compile';
import type { ForestDef } from './mapFormat';
import { plantForest, species, type Plant } from './scatter';
import { curve, Ground } from './terrain';
import { CollisionWorld, newHit } from './trace';
import { Undergrowth } from './undergrowth';

const def = MAPS.sereno.forest!;
const map = compileMap(MAPS.sereno);
const { ground, plants } = map.forest!;
const start = map.entities.filter((e) => e.type === 'player_start')[2];
const sim = new Sim(new CollisionWorld(map.solids), [start]);
const girth = (p: Plant) => {
  const { solid } = species(p.kind);
  return solid && 'post' in solid ? solid.post[0] * p.scale : 0;
};

describe('forest', () => {
  test('grows the same every time', () => {
    const small: ForestDef = { ...def, x: [-21, 21], z: [-102, -60], placed: [] };
    const grown = plantForest(new Ground(small));
    expect(grown.length).toBeGreaterThan(300);
    expect(plantForest(new Ground(small))).toEqual(grown);
  });

  test('keeps trails free, and a way through between trunks', () => {
    // The giant tree stands in its clearing on purpose.
    const posts = plants.filter((p) => girth(p) > 0).slice(def.placed!.length);
    expect(posts.length).toBeGreaterThan(1000);
    expect(posts.filter((p) => ground.offTrail(p.pos.x, p.pos.z) < girth(p) - 0.05)).toEqual([]);
    let closest = Infinity;
    posts.forEach((a, i) => {
      for (let j = 0; j < i; j++) {
        const b = posts[j], dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
        if (dx * dx + dz * dz < 36) closest = Math.min(closest, Math.hypot(dx, dz) - girth(a) - girth(b));
      }
    });
    expect(closest).toBeGreaterThanOrEqual(GROWTH.gap - 1e-9);
  });

  test('nothing grows through what is built', () => {
    const solids = map.solids.filter((s) => !s.terrain && s.collide !== false && s.blocksShots !== false);
    const world = new CollisionWorld(solids.slice(0, solids.length - plants.filter((p) => species(p.kind).solid).length));
    const inside = plants.filter(({ pos: { x, y, z } }) => world.ray(v3(x, y + 0.9, z), v3(x, y + 1, z), newHit()).startSolid);
    expect(inside).toEqual([]);
  });

  test('bodies stand on the ground that is drawn', () => {
    const open = new CollisionWorld(ground.solids()), hit = newHit(), [x0, x1] = def.x, [z0, z1] = def.z;
    for (let i = 0; i < 200; i++) {
      const x = x0 + 1 + ((i * 7.3137) % (x1 - x0 - 2)), z = z0 + 1 + ((i * 3.7719) % (z1 - z0 - 2)), y = ground.height(x, z);
      // A trace stops a millimetre short.
      expect(open.ray(v3(x, y + 1, z), v3(x, y - 1, z), hit).fraction).toBeCloseTo(0.5, 2);
      // Nobody falls through the seam between two triangles.
      const seam = x0 + def.cell * Math.round((x - x0) / def.cell);
      expect(open.sweep(v3(seam, y + 5, z), v3(seam, y - 5, z), v3(0.3, 0.9, 0.3), hit).hit).toBe(true);
    }
  });

  test('the ground meets the hilltop without a step', () => {
    for (let x = -36; x <= 36; x++) expect(ground.height(x, -38)).toBeCloseTo(12, 6);
  });

  test('nobody gets to its edge', () => {
    const p = v3();
    for (let i = 0; i < sim.nav.size; i++) {
      sim.nav.position(i, p);
      if (Math.abs(p.x) > 72 || p.z < -182) throw new Error(`stands at ${p.x} ${p.y} ${p.z}`);
    }
  });

  test('running down the main trail into the favela never snags', () => {
    const input = emptyInput(), line = curve(def.trails[0].points).filter(([, z]) => z < -30);
    let at = 0, slow = 0;
    for (let i = 0; i < 120 * 90 && at < line.length; i++) {
      const { pos } = sim.player, [x, z] = line[at];
      if (Math.hypot(x - pos.x, z - pos.z) < 1.2) { at++; continue; }
      input.yaw = Math.atan2(-(x - pos.x), -(z - pos.z));
      input.moveY = 1;
      sim.step(input);
      if (i > 120 && sim.player.speed < 2.5) slow++;
    }
    expect(at).toBe(line.length);
    expect(slow).toBeLessThan(12);
  });
});

describe('undergrowth', () => {
  const air = { fog: { color: '#000000', near: 1, far: 40 }, ambient: 1 };
  const flat = new Ground({
    seed: 1, x: [-30, 30], z: [-30, 30], cell: 3, heights: [[0, 0, 0]], hills: 0, trails: [], clearings: [], air: { open: air, deep: air },
    stream: { points: [[-30, 20], [30, 20]], width: 4, depth: 1 },
  });
  const plant = (kind: Plant['kind'], x: number, z: number): Plant =>
    ({ kind, shape: species(kind).shapes[0], pos: v3(x, 0, z), yaw: 0, scale: 1, leanX: 0, leanZ: 0 });
  const eye = v3(0, 1.62, 0);

  test('ferns hide whoever crouches in them, thickets whoever stands', () => {
    const ferns = new Undergrowth(flat, [0, 1, 2].map((i) => plant('fern', 0, -9 - i)));
    expect(ferns.clear(eye, v3(0, 0.95, -11))).toBe(false);
    expect(ferns.clear(eye, v3(0, 1.62, -11))).toBe(true);
    const thicket = new Undergrowth(flat, [plant('thicket', 0, -10)]);
    expect(thicket.clear(eye, v3(0, 1.62, -10.8))).toBe(false);
  });

  test('hides nobody from up close, and blinds nobody inside a bush', () => {
    const grown = new Undergrowth(flat, [plant('thicket', 0, -2), plant('thicket', 0, -20)]);
    expect(grown.clear(eye, v3(0, 1.62, -3.5))).toBe(true);
    expect(grown.clear(v3(0, 1.62, -20), v3(0, 1.62, -8))).toBe(true);
  });

  test('nobody sees through the mist', () => {
    const bare = new Undergrowth(flat, []);
    expect(bare.clear(eye, v3(0, 1.62, -25))).toBe(true);
    expect(bare.clear(v3(0, 1.62, 25), v3(0, 1.62, -14))).toBe(false);
  });

  test('gives away whoever walks through it or wades', () => {
    const grown = new Undergrowth(flat, [plant('fern', 0, -10)]);
    expect([v3(0, 0, -10), v3(5, 0, -10), v3(0, flat.height(0, 20), 20)].map((p) => grown.step(p))).toEqual(['rustle', 'step_earth', 'splash']);
    expect(grown.step(v3(0, 3, -10))).toBeNull();
    // Walking stays quieter than sprinting even so.
    expect(MOVEMENT.noise.walk * grown.loud(v3(0, 0, -10))).toBeLessThan(MOVEMENT.noise.sprint);
    expect(grown.loud(v3(0, 0, -10))).toBeGreaterThan(1);
  });
});
