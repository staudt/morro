import { CONTAINERS, type ContainerKind } from '../loot';
import type { Block, MapEntity, TexSet, V3 } from '../../world/mapFormat';

/** Building blocks shared by the maps: x east, y up, z south, metres. */

export type Extra = { texScale?: number; collide?: boolean; blocksShots?: boolean; ground?: boolean; gate?: string; note?: string };
export type Tex = string | TexSet;

/** Box from its extents rather than centre and size. */
export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tex: Tex, extra: Extra = {}): Block {
  return { shape: 'box', at: [(x0 + x1) / 2, y0, (z0 + z1) / 2], size: [x1 - x0, y1 - y0, z1 - z0], tex, ...extra };
}

/** A ground slab, top at y=0. */
export const ground = (x0: number, x1: number, z0: number, z1: number, tex: string): Block =>
  box(x0, x1, -0.5, 0, z0, z1, { all: 'favela_concrete', top: tex });

/** The way a wall face looks: n is -Z, s is +Z, e is +X, w is -X. */
export type Dir = 'n' | 's' | 'e' | 'w';
export const PANEL_DEPTH = 0.05;

/**
 * A picture (window, door, meter...) stuck on a wall. `line` is the wall face's coordinate, `along` the centre along
 * the wall. texScale equals the size, so the picture appears exactly once.
 */
export function panel(dir: Dir, line: number, along: number, y: number, size: number, tex: string, back = 'favela_concrete'): Block {
  const front = { n: 'nz', s: 'pz', e: 'px', w: 'nx' }[dir];
  const sign = dir === 's' || dir === 'e' ? 1 : -1;
  const [lo, hi] = [Math.min(line, line + sign * PANEL_DEPTH), Math.max(line, line + sign * PANEL_DEPTH)];
  const [a, b] = [along - size / 2, along + size / 2];
  const set: TexSet = { all: back, [front]: tex };
  const extra = { texScale: size, collide: false };
  return dir === 'n' || dir === 's' ? box(a, b, y, y + size, lo, hi, set, extra) : box(lo, hi, y, y + size, a, b, set, extra);
}

/** [offset from the segment's middle, bottom y, size, texture] */
export type Deco = [number, number, number, string];
export interface House {
  w: number;
  h: number;
  tex: string;
  /** How far this house stands proud of the line. */
  out?: number;
  deco?: Deco[];
}

export const painted = (tex: string) => !/brick|block/.test(tex);

/**
 * A row of house fronts along a line, each its own height, colour and depth, with a tin eave. They face `dir` and
 * extend `depth` metres behind the line. `start` is the low x or z end, `y` the ground they stand on.
 */
export function facades(dir: Dir, line: number, start: number, houses: House[], depth = 3, y = 0): Block[] {
  const sign = dir === 's' || dir === 'e' ? 1 : -1;
  const across = dir === 'n' || dir === 's';
  const slab = (a: number, b: number, y0: number, y1: number, p: number, q: number, tex: Tex, extra?: Extra) =>
    across
      ? box(a, b, y0, y1, Math.min(p, q), Math.max(p, q), tex, extra)
      : box(Math.min(p, q), Math.max(p, q), y0, y1, a, b, tex, extra);
  const blocks: Block[] = [];
  let a = start;
  for (const house of houses) {
    const { w, h, tex, out = 0, deco = [] } = house;
    const face = line + sign * out;
    // Painted textures carry a dark skirting line, so repeat them once per storey.
    blocks.push(slab(a, a + w, y, y + h, line - sign * depth, face, tex, painted(tex) ? { texScale: 3 } : {}));
    blocks.push(slab(a, a + w, y + h, y + h + 0.25, face - sign * 1, face + sign * 0.25, 'favela_tin'));
    for (const [off, up, size, pic] of deco) blocks.push(panel(dir, face, a + w / 2 + off, y + up, size, pic, tex));
    a += w;
  }
  return blocks;
}

