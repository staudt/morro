import type { EnemyKind } from '../enemies';
import type { ContainerKind } from '../loot';
import type { PickupKind } from '../pickups';
import type { Block, MapEntity, TexSet } from '../../world/mapFormat';
import { box, find as searchable, flight as stairway, light, panel, wallEW, wallNS, type Dir, type Hole, type Tex } from './kit';

/** Tools for building city districts: walls with windows, towers, stairs, rubble. Shared by the downtown of the old map and by the new one. */

export type Range = [number, number];
export type Rect = [x0: number, x1: number, z0: number, z1: number];
export const lowWall: TexSet = { all: 'favela_brick', top: 'favela_concrete' };

/** A rectangle with rectangles cut out of it. */
export function minus([x0, x1, z0, z1]: Rect, holes: readonly Rect[]): Rect[] {
  const cuts = [...new Set([z0, z1, ...holes.flatMap((h) => [h[2], h[3]]).filter((z) => z > z0 && z < z1)])].sort((a, b) => a - b);
  return cuts.slice(1).flatMap((to, i) => {
    const from = cuts[i], out: Rect[] = [];
    let x = x0;
    for (const h of holes.filter((o) => o[2] < to && o[3] > from && o[1] > x0 && o[0] < x1).sort((a, b) => a[0] - b[0])) {
      if (h[0] > x) out.push([x, h[0], from, to]);
      x = Math.max(x, h[1]);
    }
    if (x < x1) out.push([x, x1, from, to]);
    return out;
  });
}

/** The facades' pictures show storeys and bays of 3 m, so whatever wears them measures multiples of 3. */
export const STOREY = 3, FACADE = { texScale: 6 };

export interface Shell {
  x: Range;
  z: Range;
  /** Height of a storey, and the pictures of each one. */
  h: number;
  floors: { out: string; in: string; floor: string; top?: string }[];
  /** Openings besides the windows: floor, side, from, to along it in world coordinates, bottom and top above the floor. */
  holes?: [floor: number, dir: Dir, from: number, to: number, bottom?: number, top?: number][];
  /** Metres between windows. 0 leaves them out. */
  bay?: number;
  /** Bottom and top of the windows. */
  sill?: Range;
  /** Holes in the ceiling of each floor. */
  gone?: Rect[][];
  /** Sides that fell. */
  open?: string;
}
const WINDOW = 1.5;

