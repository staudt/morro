/**
 * Pixel-art sprite atlases, generated so there is no asset to load. Grey level is a multiplier on the instance
 * colour and alpha is on or off, which keeps the edges chunky and lets everything draw without sorting.
 */
import * as THREE from 'three';

export const GRID = 4;

/** Particle cells. */
export const P = { puffA: 0, puffB: 1, chip: 2, splinter: 3, shard: 4, drop: 5, spark: 6, mist: 7 } as const;
/** Cells of the marks weapons leave. */
export const D = { holeA: 0, holeB: 1, dent: 2, woodHole: 3, crack: 4, scratch: 5 } as const;
/** Blood cells, several of each so they don't look stamped. Bursts point along x, runs hang from their top edge. */
export const B = { splat: [0, 1, 2, 3], burst: [4, 5, 6], dots: [7, 8, 9], pool: [10, 11, 12], run: [13, 14, 15] } as const;
/** Cells of the old stains on the map. Leaks and runs hang from their top edge. */
export const O = { blood: [0, 1, 2], smear: [3], run: [4, 5], crack: [6, 8, 9], leak: [7, 10, 11], spill: [12, 13], litter: [14, 15] } as const;

/** Returns grey 0..1, or a negative number for an empty texel. x and y are -1..1 across the cell. */
type Paint = (x: number, y: number) => number;

function makeRand(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Circle whose radius wobbles with angle. */
function ragged(rand: () => number, radius: number, wobble: number, points = 12) {
  const r = Array.from({ length: points }, () => radius + (rand() - 0.5) * wobble);
  return (x: number, y: number) => {
    const a = (Math.atan2(y, x) / (Math.PI * 2) + 1) % 1 * r.length;
    const i = Math.floor(a);
    const edge = r[i % r.length] + (r[(i + 1) % r.length] - r[i % r.length]) * (a - i);
    return Math.hypot(x, y) / edge;
  };
}

/** `far`: fades with distance instead of flickering, for marks that stay in view. */
function build(size: number, cells: Paint[], far = false): THREE.DataTexture {
  const w = size * GRID;
  const data = new Uint8Array(w * w * 4);
  // Empty texels get a colour too, or edges would turn dark where they are averaged.
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 0 : 230;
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
  tex.generateMipmaps = far;
  if (far) {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 4;
  }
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
  return build(32, [hole(), hole(), dent, woodHole, crack, scratch]);
}

interface Drop { x: number; y: number; r: number }
/** Is the point in any of these drops? */
const within = (drops: Drop[], x: number, y: number) => drops.some((d) => (x - d.x) ** 2 + (y - d.y) ** 2 < d.r * d.r);

/** Shapes liquids leave. */
function liquids(rand: () => number) {
  const between = (a: number, b: number) => a + rand() * (b - a);
  /** Darker rim and clotted middle, or one flat colour. */
  const wet = (d: number) => (d > 0.8 ? 0.72 : d < 0.45 && rand() < 0.35 ? 0.78 : 1);
  return {
    /** A hit from straight ahead: a body, arms that thin out and end in a drop, and loose drops. */
    splat(radius: number, arms: number, loose: number): Paint {
      const body = ragged(rand, radius, radius * 0.7, 18);
      const spokes = Array.from({ length: arms }, (_, i) => {
        const a = ((i + between(-0.4, 0.4)) / arms) * Math.PI * 2;
        return { c: Math.cos(a), s: Math.sin(a), len: between(radius * 1.2, 0.88), w: between(0.035, 0.085) };
      });
      const drops: Drop[] = spokes.map((s) => ({ x: s.c * s.len, y: s.s * s.len, r: s.w * between(1, 1.5) }));
      for (let i = 0; i < loose; i++) {
        const a = rand() * Math.PI * 2, r = between(radius, 0.93);
        drops.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, r: between(0.015, 0.06) });
      }
      return (x, y) => {
        const d = body(x, y);
        if (d < 1) return wet(d);
        for (const s of spokes) {
          const along = x * s.c + y * s.s;
          if (along > 0 && along < s.len && Math.abs(y * s.c - x * s.s) < s.w * (1.25 - along / s.len)) return 0.95;
        }
        return within(drops, x, y) ? 0.9 : -1;
      };
    },
    /** A glancing hit: a fan of streaks that opens towards +x. */
    burst(streaks: number, open: number): Paint {
      const lines = Array.from({ length: streaks }, () => {
        const a = between(-open, open);
        return { c: Math.cos(a), s: Math.sin(a), from: between(0, 0.5), to: between(0.7, 1.85), w: between(0.02, 0.075) };
      });
      const drops: Drop[] = lines.map((l) => ({ x: l.to * l.c - 0.92, y: l.to * l.s, r: l.w * 1.35 }));
      const body = ragged(rand, 0.3, 0.2, 14);
      return (x, y) => {
        const px = x + 0.92;
        if (body((x + 0.62) * 0.75, y) < 1) return wet(0.6);
        for (const l of lines) {
          const along = px * l.c + y * l.s;
          if (along > l.from && along < l.to && Math.abs(y * l.c - px * l.s) < l.w * (0.35 + (0.75 * (along - l.from)) / (l.to - l.from))) return 0.95;
        }
        return within(drops, x, y) ? 0.88 : -1;
      };
    },
    dots(count: number): Paint {
      const drops: Drop[] = Array.from({ length: count }, () => {
        const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 0.88;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, r: between(0.02, 0.05) + (rand() < 0.2 ? 0.07 : 0) };
      });
      return (x, y) => (within(drops, x, y) ? 0.92 : -1);
    },
    /** Lies still: smooth outline, a few drops around it. */
    pool(radius: number, wobble: number): Paint {
      const body = ragged(rand, radius, wobble, 9);
      const drops: Drop[] = Array.from({ length: 9 }, () => {
        const a = rand() * Math.PI * 2, r = between(radius, 0.92);
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, r: between(0.02, 0.06) };
      });
      return (x, y) => {
        const d = body(x, y);
        return d < 1 ? (d > 0.9 ? 0.7 : 0.92 + rand() * 0.08) : within(drops, x, y) ? 0.85 : -1;
      };
    },
    /** Runs down from the top edge in lines of different lengths, each ending in a drop. */
    run(lines: number, width: number): Paint {
      const list = Array.from({ length: lines }, (_, i) => ({
        x: lines > 1 ? -0.62 + (1.24 * (i + between(-0.25, 0.25))) / (lines - 1) : 0, to: between(-0.9, 0.35), w: width * between(0.6, 1.3), lean: between(-0.05, 0.05),
      }));
      return (x, y) => {
        for (const l of list) {
          const at = l.x + l.lean * Math.sin(y * 5);
          if (y > l.to && Math.abs(x - at) < l.w * (0.65 + 0.35 * y)) return 0.95;
          if (Math.hypot((x - at) * 1.1, (y - l.to) * 0.7) < l.w * 1.25) return 0.85;
        }
        return -1;
      };
    },
  };
}