/** A hole in a wall, in world coordinates along it: [from, to, bottom, top] with bottom and top above the floor. */
export type Hole = [number, number, number, number];

/** Wall running east-west, occupying z0..z0+0.25. `north` and `south` are the textures of those faces. */
export function wallEW(x0: number, x1: number, z0: number, y: number, h: number, holes: Hole[], north: string, south: string): Block {
  return {
    shape: 'wall', at: [(x0 + x1) / 2, y, z0 + 0.125], size: [x1 - x0, h, 0.25], tex: { all: north, nz: north, pz: south },
    texScale: 3, openings: holes.map(([a, b, lo, hi]) => ({ x: a - x0, y: lo, w: b - a, h: hi - lo })),
  };
}

/** Wall running north-south, occupying x0..x0+0.25. Turned 90 degrees, so its local left end is the south one. */
export function wallNS(z0: number, z1: number, x0: number, y: number, h: number, holes: Hole[], west: string, east: string): Block {
  return {
    shape: 'wall', at: [x0 + 0.125, y, (z0 + z1) / 2], yaw: 90, size: [z1 - z0, h, 0.25], tex: { all: west, nz: west, pz: east },
    texScale: 3, openings: holes.map(([a, b, lo, hi]) => ({ x: z1 - b, y: lo, w: b - a, h: hi - lo })),
  };
}

export const crate = (x: number, y: number, z: number, yaw = 0, size = 1): Block =>
  ({ shape: 'box', at: [x, y, z], size: [size, size, size], yaw, tex: 'favela_crates', texScale: size });
export const woodCrate = (x: number, y: number, z: number, yaw = 0, size = 1): Block =>
  ({ shape: 'box', at: [x, y, z], size: [size, size, size], yaw, tex: 'wood_crate', texScale: size });

export const tank = (x: number, y: number, z: number): Block[] => [
  { shape: 'box', at: [x, y, z], size: [2.5, 0.25, 2.5], tex: 'favela_concrete' },
  { shape: 'cylinder', at: [x, y + 0.25, z], size: [2, 1.75, 2], sides: 12, tex: { all: 'favela_blue', top: 'favela_tin' } },
  { shape: 'cylinder', at: [x, y + 2, z], size: [2.25, 0.25, 2.25], sides: 12, tex: 'favela_blue' },
];

export const stairTex: TexSet = { all: 'favela_brick', top: 'favela_cement', pz: 'favela_riser' };
/** Stairs inside a building look the same everywhere, so that they are found at a glance: painted sides and a yellow edge on every step. */
const FLIGHT: TexSet = { all: 'favela_coral', top: 'favela_cement', pz: 'favela_riser' };
const EDGE = { tex: 'favela_ochre', high: 0.1, deep: 0.12, out: 0.012 };
export function flight(up: Dir, x: number, z: number, width: number, rise: number, y = 0): Block[] {
  const s = stairs(up, x, z, width, rise, FLIGHT, y) as Extract<Block, { shape: 'stairs' }>, a = ((s.yaw ?? 0) * Math.PI) / 180;
  const edges = Array.from({ length: s.steps }, (_, i): Block => {
    // The front of step i, before it is turned.
    const at = rise / 2 - (i * rise) / s.steps + EDGE.out - EDGE.deep / 2;
    return {
      shape: 'box', at: [x + at * Math.sin(a), y + ((i + 1) * rise) / s.steps + EDGE.out - EDGE.high, z + at * Math.cos(a)], yaw: s.yaw,
      size: [width + 2 * EDGE.out, EDGE.high, EDGE.deep], tex: EDGE.tex, texScale: 1, collide: false,
    };
  });
  return [s, ...edges];
}

