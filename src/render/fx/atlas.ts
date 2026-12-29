/**
 * Pixel-art sprite atlases, generated so there is no asset to load. Grey level is a multiplier on the instance
 * colour and alpha is on or off, which keeps the edges chunky and lets everything draw without sorting.
 */
import * as THREE from 'three';

export const GRID = 4;

/** Particle cells. */
export const P = { puffA: 0, puffB: 1, chip: 2, splinter: 3, shard: 4, drop: 5, spark: 6, mist: 7, smoke: 8 } as const;
/** Decal cells. */
export const D = { holeA: 0, holeB: 1, dent: 2, woodHole: 3, crack: 4, scratch: 5, splatA: 6, splatB: 7, poolA: 8, poolB: 9 } as const;

/** Returns grey 0..1, or a negative number for an empty texel. x and y are -1..1 across the cell. */
type Paint = (x: number, y: number) => number;

function makeRand(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Circle whose radius wobbles with angle. */
function ragged(rand: () => number, radius: number, wobble: number) {
  const r = Array.from({ length: 12 }, () => radius + (rand() - 0.5) * wobble);
  return (x: number, y: number) => {
    const a = (Math.atan2(y, x) / (Math.PI * 2) + 1) % 1 * r.length;
    const i = Math.floor(a);
    const edge = r[i % r.length] + (r[(i + 1) % r.length] - r[i % r.length]) * (a - i);
    return Math.hypot(x, y) / edge;
  };
}

function build(size: number, cells: Paint[]): THREE.DataTexture {
  const w = size * GRID;
  const data = new Uint8Array(w * w * 4);
  cells.forEach((paint, c) => {
    const ox = (c % GRID) * size;
    const oy = Math.floor(c / GRID) * size;
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        // The outer ring stays empty, so no sprite can show a square edge.
        if (i === 0 || j === 0 || i === size - 1 || j === size - 1) continue;
        const v = paint(((i + 0.5) / size) * 2 - 1, ((j + 0.5) / size) * 2 - 1);
        if (v < 0) continue;
        const k = ((oy + j) * w + ox + i) * 4;
        data[k] = data[k + 1] = data[k + 2] = Math.min(255, Math.round(v * 255));
        data[k + 3] = 255;
      }
    }
  });
  const tex = new THREE.DataTexture(data, w, w, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function particleAtlas(): THREE.DataTexture {
  const rand = makeRand(7);
  const puff = (): Paint => {
    const shape = ragged(rand, 0.82, 0.35);
    return (x, y) => {
      const d = shape(x, y);
      if (d > 1 || (d > 0.7 && rand() < 0.35)) return -1;
      return 0.72 - y * 0.2 + (rand() - 0.5) * 0.3;
    };
  };
  const chip = ragged(rand, 0.75, 0.55);
  const drop = ragged(rand, 0.72, 0.2);
  return build(16, [
    puff(),
    puff(),
    (x, y) => (chip(x, y) > 1 ? -1 : y < -0.1 ? 1 : 0.6),
    (x, y) => (Math.abs(y - x * 0.15) > 0.2 * (1 - Math.abs(x) * 0.7) ? -1 : y < x * 0.15 ? 1 : 0.65),
    (x, y) => (y < -0.8 || y > 0.8 - Math.abs(x + 0.2) * 1.5 || x > 0.6 - y * 0.3 ? -1 : x + y < 0 ? 1 : 0.7),
    (x, y) => (drop(x, y) > 1 ? -1 : x < -0.1 && y < -0.1 ? 1 : 0.7),
    (x, y) => (Math.abs(x) * 0.55 + Math.abs(y) > 0.75 ? -1 : 1),
    // Mist: clumps of 2x2 texels, denser in the middle.
    (() => {
      const clump = new Map<string, number>();
      return (x: number, y: number) => {
        const key = `${Math.floor(x * 4)},${Math.floor(y * 4)}`;
        if (!clump.has(key)) clump.set(key, rand());
        return clump.get(key)! < 0.95 - Math.hypot(x, y) ? 0.6 + rand() * 0.4 : -1;
      };
    })(),
    puff(),
  ]);
}

export function decalAtlas(): THREE.DataTexture {
  const rand = makeRand(31);
  /** Thin jagged spokes from the middle. */
  const cracks = (count: number, reach: number, width: number) => {
    const spokes = Array.from({ length: count }, (_, i) => ({
      a: (i / count) * Math.PI * 2 + rand() * 0.8,
      len: reach * (0.55 + rand() * 0.45),
      kink: (rand() - 0.5) * 0.5,
    }));
    return (x: number, y: number) =>
      spokes.some((s) => {
        const r = Math.hypot(x, y);
        const a = s.a + (r > s.len * 0.5 ? s.kink : 0);
        const along = x * Math.cos(a) + y * Math.sin(a);
        const off = Math.abs(y * Math.cos(a) - x * Math.sin(a));
        return along > 0 && along < s.len && off < width;
      });
  };
  const hole = (): Paint => {
    const core = ragged(rand, 0.27, 0.1);
    const rim = ragged(rand, 0.55, 0.3);
    const line = cracks(5, 0.95, 0.05);
    return (x, y) => {
      if (core(x, y) < 1) return 0.04;
      if (rim(x, y) < 1) return y < 0 ? 0.45 : 1.3 - rand() * 0.3;
      return line(x, y) ? 0.25 : -1;
    };
  };
  const dent: Paint = (x, y) => {
    const r = Math.hypot(x, y);
    if (r < 0.2) return 0.08;
    if (r < 0.34) return y > 0 ? 1 : 0.2;
    return r < 0.5 && rand() < 0.45 ? 0.45 : -1;
  };
  const woodLine = cracks(2, 0.9, 0.07);
  const woodHole: Paint = (x, y) => {
    if (Math.hypot(x * 1.5, y) < 0.3) return 0.05;
    if (Math.abs(x) * 3 + Math.abs(y) < 0.95) return rand() < 0.5 ? 1.2 : 0.5;
    return woodLine(y * 0.35, x) ? 0.3 : -1;
  };
  const star = cracks(8, 0.98, 0.05);
  const starCore = ragged(rand, 0.25, 0.15);
  const crack: Paint = (x, y) => {
    if (starCore(x, y) < 1) return 0.06;
    const r = Math.hypot(x, y);
    if (star(x, y)) return 1.2;
    return Math.abs(r - 0.48) < 0.04 && rand() < 0.6 ? 0.9 : -1;
  };
  const scratch: Paint = (x, y) => {
    const t = 1 - x * x;
    const main = y - x * x * 0.12;
    if (Math.abs(main) < 0.17 * t) return main < 0 ? 0.08 : 0.9;
    return Math.abs(main - 0.38) < 0.06 * t && Math.abs(x - 0.15) < 0.55 ? 0.5 : -1;
  };
  const blob = (radius: number, wobble: number, dots: number, spokes: number): Paint => {
    const body = ragged(rand, radius, wobble);
    const arms = cracks(spokes, 0.95, 0.05);
    const specks = Array.from({ length: dots }, () => {
      const a = rand() * Math.PI * 2;
      const r = radius + rand() * (0.9 - radius);
      return { x: Math.cos(a) * r, y: Math.sin(a) * r, s: 0.05 + rand() * 0.1 };
    });
    return (x, y) => {
      const d = body(x, y);
      if (d < 1) return d < 0.55 && rand() < 0.7 ? 0.65 : 1;
      if (arms(x, y)) return 0.9;
      return specks.some((s) => Math.hypot(x - s.x, y - s.y) < s.s) ? 0.85 : -1;
    };
  };
  return build(32, [
    hole(), hole(), dent, woodHole, crack, scratch,
    blob(0.42, 0.35, 22, 7), blob(0.5, 0.4, 30, 7), blob(0.66, 0.4, 10, 0), blob(0.55, 0.5, 16, 3),
  ]);
}
