import { clamp, lerp, smooth, type Vec3 } from '../core/math';
import { hash3, Rng } from '../core/rng';
import { GROWTH, SPECIES, type Flora, type Layer, type Species } from '../data/flora';
import type { Route } from './cableway';
import type { ConvexSolid, Face } from './convex';
import type { PalmDef } from './mapFormat';
import type { Ground } from './terrain';
import type { Undergrowth } from './undergrowth';

export interface Plant {
  kind: Flora;
  /** Node in forest.glb. */
  shape: string;
  /** Foot, a little below the ground on slopes. */
  pos: Vec3;
  yaw: number;
  scale: number;
  /** Tilt around x and z, radians. */
  leanX: number;
  leanZ: number;
}

/** A forest as laid out: its ground and everything that grows on it. */
export interface Forest {
  ground: Ground;
  plants: Plant[];
  undergrowth: Undergrowth;
}

/** Where something is built, seen from above. Nothing grows there. */
export interface Footprint { x0: number; x1: number; z0: number; z1: number }

const LAYERS: readonly Layer[] = ['tree', 'shrub', 'low'];
/** Throws per square metre of the closest spacing. More finds hardly any new places. */
const TRIES = 5;
/** Posts have this many sides. */
const SIDES = 6;

export const species = (kind: Flora): Species => SPECIES[kind];
/** Thickness of what blocks the way at the foot. */
const thick = (kind: Flora, scale: number) => {
  const s = species(kind).solid;
  return s && 'post' in s ? s.post[0] * scale : 0;
};

/** How far a plant's leaves reach to the sides and up. */
export function reach(kind: Flora, scale: number): { wide: number; tall: number } {
  const { crown, tall = 1.5 } = species(kind);
  return crown ? { wide: crown[0] * scale, tall: (crown[1] + crown[0]) * scale } : { wide: scale, tall: tall * scale };
}

/** Side of the squares neighbours are looked up by, metres. */
const SQUARE = 4;

/** Neighbours by squares. */
class Placed {
  private readonly cells: (Plant[] | undefined)[] = [];
  private readonly wide: number;

  constructor(private readonly x0: number, private readonly z0: number, x1: number) { this.wide = Math.ceil((x1 - x0) / SQUARE) + 1; }

  add(p: Plant) {
    const k = Math.floor((p.pos.z - this.z0) / SQUARE) * this.wide + Math.floor((p.pos.x - this.x0) / SQUARE);
    (this.cells[k] ??= []).push(p);
  }

  /** Does `test` say yes to anything within `reach`? */
  some(x: number, z: number, reach: number, test: (p: Plant, dist: number) => boolean): boolean {
    const i1 = Math.min(this.wide - 1, Math.floor((x + reach - this.x0) / SQUARE)), j1 = Math.floor((z + reach - this.z0) / SQUARE);
    for (let j = Math.max(0, Math.floor((z - reach - this.z0) / SQUARE)); j <= j1; j++) {
      for (let i = Math.max(0, Math.floor((x - reach - this.x0) / SQUARE)); i <= i1; i++) {
        const cell = this.cells[j * this.wide + i];
        if (!cell) continue;
        for (const p of cell) {
          const dx = p.pos.x - x, dz = p.pos.z - z, d2 = dx * dx + dz * dz;
          if (d2 < reach * reach && test(p, Math.sqrt(d2))) return true;
        }
      }
    }
    return false;
  }
}

/** Soft patches, 0..1, so that plants stand in groups. */
function patch(x: number, z: number, size: number, seed: number): number {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), fu = smooth(u - i), fv = smooth(v - j);
  return lerp(lerp(hash3(i, 1, j, seed), hash3(i + 1, 1, j, seed), fu), lerp(hash3(i, 1, j + 1, seed), hash3(i + 1, 1, j + 1, seed), fu), fv);
}