/** Stairs rising towards `up` from `y`, 0.25 m rise and run. (x, z) is the centre of the footprint. */
export function stairs(up: Dir, x: number, z: number, width: number, rise: number, tex: TexSet = stairTex, y = 0): Block {
  const yaw = { n: 0, w: 90, s: 180, e: -90 }[up];
  return { shape: 'stairs', at: [x, y, z], yaw, size: [width, rise, rise], steps: rise * 4, tex, texScale: 1 };
}

const YAW: Record<Dir, number> = { n: 0, w: 90, s: 180, e: 270 };

/** Something to search, with its back at `line` and its front facing `dir`. */
export function find(kind: ContainerKind, dir: Dir, line: number, along: number, y: number): { block: Block; entity: MapEntity } {
  const { size, depth, front, body } = CONTAINERS[kind];
  const sign = dir === 's' || dir === 'e' ? 1 : -1;
  const across = dir === 'n' || dir === 's';
  const mid = line + (sign * depth) / 2;
  const face = { n: 'nz', s: 'pz', e: 'px', w: 'nx' }[dir];
  const [x, z] = across ? [along, mid] : [mid, along];
  const [w, d] = across ? [size, depth] : [depth, size];
  return {
    block: box(x - w / 2, x + w / 2, y, y + size, z - d / 2, z + d / 2, { all: body, [face]: front }, { texScale: size }),
    entity: { type: 'container', kind, at: [x, y, z], yaw: YAW[dir] },
  };
}

