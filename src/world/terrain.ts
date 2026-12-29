import { clamp, lerp, smooth, type Vec3 } from '../core/math';
import { hash3 } from '../core/rng';
import { GROWTH } from '../data/flora';
import type { ConvexSolid, Face } from './convex';
import type { ForestDef } from './mapFormat';

type P2 = readonly [x: number, z: number];

/** Metres over which the ground beside a trail and a stream runs into the hills. */
const TRAIL_BLEND = 3.5;
const BANK_BLEND = 3.4;
/** How full the stream's bed is. */
const FULL = 0.32;
/** How far each piece of ground goes down. Never seen, but nothing may fall through. */
const THICK = 2;
/** Distances to trails and the stream are only known this far. Farther away nothing depends on them. */
const FARTHEST = 20;
/** At the seam to another map the ground is level for this many metres. */
const LEVEL = 5;

/** Points about a metre apart on a smooth curve through the given ones (Catmull-Rom). */
export function curve(points: readonly P2[], every = 1): P2[] {
  const out: P2[] = [];
  const at = (i: number) => points[clamp(i, 0, points.length - 1)];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / every));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const mix = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
      out.push([mix(0), mix(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Smooth random hills, -1..1. */
function rolling(x: number, z: number, size: number, seed: number): number {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v);
  const fu = smooth(u - i), fv = smooth(v - j);
  const h = (a: number, b: number) => hash3(i + a, 0, j + b, seed) * 2 - 1;
  return lerp(lerp(h(0, 0), h(1, 0), fu), lerp(h(0, 1), h(1, 1), fu), fv);
}

interface Near { dist: number; x: number; z: number }

/** The ground of a forest: a grid of triangles. Bodies walk on exactly the triangles that are drawn. */
export class Ground {
  readonly nx: number;
  readonly nz: number;
  readonly stream: P2[];
  private readonly trails: { line: P2[]; half: number }[];
  private readonly y: Float64Array;
  private readonly near: Near = { dist: 0, x: 0, z: 0 };
  /** Metres to trails and stream, measured once per square metre, because planting asks hundreds of thousands of times. */
  private readonly trailMap: Float32Array;
  private readonly streamMap: Float32Array;
  private readonly mapW: number;
  private readonly mapH: number;

  constructor(readonly def: ForestDef) {
    const { x, z, cell } = def;
    this.nx = Math.round((x[1] - x[0]) / cell);
    this.nz = Math.round((z[1] - z[0]) / cell);
    this.trails = def.trails.map((t) => ({ line: curve(t.points), half: t.width / 2 }));
    this.stream = def.stream ? curve(def.stream.points) : [];
    this.y = new Float64Array((this.nx + 1) * (this.nz + 1));
    for (let j = 0; j <= this.nz; j++) for (let i = 0; i <= this.nx; i++) this.y[this.index(i, j)] = this.shape(x[0] + i * cell, z[0] + j * cell);
    this.mapW = Math.ceil(x[1] - x[0]) + 1;
    this.mapH = Math.ceil(z[1] - z[0]) + 1;
    this.trailMap = this.measure([...this.trails, ...def.clearings.map(([cx, cz, r]) => ({ line: [[cx, cz]] as P2[], half: r }))]);
    this.streamMap = this.measure(def.stream ? [{ line: this.stream, half: def.stream.width / 2 }] : []);
  }

  private index(i: number, j: number) { return j * (this.nx + 1) + i; }

  /** Squares are cut along alternating diagonals, or all the slopes would lean one way. */
  private turned(i: number, j: number) { return (i + j) % 2 === 1; }

  private nearest(line: readonly P2[], x: number, z: number): Near {
    const { near } = this;
    let best = Infinity;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i], dx = line[i + 1][0] - ax, dz = line[i + 1][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const px = ax + dx * t, pz = az + dz * t, d = (x - px) ** 2 + (z - pz) ** 2;
      if (d >= best) continue;
      best = d;
      near.x = px;
      near.z = pz;
    }
    near.dist = Math.sqrt(best);
    return near;
  }

  /** The lie of the land between the map's own heights. */
  private lie(x: number, z: number): number {
    let sum = 0, weight = 0;
    for (const [hx, hz, hy] of this.def.heights) {
      const w = 1 / ((x - hx) ** 2 + (z - hz) ** 2 + 4) ** 1.5;
      sum += hy * w;
      weight += w;
    }
    return weight ? sum / weight : 0;
  }

  private shape(x: number, z: number): number {
    const { hills, seed, stream, rim, join } = this.def;
    let y = this.lie(x, z) + hills * (rolling(x, z, 17, seed) * 0.75 + rolling(x, z, 7, seed + 1) * 0.25);
    for (const { line, half } of this.trails) {
      const n = this.nearest(line, x, z);
      const flat = 1 - smooth((n.dist - half) / TRAIL_BLEND);
      // Worn down a little by all the feet.
      if (flat > 0) y = lerp(y, this.lie(n.x, n.z) + hills * 0.35 * rolling(n.x, n.z, 17, seed) - 0.12, flat * 0.9);
    }
    for (const [cx, cz, r, level] of this.def.clearings) {
      const flat = 1 - smooth((Math.hypot(x - cx, z - cz) - r) / TRAIL_BLEND);
      if (flat > 0) y = lerp(y, level ?? this.lie(cx, cz), level === undefined ? flat * 0.85 : flat);
    }
    if (stream) {
      const n = this.nearest(this.stream, x, z);
      const cut = 1 - smooth((n.dist - stream.width / 2) / BANK_BLEND);
      if (cut > 0) y = lerp(y, this.lie(n.x, n.z) - stream.depth, cut);
    }
    if (join) {
      const [a, b] = join.x, south = this.def.z[1] - z;
      const level = (1 - smooth((south - LEVEL) / join.depth)) * smooth(Math.min(x - a, b - x) / LEVEL);
      if (level > 0) y = lerp(y, join.y, level);
    }
    if (rim) y += rim.height * smooth(1 - this.toEdge(x, z) / rim.width);
    return y;
  }

  /** Metres to the nearest edge of the whole forest that has a rim. */
  toEdge(x: number, z: number): number {
    const { x: [x0, x1], z: [z0, z1], rim, join } = this.def;
    const sides = rim?.sides ?? '';
    const south = join && x > join.x[0] && x < join.x[1] ? Math.hypot(z1 - z, Math.min(x - join.x[0], join.x[1] - x)) : z1 - z;
    return Math.min(
      sides.includes('w') ? x - x0 : Infinity, sides.includes('e') ? x1 - x : Infinity,
      sides.includes('n') ? z - z0 : Infinity, sides.includes('s') ? south : Infinity,
    );
  }

  inside(x: number, z: number, margin = 0): boolean {
    const { x: [x0, x1], z: [z0, z1] } = this.def;
    return x >= x0 + margin && x <= x1 - margin && z >= z0 + margin && z <= z1 - margin;
  }

  touches(f: { x0: number; x1: number; z0: number; z1: number }): boolean {
    const { x: [x0, x1], z: [z0, z1] } = this.def;
    return f.x1 > x0 && f.x0 < x1 && f.z1 > z0 && f.z0 < z1;
  }

  /** Height of a corner of the grid. */
  corner(i: number, j: number): number { return this.y[this.index(clamp(i, 0, this.nx), clamp(j, 0, this.nz))]; }

  /** Height of the ground, exactly on the triangle there. */
  height(x: number, z: number): number {
    const { x: [x0], z: [z0], cell } = this.def;
    const u = clamp((x - x0) / cell, 0, this.nx - 1e-9), v = clamp((z - z0) / cell, 0, this.nz - 1e-9);
    const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const a = this.corner(i, j), b = this.corner(i + 1, j), c = this.corner(i, j + 1), d = this.corner(i + 1, j + 1);
    if (this.turned(i, j)) return s > t ? a + (b - a) * s + (d - b) * t : a + (d - c) * s + (c - a) * t;
    return s + t < 1 ? a + (b - a) * s + (c - a) * t : d + (c - d) * (1 - s) + (b - d) * (1 - t);
  }

  /** Metres outside the nearest trail or clearing, 20 at most. Negative on it. */
  offTrail(x: number, z: number): number { return this.read(this.trailMap, x, z); }

  private read(map: Float32Array, x: number, z: number): number {
    const u = clamp(x - this.def.x[0], 0, this.mapW - 1.001), v = clamp(z - this.def.z[0], 0, this.mapH - 1.001);
    const i = Math.floor(u), j = Math.floor(v), at = j * this.mapW + i;
    return lerp(lerp(map[at], map[at + 1], u - i), lerp(map[at + this.mapW], map[at + this.mapW + 1], u - i), v - j);
  }

  /** Metres to the edge of the nearest of these lines, for every square metre. */
  private measure(lines: readonly { line: readonly P2[]; half: number }[]): Float32Array {
    const map = new Float32Array(this.mapW * this.mapH).fill(FARTHEST), { x: [x0], z: [z0] } = this.def;
    for (const { line, half } of lines) {
      const reach = FARTHEST + half;
      for (let n = 0; n < Math.max(1, line.length - 1); n++) {
        const [ax, az] = line[n], [bx, bz] = line[Math.min(n + 1, line.length - 1)], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const i1 = Math.min(this.mapW - 1, Math.max(ax, bx) + reach - x0), j1 = Math.min(this.mapH - 1, Math.max(az, bz) + reach - z0);
        for (let j = Math.max(0, Math.floor(Math.min(az, bz) - reach - z0)); j <= j1; j++) {
          for (let i = Math.max(0, Math.floor(Math.min(ax, bx) - reach - x0)); i <= i1; i++) {
            const x = x0 + i, z = z0 + j, t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
            const ox = x - ax - dx * t, oz = z - az - dz * t, d = Math.sqrt(ox * ox + oz * oz) - half, at = j * this.mapW + i;
            if (d < map[at]) map[at] = d;
          }
        }
      }
    }
    return map;
  }

  /** Height of the water at a point of the stream. */
  water(x: number, z: number): number { return this.lie(x, z) - this.def.stream!.depth * (1 - FULL); }

  /** Metres from the edge of the water, 20 at most. Negative in it. */
  offStream(x: number, z: number): number {
    return this.def.stream ? this.read(this.streamMap, x, z) : Infinity;
  }

  /** 0 on trails, clearings and in the stream, 1 where the forest is at its deepest. */
  deep(x: number, z: number): number {
    const [from, to] = GROWTH.depth;
    return smooth((Math.min(this.offTrail(x, z), this.offStream(x, z)) - from) / (to - from));
  }

  /** The two triangles of a square, counter-clockwise from above, as [i, j] corners. */
  triangles(i: number, j: number): [number, number][][] {
    const a: [number, number] = [i, j], b: [number, number] = [i + 1, j], c: [number, number] = [i, j + 1], d: [number, number] = [i + 1, j + 1];
    return this.turned(i, j) ? [[a, d, b], [a, c, d]] : [[a, c, b], [b, c, d]];
  }

  /** What bodies and bullets hit: a prism under every triangle. The forest renderer draws the ground, so these have no picture. */
  solids(): ConvexSolid[] {
    const { x: [x0], z: [z0], cell } = this.def;
    const out: ConvexSolid[] = [];
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        for (const corners of this.triangles(i, j)) {
          const top = corners.map(([a, b]): Vec3 => ({ x: x0 + a * cell, y: this.corner(a, b), z: z0 + b * cell }));
          const floor = Math.min(top[0].y, top[1].y, top[2].y) - THICK;
          const bottom = top.map((p): Vec3 => ({ x: p.x, y: floor, z: p.z }));
          const faces: Face[] = [{ points: top, tex: '' }, { points: [...bottom].reverse(), tex: '' }];
          for (let k = 0; k < 3; k++) {
            const m = (k + 1) % 3;
            faces.push({ points: [bottom[k], bottom[m], top[m], top[k]], tex: '' });
          }
          out.push({ faces, surface: 'dirt', terrain: true });
        }
      }
    }
    return out;
  }
}