/** Plants the forest: the same one every time for the same map. `route`: a cable car that needs room. */
export function plantForest(ground: Ground, built: readonly Footprint[] = [], route?: Route): Plant[] {
  const { def } = ground;
  const { x: [x0, x1], z: [z0, z1] } = def;
  const rng = new Rng(def.seed);
  const plants: Plant[] = [];
  const all = new Placed(x0, z0, x1);
  const byHand = new Map<Layer, Plant[]>();
  for (const { kind, at: [x, z], yaw = 0, scale = 1 } of def.placed ?? []) {
    const s = species(kind as Flora);
    const p: Plant = { kind: kind as Flora, shape: s.shapes[0], pos: { x, y: ground.height(x, z) - 0.15, z }, yaw: (yaw * Math.PI) / 180, scale, leanX: 0, leanZ: 0 };
    byHand.set(s.layer, [...(byHand.get(s.layer) ?? []), p]);
    all.add(p);
    plants.push(p);
  }
  for (const layer of LAYERS) {
    const kinds = (Object.keys(SPECIES) as Flora[]).filter((k) => SPECIES[k].layer === layer);
    const own = new Placed(x0, z0, x1);
    byHand.get(layer)?.forEach((p) => own.add(p));
    const [wide, tight] = GROWTH.room[layer], clear = GROWTH.built[layer];
    const throws = Math.round(((x1 - x0) * (z1 - z0) * TRIES) / (tight * tight));
    const odds = new Float64Array(kinds.length);
    for (let n = 0; n < throws; n++) {
      const x = rng.range(x0 + 0.5, x1 - 0.5), z = rng.range(z0 + 0.5, z1 - 0.5);
      const roll = rng.next(), size = rng.next(), yaw = rng.range(0, Math.PI * 2), leanA = rng.range(-1, 1), leanB = rng.range(-1, 1), shape = rng.next();
      const offTrail = ground.offTrail(x, z), offStream = ground.offStream(x, z);
      if (offTrail < GROWTH.verge[layer] || offStream < (layer === 'tree' ? 0.8 : 0)) continue;
      if (patch(x, z, layer === 'low' ? 5 : 8, def.seed + LAYERS.indexOf(layer)) < GROWTH.bare[layer]) continue;
      const deep = ground.deep(x, z), wet = clamp(1 - offStream / GROWTH.bank, 0, 1);
      let total = 0;
      kinds.forEach((k, i) => {
        const s = SPECIES[k];
        total += odds[i] = lerp(s.open, s.deep, deep) + s.wet * wet;
      });
      let pick = roll * total, at = 0;
      while (at < kinds.length - 1 && (pick -= odds[at]) >= 0) at++;
      const kind = kinds[at], s = species(kind);
      const scale = lerp(s.scale[0], s.scale[1], size), room = lerp(wide, tight, deep) * (s.room ?? 1), girth = thick(kind, scale);
      if (offTrail < girth + (girth ? GROWTH.verge[layer] * 0.5 : 0)) continue;
      if (own.some(x, z, Math.max(room, wide * 2), (p, d) => d < Math.max(room, tight * (species(p.kind).room ?? 1)))) continue;
      if (built.some((b) => x > b.x0 - clear && x < b.x1 + clear && z > b.z0 - clear && z < b.z1 + clear)) continue;
      if (route) {
        const { wide: out, tall } = reach(kind, scale);
        if (ground.height(x, z) + tall > route.headroom(x, z, out)) continue;
      }
      // Nothing grows out of a trunk, and between two of them there is always a way through.
      const lying = !!s.solid && 'lying' in s.solid;
      if (all.some(x, z, 5, (p, d) => {
        const other = thick(p.kind, p.scale);
        const log = species(p.kind).solid;
        if (log && 'lying' in log) return d < (girth ? 3.4 : 0.9);
        return other > 0 && d < other + (girth || lying ? girth + GROWTH.gap + (lying ? 2.5 : 0) : 0.25);
      })) continue;
      // The lowest ground around the foot, so roots don't hang in the air on a slope.
      const foot = Math.max(girth, 0.15);
      const y = Math.min(ground.height(x, z), ground.height(x + foot, z), ground.height(x - foot, z), ground.height(x, z + foot), ground.height(x, z - foot));
      const p: Plant = {
        kind, shape: s.shapes[Math.min(s.shapes.length - 1, Math.floor(shape * s.shapes.length))], pos: { x, y, z }, yaw, scale, leanX: leanA * s.lean, leanZ: leanB * s.lean,
      };
      if (lying) lay(p, ground);
      own.add(p);
      all.add(p);
      plants.push(p);
    }
  }
  return plants;
}

/** A log follows the slope from end to end. */
function lay(p: Plant, ground: Ground) {
  const [length] = (species(p.kind).solid as { lying: readonly [number, number, number] }).lying;
  const half = (length * p.scale) / 2, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  const a = ground.height(p.pos.x + c * half, p.pos.z - s * half), b = ground.height(p.pos.x - c * half, p.pos.z + s * half);
  p.pos.y = (a + b) / 2;
  p.leanX = 0;
  p.leanZ = Math.atan2(a - b, half * 2);
}

/** Palms, hedges and whatever else is planted by hand outside a forest. Kinds with several shapes take turns. */
export function plantPalms(palms: readonly PalmDef[]): Plant[] {
  return palms.map(({ at: [x, y, z], yaw = 0, scale = 1, kind = 'palm' }, i): Plant => ({ kind, shape: species(kind).shapes[i % species(kind).shapes.length], pos: { x, y, z }, yaw: (yaw * Math.PI) / 180, scale, leanX: 0, leanZ: 0 }));
}

/** What bodies and bullets hit of the plants. Others draw them, so these have no picture. */
export function plantSolids(plants: readonly Plant[]): ConvexSolid[] {
  const out: ConvexSolid[] = [];
  const quad = (points: Vec3[]): Face => ({ points, tex: '' });
  for (const p of plants) {
    const { solid } = species(p.kind);
    if (!solid) continue;
    let bottom: Vec3[], top: Vec3[];
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    if ('post' in solid) {
      const r = solid.post[0] * p.scale, h = solid.post[1] * p.scale;
      const ring = (y: number) => Array.from({ length: SIDES }, (_, i): Vec3 => {
        const a = ((i + 0.5) / SIDES) * 2 * Math.PI + p.yaw;
        return { x: p.pos.x + Math.cos(a) * r, y: p.pos.y + y, z: p.pos.z - Math.sin(a) * r };
      });
      bottom = ring(-1);
      top = ring(h);
    } else {
      const [l, h, w] = solid.lying.map((v) => v * p.scale), rise = Math.sin(p.leanZ);
      // Local x runs along the log.
      const end = (y: number) => ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([a, b]): Vec3 => {
        const x = (a * l) / 2, z = (b * w) / 2;
        return { x: p.pos.x + x * c + z * s, y: p.pos.y + y + rise * x, z: p.pos.z - x * s + z * c };
      });
      bottom = end(-0.3);
      top = end(h);
    }
    const faces = bottom.map((_, i) => {
      const j = (i + 1) % bottom.length;
      return quad([bottom[i], bottom[j], top[j], top[i]]);
    });
    faces.push(quad(top), quad([...bottom].reverse()));
    out.push({ faces, surface: 'post' in solid && solid.stone ? 'concrete' : 'wood' });
  }
  return out;
}