export const prefabs: Record<string, Block[]> = {
  /** Open, high off the ground, with its bonnet towards -x. */
  jeep: [
    box(-2, 1.9, 0.45, 1, -0.85, 0.85, 'favela_ochre'),
    box(-2, -0.75, 1, 1.2, -0.75, 0.75, 'favela_ochre'),
    box(-2.15, -2, 0.4, 0.65, -0.9, 0.9, 'favela_drain'),
    box(-0.75, -0.65, 1, 1.75, -0.8, 0.8, { all: 'favela_drain', px: 'favela_window', nx: 'favela_window' }, { texScale: 0.75 }),
    ...[-0.45, 0.45].flatMap((z) => [box(-0.1, 0.4, 1, 1.15, z - 0.25, z + 0.25, 'favela_drain'), box(0.35, 0.5, 1.1, 1.7, z - 0.25, z + 0.25, 'favela_drain')]),
    ...[-0.75, 0.75].map((z) => box(0.85, 0.95, 1, 2, z - 0.05, z + 0.05, 'favela_drain')), box(0.85, 0.95, 2, 2.1, -0.8, 0.8, 'favela_drain'),
    box(1.9, 2.1, 0.6, 1.35, -0.38, 0.38, 'favela_drain'),
    ...[-1.35, 1.3].flatMap((x) => [-0.85, 0.85].map((z) => box(x - 0.42, x + 0.42, 0, 0.84, z - 0.15, z + 0.15, 'favela_drain'))),
  ],
  /** A small freight plane on its belly, nose towards -x, one wing gone. */
  plane: [
    // Cabin, with a stripe, side windows and a windscreen.
    box(-2.4, 1.9, 0, 1.9, -0.8, 0.8, { all: 'favela_cream', top: 'favela_tin' }, { texScale: 4 }),
    box(-2.42, 1.92, 0.5, 0.72, -0.82, 0.82, 'favela_red_cement'),
    ...[-1.6, -0.5, 0.6].map((x) => box(x - 0.35, x + 0.35, 1, 1.55, -0.82, 0.82, 'favela_drain')),
    box(-2.44, -2.4, 1.05, 1.7, -0.65, 0.65, 'favela_drain'),
    // Engine, spinner and what is left of the propeller.
    box(-3.8, -2.4, 0.05, 1.1, -0.6, 0.6, { all: 'favela_cream', nx: 'favela_drain' }, { texScale: 4 }),
    box(-4, -3.8, 0.42, 0.74, -0.16, 0.16, 'favela_red_cement'), box(-3.92, -3.84, 0.5, 0.66, -1.1, 0.4, 'favela_drain'),
    // The body narrows towards the tail.
    box(1.9, 3.7, 0.4, 1.7, -0.58, 0.58, 'favela_cream', { texScale: 4 }), box(3.7, 5.4, 0.75, 1.5, -0.36, 0.36, 'favela_cream', { texScale: 4 }),
    box(5.4, 6.8, 0.95, 1.35, -0.18, 0.18, 'favela_cream', { texScale: 4 }),
    box(5.9, 6.9, 1.35, 3.1, -0.06, 0.06, 'favela_red_cement'), box(5.9, 6.6, 1.2, 1.3, -1.9, 1.9, 'favela_cream'),
    // The wing lies on the roof.
    box(-1.3, 0.3, 1.9, 2.08, -0.8, 5.6, 'favela_cream', { texScale: 4 }), box(-1.3, 0.3, 1.9, 2.08, -1.3, -0.8, 'favela_cream'),
  ],
  kombi: [
    box(-2, 2, 0, 0.5, -0.75, 0.75, 'favela_tin'),
    box(-2.25, 2.25, 0.5, 1.25, -1, 1, 'favela_turquoise'),
    box(-2.25, 2, 1.25, 1.75, -1, 1, { all: 'favela_tin', px: 'favela_window', nx: 'favela_window' }, { texScale: 0.5 }),
    box(-2.25, 2, 1.75, 2, -1, 1, 'favela_cream'),
    ...[-1.5, 1.5].flatMap((x) => [-1.125, 1.125].map((z) => box(x - 0.375, x + 0.375, 0, 0.625, z - 0.125, z + 0.125, 'favela_drain'))),
  ],
  /** What is left of a car, its bonnet towards -x. */
  wreck: [
    box(-2.1, 2.1, 0.25, 0.9, -0.85, 0.85, 'centro_rust'),
    box(-0.86, 1.26, 0.9, 1.4, -0.72, 0.72, 'ceiling'),
    ...[-0.9, 0.2, 1.22].flatMap((x) => [-0.76, 0.68].map((z) => box(x, x + 0.08, 0.9, 1.4, z, z + 0.08, 'centro_rust'))),
    box(-0.95, 1.35, 1.4, 1.48, -0.78, 0.78, 'centro_rust'),
    ...[-1.4, 1.35].flatMap((x) => [-0.8, 0.8].map((z) => box(x - 0.3, x + 0.3, 0, 0.55, z - 0.1, z + 0.1, 'ceiling'))),
  ],
  /** A city bus to walk through, 11 m long, with two doors on its +z side and its windows gone. Front towards -x. */
  bus: [
    box(-5.5, 5.5, 0.15, 0.4, -1.3, 1.3, { all: 'centro_rust', top: 'favela_drain' }),
    // Sides below the windows, the posts between them, and the roof.
    box(-5.5, 5.5, 0.4, 1.3, -1.3, -1.2, 'favela_ochre'), ...[[-5.5, -4.7], [-3.3, 1], [2.4, 5.5]].map(([a, b]) => box(a, b, 0.4, 1.3, 1.2, 1.3, 'favela_ochre')),
    box(-5.5, -5.4, 0.4, 1.3, -1.2, 1.2, 'favela_ochre'), box(5.4, 5.5, 0.4, 2.6, -1.2, 1.2, 'centro_rust'),
    ...[-5.5, -3.4, -1.3, 0.8, 2.9, 5.4].map((x) => box(x, x + 0.1, 1.3, 2.6, -1.3, -1.2, 'centro_rust')),
    ...[-5.5, -4.8, -3.3, -1.2, 0.9, 2.4, 5.4].map((x) => box(x, x + 0.1, 1.3, 2.6, 1.2, 1.3, 'centro_rust')),
    box(-5.5, 5.5, 2.6, 2.75, -1.3, 1.3, { all: 'favela_ochre', top: 'centro_rust', bottom: 'favela_tin' }),
    ...[-2.6, -1.4, -0.2, 1, 2.2, 3.4, 4.6].map((x) => box(x, x + 0.45, 0.4, 1.35, -1.15, -0.3, 'favela_blue')),
    ...[-3.9, 3.6].flatMap((x) => [-1.2, 1.2].map((z) => box(x - 0.45, x + 0.45, 0, 0.8, z - 0.13, z + 0.13, 'ceiling'))),
  ],
  /** The special police's armoured lorry, its bonnet towards -x. The back is open: a place to hide. */
  caveirao: [
    box(-3, 3, 0.5, 0.75, -1.15, 1.15, 'ceiling'), box(-3.1, -1.9, 0.75, 1.75, -1.05, 1.05, 'asphalt'), box(-3.25, -3.1, 0.45, 0.95, -1.2, 1.2, 'praia_rust'),
    box(-1.9, -0.9, 0.75, 2.6, -1.15, 1.15, 'asphalt'), box(-1.93, -1.9, 1.85, 2.3, -0.9, 0.9, 'favela_window', { texScale: 0.9 }),
    ...[-1.15, 1.03].map((z) => box(-0.9, 3, 0.75, 2.6, z, z + 0.12, 'asphalt')), box(-1.9, 3, 2.6, 2.7, -1.15, 1.15, 'asphalt'),
    // Slits to shoot through, a hatch and a stripe along its sides.
    ...[-0.2, 0.9, 2].flatMap((x) => [-1.17, 1.15].map((z) => box(x, x + 0.5, 1.8, 1.95, z, z + 0.02, 'ceiling', { collide: false }))),
    ...[-1.17, 1.15].map((z) => box(-0.9, 3, 1.2, 1.35, z, z + 0.02, 'favela_red_cement', { collide: false })), box(0.4, 1.4, 2.7, 2.95, -0.5, 0.5, 'ceiling'),
    ...[-2.2, 1.9].flatMap((x) => [-1.1, 1.1].map((z) => box(x - 0.5, x + 0.5, 0, 1, z - 0.18, z + 0.18, 'ceiling'))),
  ],
  /** Four tyres on top of each other. */
  tyres: [0, 1, 2, 3].map((i): Block => ({ shape: 'cylinder', at: [(i % 2) * 0.06, i * 0.25, (i % 3) * 0.04], yaw: i * 17, size: [0.85, 0.25, 0.85], sides: 9, taper: 0.86, tex: 'ceiling', texScale: 1 })),
  /** Three metres of sandbags, chest high when crouched. */
  sandbags: [0, 1, 2].flatMap((row) => [0, 1, 2, 3].filter((i) => row < 2 || i < 3).map((i): Block => (
    { shape: 'box', at: [-1.13 + i * 0.75 + (row % 2) * 0.06 + (row === 2 ? 0.37 : 0), row * 0.36, (i % 2) * 0.05], yaw: (i % 2) * 4 - 2, size: [0.74, 0.36, 0.6 - row * 0.06], tex: 'centro_gravel', texScale: 1.5 }))),
  /** A market stall: counter, four posts and a tin roof. */
  stall: [
    box(-1.5, 1.5, 0, 1, -0.25, 0.25, { all: 'favela_boards', top: 'favela_tin' }),
    ...[-1.625, 1.625].flatMap((x) => [-1.125, 1.125].map((z) => box(x - 0.125, x + 0.125, 0, 2.5, z - 0.125, z + 0.125, 'favela_boards'))),
    box(-2, 2, 2.5, 2.75, -1.5, 1.5, { all: 'favela_tin', bottom: 'favela_rafters' }),
  ],
};

export const light = (at: V3, intensity: number, radius: number, color = '#ffac55', flicker?: number): MapEntity =>
  ({ type: 'light', at, color, intensity, radius, ...(flicker ? { flicker } : {}) });