/** Drawn finer than the other marks, because splats get large. */
export function bloodAtlas(): THREE.DataTexture {
  const l = liquids(makeRand(97));
  return build(64, [
    l.splat(0.4, 11, 26), l.splat(0.34, 14, 34), l.splat(0.46, 9, 22), l.splat(0.28, 16, 40),
    l.burst(17, 0.42), l.burst(22, 0.55), l.burst(13, 0.3),
    l.dots(34), l.dots(52), l.dots(20),
    l.pool(0.74, 0.3), l.pool(0.7, 0.38), l.pool(0.78, 0.22),
    l.run(4, 0.055), l.run(6, 0.045), l.run(3, 0.07),
  ], true);
}

export function stainAtlas(): THREE.DataTexture {
  const rand = makeRand(211);
  const l = liquids(rand);
  /** Keeps a share of the texels, fewer towards the edge, so old stains look worn into the surface. */
  const worn = (paint: Paint, keep: number): Paint => (x, y) => {
    const v = paint(x, y);
    return v < 0 || rand() > keep ? -1 : v;
  };
  const crack = (): Paint => {
    // A few lines that wander and fork.
    const cells = new Set<string>();
    const walk = (x: number, y: number, a: number, steps: number) => {
      for (let i = 0; i < steps; i++) {
        a += (rand() - 0.5) * 0.9;
        x += Math.cos(a) / 34;
        y += Math.sin(a) / 34;
        cells.add(`${Math.floor(x * 32)},${Math.floor(y * 32)}`);
        if (steps > 12 && rand() < 0.07) walk(x, y, a + (rand() < 0.5 ? 1 : -1), Math.floor(steps * 0.4));
      }
    };
    for (let i = 0; i < 3; i++) walk((rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3, rand() * 6.28, 34);
    return (x, y) => (cells.has(`${Math.floor(x * 32)},${Math.floor(y * 32)}`) ? 0.7 + rand() * 0.3 : -1);
  };
  /** Damp seeping down from the top edge, thinning out. */
  const leak = (): Paint => {
    const reach = Array.from({ length: 13 }, () => 0.35 + rand() * 1.45);
    const start = Array.from({ length: 13 }, () => rand() * 0.45);
    return (x, y) => {
      const at = ((x + 1) / 2) * 12, i = Math.floor(at), j = Math.min(12, i + 1), f = at - i;
      const from = start[i] * (1 - f) + start[j] * f + (Math.abs(x) > 0.7 ? (Math.abs(x) - 0.7) * 2 : 0);
      const down = (1 - y - from) / (reach[i] * (1 - f) + reach[j] * f);
      return down > 0 && rand() < Math.min(down * 9 + 0.15, 0.95 - down * 0.85) ? 0.7 + rand() * 0.3 : -1;
    };
  };
  const litter = (count: number): Paint => {
    const bits = Array.from({ length: count }, () => ({
      x: (rand() - 0.5) * 1.7, y: (rand() - 0.5) * 1.7, a: rand() * 3.14, w: 0.03 + rand() * 0.09, h: 0.02 + rand() * 0.05, v: 0.45 + rand() * 0.55,
    }));
    return (x, y) => {
      for (const b of bits) {
        const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dy = y - b.y;
        if (Math.abs(dx * c + dy * s) < b.w && Math.abs(dy * c - dx * s) < b.h) return b.v;
      }
      return -1;
    };
  };
  const drag: Paint = (x, y) => {
    const edge = 0.32 + 0.1 * Math.sin(x * 4);
    return Math.abs(y) < edge && Math.abs(x) < 0.94 && rand() < 0.85 - Math.abs(x + 0.2) * 0.5 - (Math.floor((y + 1) * 14) % 3 ? 0 : 0.35) ? 0.9 : -1;
  };
  return build(64, [
    worn(l.pool(0.66, 0.4), 0.82), worn(l.splat(0.4, 11, 30), 0.8), worn(l.splat(0.3, 14, 40), 0.8), drag,
    worn(l.run(5, 0.06), 0.8), worn(l.run(7, 0.05), 0.75), crack(), leak(), crack(), crack(), leak(), leak(),
    worn(l.pool(0.74, 0.36), 0.7), worn(l.pool(0.6, 0.5), 0.6), litter(14), litter(24),
  ], true);
}
