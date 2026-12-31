import { expect, test } from 'vitest';
import { v3, type Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import { boxSolid, type ConvexSolid } from './convex';
import { CollisionWorld, newHit, TRACE_EPSILON } from './trace';

const HALF = v3(0.35, 0.875, 0.35);

/** Convex outline in x/z, counter-clockwise from above, extruded upwards. */
function prism(outline: [number, number][], y0: number, y1: number): ConvexSolid {
  const at = (i: number, y: number): Vec3 => v3(outline[i % outline.length][0], y, outline[i % outline.length][1]);
  const ids = outline.map((_, i) => i);
  return {
    surface: 'brick',
    faces: [
      { tex: '', points: ids.map((i) => at(i, y1)) },
      { tex: '', points: ids.map((i) => at(i, y0)).reverse() },
      ...ids.map((i) => ({ tex: '', points: [at(i, y0), at(i + 1, y0), at(i + 1, y1), at(i, y1)] })),
    ],
  };
}
function yawedBox(x: number, z: number, w: number, d: number, yaw: number, y0 = 0, y1 = 3): ConvexSolid {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const p = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c];
  return prism([p(-w / 2, d / 2), p(w / 2, d / 2), p(w / 2, -d / 2), p(-w / 2, -d / 2)], y0, y1);
}

test('a sweep stops a hair before a box and reports where and what', () => {
  const w = new CollisionWorld([boxSolid(v3(2, 0, -1), v3(3, 2, 1), 'x', 'metal')]);
  const h = w.sweep(v3(0, 1, 0), v3(10, 1, 0), HALF, newHit());
  expect(h).toMatchObject({ hit: true, solid: 0, surface: 'metal', startSolid: false, normal: { x: -1, y: 0, z: 0 } });
  expect(h.end.x).toBeCloseTo(2 - 0.35 - TRACE_EPSILON, 6);
  expect(w.overlaps(h.end, HALF)).toBe(false);
  expect(w.overlaps(v3(2, 1, 0), HALF)).toBe(true);
  expect(w.sweep(v3(0, 1, 2), v3(10, 1, 2), HALF, newHit())).toMatchObject({ hit: false, fraction: 1, solid: -1 });
});

test('a fast body does not tunnel through a thin wall', () => {
  const w = new CollisionWorld([yawedBox(0, 0, 0.1, 10, 0.4)]);
  const h = w.sweep(v3(-30, 1, 0.3), v3(30, 1, 0.2), HALF, newHit());
  expect(h.hit).toBe(true);
  expect(h.end.x).toBeLessThan(0);
});

test('box corners stop where a turned wall really is', () => {
  // 45 degree corner pointing at the body: without bevels the box would stop far from it, or poke in.
  const w = new CollisionWorld([yawedBox(0, 0, 2, 2, Math.PI / 4)]);
  const tip = Math.SQRT2;
  expect(w.sweep(v3(-5, 1, 0), v3(5, 1, 0), HALF, newHit()).end.x).toBeCloseTo(-tip - 0.35, 2);
  // Passing beside the corner by a centimetre is a miss.
  expect(w.sweep(v3(-5, 1, tip + 0.36), v3(5, 1, tip + 0.36), HALF, newHit()).hit).toBe(false);
});

test('flags: decoration is ignored, fences stop bodies but not bullets or sight', () => {
  const at = (x: number, o: Partial<ConvexSolid>) => ({ ...boxSolid(v3(x, 0, -1), v3(x + 0.1, 2, 1)), ...o });
  const w = new CollisionWorld([at(1, { collide: false }), at(3, { blocksShots: false }), at(5, {})]);
  const a = v3(0, 1, 0), b = v3(8, 1, 0);
  expect(w.sweep(a, b, HALF, newHit()).solid).toBe(1);
  expect(w.ray(a, b, newHit()).solid).toBe(2);
  expect(w.clear(a, v3(4, 1, 0))).toBe(true);
  expect(w.clear(a, b)).toBe(false);
});

