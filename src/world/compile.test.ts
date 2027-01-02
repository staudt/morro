import { expect, test } from 'vitest';
import type { Vec3 } from '../core/math';
import { laje } from '../data/maps/laje';
import { compileMap } from './compile';
import type { ConvexSolid, Face } from './convex';
import type { Block, MapDef } from './mapFormat';

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const normal = (f: Face) => {
  const n = cross(sub(f.points[1], f.points[0]), sub(f.points[2], f.points[0]));
  const l = Math.hypot(n.x, n.y, n.z);
  return { x: n.x / l, y: n.y / l, z: n.z / l };
};
const inside = (s: ConvexSolid, p: Vec3, eps = 1e-4) => s.faces.every((f) => dot(normal(f), sub(p, f.points[0])) < -eps);

const map = (blocks: Block[], extra: Partial<MapDef> = {}): MapDef => ({
  version: 1, name: 't', sky: 'favela_sky', ambient: { sky: '#fff', ground: '#000', intensity: 1 },
  sun: { color: '#fff', intensity: 1, dir: [0, -1, 0] }, fog: { color: '#000', near: 1, far: 2 },
  blocks, entities: [{ type: 'player_start', at: [0, 0, 0] }], ...extra,
});

/** Signed volume from the faces: positive when they all wind outward. */
function volume(s: ConvexSolid) {
  let v = 0;
  for (const f of s.faces) {
    for (let i = 1; i + 1 < f.points.length; i++) v += dot(f.points[0], cross(f.points[i], f.points[i + 1])) / 6;
  }
  return v;
}