/** Everything below adds to one district's blocks and entities. `G` is the height of its streets. Pavements are a kerb higher. */
export function cityKit(G: number) {
  const S = G + 0.125;
  const blocks: Block[] = [];
  const entities: MapEntity[] = [];
  const put = (...b: Block[]) => { blocks.push(...b); };

  const foe = (enemy: EnemyKind, x: number, y: number, z: number, yaw: number) => entities.push({ type: 'enemy_spawn', enemy, at: [x, y, z], yaw });
  const supply = (item: PickupKind, x: number, y: number, z: number) => entities.push({ type: 'pickup', item, at: [x, y, z] });
  const lamp = (x: number, y: number, z: number, power = 22, flicker?: number, color = '#ffac55') => entities.push(light([x, y, z], power, 15, color, flicker));
  const fire = (x: number, y: number, z: number, size: number) => entities.push({ ...light([x, y, z], 14 * size, 13, '#ff8a3a', 0.35), fire: size } as MapEntity);
  /** Something to search, with its back at `line` and its front facing `dir`. */
  function find(kind: ContainerKind, dir: Dir, line: number, along: number, y: number) {
    const f = searchable(kind, dir, line, along, y);
    put(f.block);
    entities.push(f.entity);
  }

  /** `rect` from `y` up, with shops along the street on the sides in `shops`. */
  function tower([x0, x1, z0, z1]: Rect, storeys: number, tex: string, shops = '') {
    put(
      box(x0, x1, G, G + STOREY, z0, z1, 'concrete'),
      box(x0, x1, G + STOREY, G + storeys * STOREY, z0, z1, { all: tex, top: 'favela_concrete' }, FACADE),
      box(x0 - 0.25, x1 + 0.25, G + STOREY - 0.15, G + STOREY + 0.1, z0 - 0.25, z1 + 0.25, 'favela_concrete'),
      box(x0 - 0.2, x1 + 0.2, G + storeys * STOREY, G + storeys * STOREY + 0.6, z0 - 0.2, z1 + 0.2, 'favela_concrete'),
    );
    const line = { n: z0, s: z1, e: x1, w: x0 };
    for (const dir of shops as Iterable<Dir>) {
      const [a, b] = dir === 'n' || dir === 's' ? [x0, x1] : [z0, z1];
      for (let at = a + 1.5, i = Math.round(Math.abs(a)); at < b; at += 3, i++) {
        const pic = (['centro_shop', 'metal_shutter', 'centro_tags', 'centro_shop', '', 'metal_shutter'] as const)[(i * 5 + storeys) % 6];
        if (pic) put(panel(dir, line[dir], at, G + 0.125, 2.75, pic));
      }
    }
  }
  /** Widths and storeys along one side of the city. */
  function skyline(dir: Dir, line: number, start: number, list: [number, number, string][]) {
    let at = start;
    for (const [w, storeys, tex] of list) {
      const a = at, b = at += w, back = line + (dir === 's' || dir === 'e' ? -3 : 3), lo = Math.min(line, back), hi = Math.max(line, back);
      tower(dir === 'n' || dir === 's' ? [a, b, lo, hi] : [lo, hi, a, b], storeys, tex, dir);
    }
  }

  /** Walls with windows, floors and a flat roof, standing on the pavement. */
  function shell({ x: [x0, x1], z: [z0, z1], h, floors, holes = [], bay = 4, sill = [1, 2.5], gone = [], open = '' }: Shell) {
    floors.forEach((f, i) => {
      const y = S + i * h, tall = h - 0.25;
      const side = (dir: Dir, a: number, b: number): Hole[] => {
        const own = holes.filter((o) => o[0] === i && o[1] === dir).map(([, , p, q, lo = 0, hi = 2.5]): Hole => [p, q, lo, hi]);
        const n = bay ? Math.floor((b - a - 1) / bay) : 0;
        for (let k = 0; k < n; k++) {
          // On the grid, so that nothing needs slivers of wall.
          const p = Math.round((a + ((k + 0.5) * (b - a)) / n - WINDOW / 2) * 4) / 4;
          if (!own.some((o) => o[0] < p + WINDOW + 0.5 && o[1] > p - 0.5)) own.push([p, p + WINDOW, ...sill]);
        }
        return own;
      };
      if (!open.includes('w')) put(wallNS(z0, z1, x0, y, tall, side('w', z0, z1), f.out, f.in));
      if (!open.includes('e')) put(wallNS(z0, z1, x1 - 0.25, y, tall, side('e', z0, z1), f.in, f.out));
      if (!open.includes('n')) put(wallEW(x0 + 0.25, x1 - 0.25, z0, y, tall, side('n', x0 + 0.25, x1 - 0.25), f.out, f.in));
      if (!open.includes('s')) put(wallEW(x0 + 0.25, x1 - 0.25, z1 - 0.25, y, tall, side('s', x0 + 0.25, x1 - 0.25), f.in, f.out));
      if (i === 0) put(box(x0 + 0.25, x1 - 0.25, y, y + 0.02, z0 + 0.25, z1 - 0.25, f.floor, { collide: false }));
      const top = f.top ?? floors[i + 1]?.floor ?? 'favela_concrete';
      for (const [a, b, c, d] of minus([x0, x1, z0, z1], gone[i] ?? [])) put(box(a, b, y + tall, y + h, c, d, { all: 'concrete', top, bottom: 'favela_ceiling' }));
    });
  }
  /** A flight up one storey with a lamp over its foot. (x, z) is the middle of its footprint. */
  function flight(up: Dir, x: number, y: number, z: number, h: number, w = 1.5) {
    put(...stairway(up, x, z, w, h, y));
    const [dx, dz] = { n: [0, 1], s: [0, -1], e: [-1, 0], w: [1, 0] }[up], off = h / 2 + 0.6;
    bulb(x + dx * off, y, z + dz * off, h, 8);
  }
  /** Hole in the ceiling above such a flight. */
  const well = (up: Dir, x: number, z: number, h: number, w = 1.5): Rect => (up === 'n' || up === 's' ? [x - w / 2, x + w / 2, z - h / 2, z + h / 2] : [x - h / 2, x + h / 2, z - w / 2, z + w / 2]);
  /** A ceiling lamp that still works. */
  function bulb(x: number, y: number, z: number, h: number, power = 7, flicker?: number) {
    put({ shape: 'box', at: [x, y + h - 0.375, z], size: [0.5, 0.125, 0.5], tex: { all: 'favela_ceiling', bottom: 'favela_ceiling_lamp' }, texScale: 0.5, collide: false });
    entities.push(light([x, y + h - 0.75, z], power, 11, '#ffcf8a', flicker));
  }
  /** Rubble with a ridge along its own x, `d` metres across, and a few lumps around it. */
  function heap(x: number, y: number, z: number, w: number, d: number, h: number, yaw = 0) {
    const a = (yaw * Math.PI) / 180, off = d / 4;
    for (const s of [1, -1]) {
      put({ shape: 'ramp', at: [x + s * off * Math.sin(a), y, z + s * off * Math.cos(a)], yaw: s > 0 ? yaw : yaw + 180, size: [w, h, d / 2], tex: 'centro_rubble' });
    }
    for (let i = 0; i < 5; i++) {
      const t = i * 2.4 + yaw, r = Math.max(w, d) * 0.5, size = 0.35 + 0.2 * (i % 3);
      put({ shape: 'box', at: [x + Math.cos(t) * r, y, z + Math.sin(t) * r * 0.8], yaw: i * 37, size: [size * 1.6, size * 0.7, size], tex: i % 2 ? 'favela_brick' : 'favela_concrete', texScale: 1 });
    }
  }
  /** A slab that fell with one end on the ground, rising towards `up`. Rubble fills the space below. */
  const fallen = (up: Dir, x: number, y: number, z: number, w: number, rise: number, run: number, top = 'concrete') =>
    put({ shape: 'ramp', at: [x, y, z], yaw: { n: 0, w: 90, s: 180, e: -90 }[up], size: [w, rise, run], tex: { all: 'centro_rubble', top } });
  const pillar = (x: number, y: number, z: number, w: number, h: number, tex: Tex = 'favela_concrete') =>
    put({ shape: 'cylinder', at: [x, y, z], size: [w, h, w], sides: 10, tex });
  /** A light box with a name on it, on a wall. */
  const sign = (dir: Dir, line: number, along: number, y: number, size: number, pic: string) => put(panel(dir, line, along, y, size, pic, 'ceiling'));

  return { S, blocks, entities, put, foe, supply, lamp, fire, find, tower, skyline, shell, flight, well, bulb, heap, fallen, pillar, sign };
}