test('a body inside a solid is told so and can leave the short way, not go deeper', () => {
  const w = new CollisionWorld([boxSolid(v3(-5, -1, -5), v3(5, 0, 5))]);
  const sunk = v3(0, HALF.y - 0.1, 0);
  expect(w.sweep(sunk, v3(0, 3, 0), HALF, newHit())).toMatchObject({ hit: false, startSolid: true });
  expect(w.sweep(sunk, v3(0, -3, 0), HALF, newHit())).toMatchObject({ hit: true, fraction: 0, startSolid: true });
  expect(w.unstick(sunk, HALF)).toBe(true);
  expect(sunk.y).toBeCloseTo(HALF.y, 2);
});

test('sweeps agree with brute-force sampling in a random world', () => {
  const rng = new Rng(7);
  const solids: ConvexSolid[] = [];
  for (let i = 0; i < 60; i++) {
    solids.push(yawedBox(rng.range(-8, 8), rng.range(-8, 8), rng.range(0.3, 3), rng.range(0.3, 3), rng.range(0, 3), rng.range(-3, 0), rng.range(0.2, 3)));
  }
  const w = new CollisionWorld(solids);
  const h = newHit();
  const p = v3();
  let hits = 0;
  for (let n = 0; n < 600; n++) {
    const a = v3(rng.range(-9, 9), rng.range(-3, 3), rng.range(-9, 9));
    const b = v3(rng.range(-9, 9), rng.range(-3, 3), rng.range(-9, 9));
    if (w.overlaps(a, HALF)) continue;
    w.sweep(a, b, HALF, h);
    expect(w.overlaps(h.end, HALF)).toBe(false);
    const at = (f: number) => {
      p.x = a.x + (b.x - a.x) * f;
      p.y = a.y + (b.y - a.y) * f;
      p.z = a.z + (b.z - a.z) * f;
      return w.overlaps(p, HALF);
    };
    for (let i = 0; i < 40; i++) expect(at((i / 40) * h.fraction)).toBe(false);
    if (!h.hit) continue;
    hits++;
    // Just past the stop, the path really is blocked.
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const into = -((b.x - a.x) * h.normal.x + (b.y - a.y) * h.normal.y + (b.z - a.z) * h.normal.z) / len;
    if (into > 0.2) expect(at(h.fraction + (0.0012 / into + 0.0005) / len)).toBe(true);
  }
  expect(hits).toBeGreaterThan(100);
});

test('something that moves is met where it is now, and the fixed world still counts', () => {
  const w = new CollisionWorld([boxSolid(v3(10, 0, -5), v3(11, 4, 5))]), pos = v3(4, 0, 0);
  w.movers.push({ shape: new CollisionWorld([boxSolid(v3(-1, 0, -1), v3(1, 2, 1), 'x', 'metal')]), pos });
  const a = v3(0, 1, 0), b = v3(20, 1, 0);
  let h = w.sweep(a, b, HALF, newHit());
  expect(h).toMatchObject({ hit: true, mover: 0, solid: -1, surface: 'metal', normal: { x: -1 } });
  expect(h.end.x).toBeCloseTo(3 - HALF.x, 2);
  expect(w.clear(a, v3(9, 1, 0))).toBe(false);
  expect(w.overlaps(v3(4, 1, 0), HALF)).toBe(true);
  const stuck = v3(4.8, 1, 0);
  expect(w.unstick(stuck, HALF)).toBe(true);
  expect(stuck.x).toBeGreaterThanOrEqual(5 + HALF.x);

  pos.z = 8;
  h = w.ray(a, b, newHit());
  expect(h).toMatchObject({ hit: true, mover: -1, solid: 0 });
  expect(h.end.x).toBeCloseTo(10, 2);
  expect(w.clear(a, v3(9, 1, 0))).toBe(true);
  expect(w.overlaps(v3(4, 1, 0), HALF)).toBe(false);
});
