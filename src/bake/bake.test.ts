import { expect, test } from 'vitest';
import { pack, unpack } from '../core/pack';
import { NavGrid } from '../world/nav';
import { CollisionWorld } from '../world/trace';
import { compileNamed, prepare, type Prepared } from './bake';
import { shapeMap } from '../render/mapMesh';

// The practice arena is enough: every map goes the same way, and this one is quick.
const map = compileNamed('laje');
const ready = unpack<Prepared>(pack(prepare(map)).buffer);

test('a prepared path grid is the same as one worked out on the spot', () => {
  const world = new CollisionWorld(map.solids);
  const { world: _, ...fresh } = new NavGrid(world), { world: __, ...back } = new NavGrid(world, undefined, undefined, ready.man);
  // Only needed while a grid is worked out.
  for (const g of [fresh, back] as unknown as { built: unknown; hit: unknown; a: unknown; b: unknown; half: unknown }[]) g.built = g.hit = g.a = g.b = g.half = null;
  expect(back).toEqual(fresh);
});

test('joining corners changes no triangle', () => {
  /** Every triangle's corners in order, with all that belongs to them. */
  const corners = ({ meshes }: Prepared['shape']) => meshes.map((m) => Array.from(m.index, (i) =>
    [...m.position.slice(i * 3, i * 3 + 3), ...m.normal.slice(i * 3, i * 3 + 3), ...m.uv.slice(i * 2, i * 2 + 2), m.light[i]].join()));
  const fresh = shapeMap(map.solids);
  expect(corners(ready.shape)).toEqual(corners(fresh));
  const count = (s: Prepared['shape']) => s.meshes.reduce((n, m) => n + m.light.length, 0);
  expect(count(ready.shape)).toBeLessThan(count(fresh) * 0.7);
});