/** Planar, convex, outward and closed. */
function checkSolid(s: ConvexSolid) {
  const edges = new Map<string, number>();
  const key = (p: Vec3) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
  const all = s.faces.flatMap((f) => f.points);
  for (const f of s.faces) {
    const n = normal(f);
    for (const p of f.points) expect(Math.abs(dot(n, sub(p, f.points[0])))).toBeLessThan(1e-4);
    for (const p of all) expect(dot(n, sub(p, f.points[0]))).toBeLessThan(1e-4);
    f.points.forEach((p, i) => {
      const e = `${key(p)}>${key(f.points[(i + 1) % f.points.length])}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    });
  }
  for (const [e, count] of edges) {
    expect(count).toBe(1);
    expect(edges.get(e.split('>').reverse().join('>'))).toBe(1);
  }
  expect(volume(s)).toBeGreaterThan(0);
}

test('every shape compiles to closed, outward, convex solids', () => {
  const at: [number, number, number] = [1, 0, 2];
  const out = compileMap(map([
    { shape: 'box', at, size: [2, 1, 3], yaw: 30 },
    { shape: 'ramp', at, size: [2, 1, 3], yaw: 105 },
    { shape: 'cylinder', at, size: [2, 1, 3], sides: 7, yaw: 20, taper: 0.4 },
    { shape: 'cylinder', at, size: [2, 1, 3], sides: 6, taper: 0 },
    { shape: 'stairs', at, size: [2, 1, 1], steps: 4, yaw: -90 },
    { shape: 'wall', at, size: [6, 3, 0.25], yaw: 45, openings: [{ x: 1, y: 0, w: 1.25, h: 2.25 }] },
    { shape: 'cylinder', at, size: [2, 2, 1.5] },
    { shape: 'prism', at, height: 2, points: [[0, 0], [2, 0], [1, 2]] },
    { shape: 'prism', at, height: 2, points: [[0, 0], [1, 2], [2, 0]] },
  ]));
  expect(out.errors).toEqual([]);
  out.solids.forEach(checkSolid);
});

test('wall openings remove exactly their volume', () => {
  const out = compileMap(map([{
    shape: 'wall', at: [0, 0, 0], size: [8, 3, 0.5],
    openings: [{ x: 1, y: 0, w: 1.25, h: 2.25 }, { x: 4, y: 1, w: 2, h: 1 }, { x: 4, y: 2.25, w: 2, h: 0.5 }],
  }]));
  expect(out.errors).toEqual([]);
  out.solids.forEach(checkSolid);
  const total = out.solids.reduce((v, s) => v + volume(s), 0);
  expect(total).toBeCloseTo((8 * 3 - 1.25 * 2.25 - 2 - 1) * 0.5, 6);
});

test('yaw turns counter-clockwise and prefabs compose it', () => {
  const out = compileMap(map(
    [{ shape: 'prefab', name: 'outer', at: [10, 1, 0], yaw: 90 }],
    {
      prefabs: {
        outer: [{ shape: 'prefab', name: 'inner', at: [2, 0, 0], yaw: 90 }],
        inner: [{ shape: 'box', at: [3, 0, 0], size: [1, 1, 1] }],
      },
    },
  ));
  expect(out.errors).toEqual([]);
  const pts = out.solids[0].faces.flatMap((f) => f.points);
  const centre = (k: 'x' | 'y' | 'z') => (Math.min(...pts.map((p) => p[k])) + Math.max(...pts.map((p) => p[k]))) / 2;
  // outer turns +X to -Z, so inner sits at (10, 1, -2); inner's own +X is turned 180, to -X.
  expect([centre('x'), centre('y'), centre('z')]).toEqual([7, 1.5, -2]);
});

test('bad blocks are reported with their index or note', () => {
  const out = compileMap(map(
    [
      { shape: 'box', at: [0, 0, 0], size: [0, 1, 1] },
      { shape: 'box', at: [0, 0, 0], size: [1, 1, 1], tex: 'nope', note: 'shed' },
      { shape: 'prism', at: [0, 0, 0], height: 1, points: [[0, 0], [2, 0], [1, 0.5], [1, 2]] },
      { shape: 'wall', at: [0, 0, 0], size: [4, 3, 0.25], openings: [{ x: 3.5, y: 0, w: 1, h: 2 }] },
      { shape: 'wall', at: [0, 0, 0], size: [4, 3, 0.25], openings: [{ x: 1, y: 0, w: 1, h: 2 }, { x: 1.5, y: 1, w: 1, h: 1 }] },
      { shape: 'prefab', name: 'loop', at: [0, 0, 0] },
    ],
    { prefabs: { loop: [{ shape: 'prefab', name: 'loop', at: [0, 0, 0] }] }, entities: [] },
  ));
  expect(out.solids).toEqual([]);
  expect(out.errors).toHaveLength(7);
  expect(out.errors[1]).toContain('block 1 (shed)');
  expect(out.errors[5]).toContain('cycle');
  expect(out.errors[6]).toContain('player_start');
});

test('laje compiles and everything in it stands in free space', () => {
  const out = compileMap(laje);
  expect(out.errors).toEqual([]);
  const solids = out.solids.filter((s) => s.collide !== false);
  const boxes = solids.map((s) => {
    const pts = s.faces.flatMap((f) => f.points);
    const range = (k: 'x' | 'y' | 'z') => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))];
    return { s, x: range('x'), y: range('y'), z: range('z') };
  });
  const filled = (p: Vec3) => boxes.some((b) => p.x > b.x[0] && p.x < b.x[1] && p.y > b.y[0] && p.y < b.y[1]
    && p.z > b.z[0] && p.z < b.z[1] && inside(b.s, p, 0));

  for (const e of out.entities) {
    const [x, y, z] = e.at;
    if (e.type === 'light') {
      expect(filled({ x, y, z }), `light at ${e.at}`).toBe(false);
      continue;
    }
    // A body 0.6 wide and 1.8 tall, along the whole of its travel.
    const travel = e.type === 'target' ? (e.travel ?? 0) : 0;
    for (let t = 0; t <= travel; t += 0.25) {
      for (const dx of [-0.3, 0, 0.3]) {
        for (const dz of [-0.3, 0, 0.3]) {
          for (let h = 0.05; h < 1.85; h += 0.25) expect(filled({ x: x + t + dx, y: y + h, z: z + dz }), `${e.type} at ${e.at}`).toBe(false);
        }
      }
    }
    expect(filled({ x, y: y - 0.05, z }), `ground under ${e.type} at ${e.at}`).toBe(true);
  }
});

/** Convex polygon a clipped to the edges of b (same plane, normal n). */
function overlap(a: Vec3[], b: Vec3[], n: Vec3) {
  let poly = a;
  b.forEach((p, i) => {
    const inward = cross(n, sub(b[(i + 1) % b.length], p));
    const next: Vec3[] = [];
    poly.forEach((q, j) => {
      const r = poly[(j + 1) % poly.length];
      const dq = dot(inward, sub(q, p));
      const dr = dot(inward, sub(r, p));
      if (dq >= 0) next.push(q);
      if (dq * dr < 0) {
        const t = dq / (dq - dr);
        next.push({ x: q.x + (r.x - q.x) * t, y: q.y + (r.y - q.y) * t, z: q.z + (r.z - q.z) * t });
      }
    });
    poly = next;
  });
  return poly;
}

test('laje has no coplanar faces fighting for the same pixels', () => {
  const { solids } = compileMap(laje);
  const planes = new Map<string, { f: Face; s: number; n: Vec3 }[]>();
  solids.forEach((s, i) => {
    for (const f of s.faces) {
      const n = normal(f);
      const k = [n.x, n.y, n.z, dot(n, f.points[0])].map((v) => Math.round(v * 1000) + 0).join();
      (planes.get(k) ?? planes.set(k, []).get(k)!).push({ f, s: i, n });
    }
  });
  const fights: string[] = [];
  for (const list of planes.values()) {
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
      if (a.s === b.s || a.f.tex === b.f.tex) return;
      const poly = overlap(a.f.points, b.f.points, a.n);
      if (poly.length < 3) return;
      const c = poly.reduce((m, p) => ({ x: m.x + p.x / poly.length, y: m.y + p.y / poly.length, z: m.z + p.z / poly.length }), { x: 0, y: 0, z: 0 });
      // Buried overlaps are never seen: look for a spot with open air in front of it.
      const seen = [c, ...poly.map((p) => ({ x: (p.x + c.x * 0.1) / 1.1, y: (p.y + c.y * 0.1) / 1.1, z: (p.z + c.z * 0.1) / 1.1 }))]
        .some((p, _, all) => {
          const q = { x: p.x + a.n.x * 0.002, y: p.y + a.n.y * 0.002, z: p.z + a.n.z * 0.002 };
          const area = Math.hypot(...Object.values(cross(sub(all[1], c), sub(all[2], c))));
          return area > 1e-4 && q.y > 0 && !solids.some((s) => inside(s, q, 0));
        });
      if (seen) fights.push(`${a.f.tex} / ${b.f.tex} at ${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)} n ${[a.n.x, a.n.y, a.n.z].map(Math.round)}`);
    }));
  }
  expect(fights).toEqual([]);
});

test('a cylinder lying down is closed, faces outward, rests on its floor, and its far end is narrowed and lifted', () => {
  for (const taper of [1, 0.5, 0]) {
    const { solids: [s] } = compileMap(map([{ shape: 'cylinder', at: [5, 1, -3], yaw: 30, size: [6, 2, 2], sides: 8, lying: true, taper, rise: 0.5, tex: 'concrete' }]));
    checkSolid(s);
    expect(volume(s)).toBeGreaterThan(0);
    const heights = s.faces.flatMap((f) => f.points).map((p) => p.y);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(1);
    expect(Math.min(...heights)).toBeLessThan(1.1);
    // Yaw 30 swings the +x end towards -z.
    const far = s.faces.flatMap((f) => f.points).filter((p) => p.x > 5), middle = far.reduce((n, p) => n + p.y, 0) / far.length;
    expect(middle).toBeCloseTo(2.5);
  }
});
