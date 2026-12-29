import type { EnemyKind } from '../enemies';
import type { PickupKind } from '../pickups';
import type { Block, MapDef, MapEntity, TexSet, V3 } from '../../world/mapFormat';

/**
 * Laje: the combat test arena. A night-time corner of the favela, x east and z south, about 52 x 45 m.
 * West: the 40 m range. South-west: the yard. North: a terrace 4 m up, reached by the slide ramp and three stairs.
 * Middle: the alley and the two-storey house. East: the back court. All collision is on a 0.25 m grid; only the
 * decorative panels and floor markings are thinner.
 */

type Extra = { texScale?: number; collide?: boolean; blocksShots?: boolean; note?: string };
type Tex = string | TexSet;

/** Box from its extents rather than centre and size. */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tex: Tex, extra: Extra = {}): Block {
  return { shape: 'box', at: [(x0 + x1) / 2, y0, (z0 + z1) / 2], size: [x1 - x0, y1 - y0, z1 - z0], tex, ...extra };
}

/** A ground slab, top at y=0. */
const ground = (x0: number, x1: number, z0: number, z1: number, tex: string): Block =>
  box(x0, x1, -0.5, 0, z0, z1, { all: 'favela_concrete', top: tex });

/** The way a wall face looks: n is -Z, s is +Z, e is +X, w is -X. */
type Dir = 'n' | 's' | 'e' | 'w';
const PANEL_DEPTH = 0.05;

/**
 * A picture (window, door, meter...) stuck on a wall. `line` is the wall face's coordinate, `along` the centre along
 * the wall. texScale equals the size, so the picture appears exactly once.
 */
function panel(dir: Dir, line: number, along: number, y: number, size: number, tex: string, back = 'favela_concrete'): Block {
  const front = { n: 'nz', s: 'pz', e: 'px', w: 'nx' }[dir];
  const sign = dir === 's' || dir === 'e' ? 1 : -1;
  const [lo, hi] = [Math.min(line, line + sign * PANEL_DEPTH), Math.max(line, line + sign * PANEL_DEPTH)];
  const [a, b] = [along - size / 2, along + size / 2];
  const set: TexSet = { all: back, [front]: tex };
  const extra = { texScale: size, collide: false };
  return dir === 'n' || dir === 's' ? box(a, b, y, y + size, lo, hi, set, extra) : box(lo, hi, y, y + size, a, b, set, extra);
}

/** [offset from the segment's middle, bottom y, size, texture] */
type Deco = [number, number, number, string];
interface House {
  w: number;
  h: number;
  tex: string;
  /** How far this house stands proud of the line. */
  out?: number;
  deco?: Deco[];
}

const painted = (tex: string) => !/brick|block/.test(tex);

/**
 * A row of house fronts along a line, each its own height, colour and depth, with a tin eave. They face `dir` and
 * extend `depth` metres behind the line. `start` is the low x or z end.
 */
function facades(dir: Dir, line: number, start: number, houses: House[], depth = 3): Block[] {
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
    blocks.push(slab(a, a + w, 0, h, line - sign * depth, face, tex, painted(tex) ? { texScale: 3 } : {}));
    blocks.push(slab(a, a + w, h, h + 0.25, face - sign * 1, face + sign * 0.25, 'favela_tin'));
    for (const [off, y, size, pic] of deco) blocks.push(panel(dir, face, a + w / 2 + off, y, size, pic, tex));
    a += w;
  }
  return blocks;
}

/** A hole in a wall, in world coordinates along it: [from, to, bottom, top] with bottom and top above the floor. */
type Hole = [number, number, number, number];

/** Wall running east-west, occupying z0..z0+0.25. `north` and `south` are the textures of those faces. */
function wallEW(x0: number, x1: number, z0: number, y: number, h: number, holes: Hole[], north: string, south: string): Block {
  return {
    shape: 'wall', at: [(x0 + x1) / 2, y, z0 + 0.125], size: [x1 - x0, h, 0.25], tex: { all: north, nz: north, pz: south },
    texScale: 3, openings: holes.map(([a, b, lo, hi]) => ({ x: a - x0, y: lo, w: b - a, h: hi - lo })),
  };
}

/** Wall running north-south, occupying x0..x0+0.25. Turned 90 degrees, so its local left end is the south one. */
function wallNS(z0: number, z1: number, x0: number, y: number, h: number, holes: Hole[], west: string, east: string): Block {
  return {
    shape: 'wall', at: [x0 + 0.125, y, (z0 + z1) / 2], yaw: 90, size: [z1 - z0, h, 0.25], tex: { all: west, nz: west, pz: east },
    texScale: 3, openings: holes.map(([a, b, lo, hi]) => ({ x: z1 - b, y: lo, w: b - a, h: hi - lo })),
  };
}

const crate = (x: number, y: number, z: number, yaw = 0, size = 1): Block =>
  ({ shape: 'box', at: [x, y, z], size: [size, size, size], yaw, tex: 'favela_crates', texScale: size });
const woodCrate = (x: number, y: number, z: number, yaw = 0, size = 1): Block =>
  ({ shape: 'box', at: [x, y, z], size: [size, size, size], yaw, tex: 'wood_crate', texScale: size });

const tank = (x: number, y: number, z: number): Block[] => [
  { shape: 'box', at: [x, y, z], size: [2.5, 0.25, 2.5], tex: 'favela_concrete' },
  { shape: 'cylinder', at: [x, y + 0.25, z], size: [2, 1.75, 2], sides: 12, tex: { all: 'favela_blue', top: 'favela_tin' } },
  { shape: 'cylinder', at: [x, y + 2, z], size: [2.25, 0.25, 2.25], sides: 12, tex: 'favela_blue' },
];

const stairTex: TexSet = { all: 'favela_brick', top: 'favela_cement', pz: 'favela_riser' };
/** Stairs rising towards `up`, 0.25 m rise and run. (x, z) is the centre of the footprint. */
function stairs(up: Dir, x: number, z: number, width: number, rise: number, tex: TexSet = stairTex): Block {
  const yaw = { n: 0, w: 90, s: 180, e: -90 }[up];
  return { shape: 'stairs', at: [x, 0, z], yaw, size: [width, rise, rise], steps: rise * 4, tex, texScale: 1 };
}

const prefabs: Record<string, Block[]> = {
  kombi: [
    box(-2, 2, 0, 0.5, -0.75, 0.75, 'favela_tin'),
    box(-2.25, 2.25, 0.5, 1.25, -1, 1, 'favela_turquoise'),
    box(-2.25, 2, 1.25, 1.75, -1, 1, { all: 'favela_tin', px: 'favela_window', nx: 'favela_window' }, { texScale: 0.5 }),
    box(-2.25, 2, 1.75, 2, -1, 1, 'favela_cream'),
    ...[-1.5, 1.5].flatMap((x) => [-1.125, 1.125].map((z) => box(x - 0.375, x + 0.375, 0, 0.625, z - 0.125, z + 0.125, 'favela_drain'))),
  ],
  /** A market stall: counter, four posts and a tin roof. */
  stall: [
    box(-1.5, 1.5, 0, 1, -0.25, 0.25, { all: 'favela_boards', top: 'favela_tin' }),
    ...[-1.625, 1.625].flatMap((x) => [-1.125, 1.125].map((z) => box(x - 0.125, x + 0.125, 0, 2.5, z - 0.125, z + 0.125, 'favela_boards'))),
    box(-2, 2, 2.5, 2.75, -1.5, 1.5, { all: 'favela_tin', bottom: 'favela_rafters' }),
  ],
};

const groundBlocks: Block[] = [
  ground(-30, -25, -22.5, 22.5, 'favela_concrete'),
  ground(-25, -7, -22.5, 1, 'favela_cement'),
  ground(-25, -1, 1, 19, 'favela_cement'),
  ground(-7, 14, -22.5, 1, 'favela_wet'),
  ground(-1, 9, 1, 3, 'favela_cement'),
  ground(-1, 9, 3, 15, 'favela_ceramic'),
  ground(-1, 9, 15, 19, 'favela_cement'),
  ground(9, 22, 1, 19, 'favela_patio'),
  ground(14, 22, -22.5, 1, 'favela_cement'),
];

const perimeter: Block[] = [
  // West: behind the range.
  ...facades('e', -30, -22.5, [
    { w: 6, h: 10, tex: 'favela_brick', deco: [[0, 3.5, 2, 'favela_window_lit'], [1.75, 0, 1.5, 'favela_meter']] },
    { w: 7, h: 11.5, tex: 'favela_blue', out: 0.25, deco: [[-1.5, 3, 2.5, 'favela_lamp'], [1.75, 6, 2, 'favela_ac']] },
    { w: 5, h: 9, tex: 'favela_cream', deco: [[0, 3, 2, 'favela_curtains'], [0, 0, 2.5, 'favela_shutter']] },
    { w: 6.5, h: 10.5, tex: 'favela_block', out: 0.25, deco: [[-1, 0, 2.5, 'favela_gate'], [1.75, 2.5, 1.5, 'favela_breakers']] },
    { w: 7, h: 9.5, tex: 'favela_coral', deco: [[-1.5, 3.25, 2, 'favela_flowers'], [1.5, 3.5, 2, 'favela_laundry'], [2, 0, 2.5, 'favela_shutter']] },
    { w: 6, h: 11, tex: 'favela_ochre', out: 0.25, deco: [[-1, 0, 2.5, 'favela_shutter'], [1.25, 4, 2, 'favela_shutter']] },
    { w: 7.5, h: 10, tex: 'favela_turquoise', deco: [[-2, 3, 2, 'favela_fan'], [1.5, 0, 2.5, 'favela_shutter'], [1.5, 6, 2, 'favela_fan']] },
  ]),
  // North: beyond the terrace.
  ...facades('s', -22.5, -30, [
    { w: 5, h: 10, tex: 'favela_plaster', deco: [[-1, 3.25, 2, 'favela_window'], [1.25, 0, 2.5, 'favela_door']] },
    { w: 5, h: 11, tex: 'favela_brick', out: 0.25, deco: [[0, 3.5, 2, 'favela_window_lit'], [0, 7, 2, 'favela_window_lit']] },
    { w: 4.5, h: 10, tex: 'favela_blue', deco: [[0, 2.75, 2.5, 'favela_lamp']] },
    { w: 6.5, h: 12, tex: 'favela_coral', out: 0.25, deco: [[-1, 4, 2.5, 'favela_shutter'], [1.5, 7.5, 2, 'favela_flowers']] },
    { w: 7, h: 11, tex: 'favela_brick', deco: [[-2, 4, 2.5, 'favela_shutter'], [1.5, 7.25, 2, 'favela_window_lit']] },
    { w: 5.5, h: 12, tex: 'favela_cream', out: 0.25, deco: [[0, 6, 2, 'favela_curtains'], [0, 3.5, 2, 'favela_shutter']] },
    { w: 6.5, h: 10.5, tex: 'favela_plaster', deco: [[-1.5, 4, 2.5, 'favela_door'], [1.5, 6.75, 2, 'favela_window']] },
    { w: 6, h: 11.5, tex: 'favela_turquoise', out: 0.25, deco: [[0, 6, 2, 'favela_fan'], [1, 3.5, 2, 'favela_shutter']] },
    { w: 6, h: 10, tex: 'favela_block', deco: [[0, 4, 2.5, 'favela_gate']] },
  ]),
  // South: behind the yard and back court.
  ...facades('n', 19, -25, [
    { w: 7, h: 10, tex: 'favela_ochre', deco: [[-1.5, 0, 2.5, 'favela_shutter'], [1.5, 3.5, 2, 'favela_shutter']] },
    { w: 6, h: 9, tex: 'favela_brick', out: 0.25, deco: [[0, 3.25, 2, 'favela_window_lit'], [-2, 0, 1.5, 'favela_meter']] },
    { w: 6, h: 11, tex: 'favela_turquoise', deco: [[0, 0, 2.5, 'favela_gate'], [0, 3, 2, 'favela_fan']] },
    { w: 7, h: 9.5, tex: 'favela_coral', out: 0.25, deco: [[-1.5, 3.25, 2, 'favela_flowers'], [1.5, 3.25, 2, 'favela_laundry']] },
    { w: 5, h: 10.5, tex: 'favela_plaster', deco: [[0, 0, 2.5, 'favela_door'], [0, 3.25, 2, 'favela_window']] },
    { w: 6, h: 9, tex: 'favela_blue', out: 0.25, deco: [[-1, 2.75, 2.5, 'favela_lamp'], [1.75, 3.5, 2, 'favela_ac']] },
    { w: 5, h: 11, tex: 'favela_cream', deco: [[0, 3, 2, 'favela_curtains']] },
    { w: 5, h: 10, tex: 'favela_brick', deco: [[0, 3.5, 2, 'favela_window_lit']] },
  ], 6.5),
  ...facades('n', 22.5, -30, [{ w: 5, h: 9.5, tex: 'favela_coral', deco: [[-1, 0, 2.5, 'favela_shutter'], [0, 3.5, 2, 'favela_flowers']] }]),
  // East.
  ...facades('w', 22, -22.5, [
    { w: 7, h: 11, tex: 'favela_brick', deco: [[0, 7, 2, 'favela_window_lit']] },
    { w: 6.5, h: 12, tex: 'favela_cream', out: 0.25, deco: [[0, 6, 2, 'favela_curtains']] },
    { w: 6, h: 9.5, tex: 'favela_blue', deco: [[-1, 2.75, 2.5, 'favela_lamp'], [1.5, 0, 2.5, 'favela_shutter']] },
    { w: 7, h: 11, tex: 'favela_ochre', out: 0.25, deco: [[-1.5, 0, 2.5, 'favela_shutter'], [1.5, 3.5, 2, 'favela_shutter']] },
    { w: 5, h: 9, tex: 'favela_plaster', deco: [[0, 0, 2.5, 'favela_door'], [0, 3.25, 2, 'favela_window']] },
    { w: 5, h: 10.5, tex: 'favela_coral', out: 0.25, deco: [[0, 3.5, 2, 'favela_laundry']] },
    { w: 5, h: 9.5, tex: 'favela_block', deco: [[0, 0, 2.5, 'favela_gate'], [1.5, 3, 1.5, 'favela_breakers']] },
  ]),
];

const lowWallTex: TexSet = { all: 'favela_brick', top: 'favela_concrete' };
const range: Block[] = [
  // Low walls between the range and the rest, with gaps wide enough to run through.
  ...[[-16, -11], [-8, -2], [2, 7], [11, 16]].map(([a, b]) => box(-25, -24.75, 0, 1, a, b, lowWallTex)),
  // Distance marks at 10, 20, 30 and 40 m.
  ...[9.5, -0.5, -10.5, -20.5].map((z) => box(-29.75, -25.25, 0, 0.02, z - 0.125, z + 0.125, 'hazard_stripe', { texScale: 0.5, collide: false })),
];

const yard: Block[] = [
  { shape: 'prefab', name: 'kombi', at: [-17.5, 0, 9], yaw: 30 },
  ...tank(-6.5, 0, 12.5),
  crate(-12.5, 0, 11), crate(-11.5, 0, 11.25, 15), crate(-12.25, 1, 11, 30),
  woodCrate(-20.5, 0, 14.5, 0, 1.25), woodCrate(-19.25, 0, 14.25, 15), woodCrate(-3.5, 0, 17, 45),
  crate(-3.5, 0, 5.5, 15), crate(-22, 0, 4, 45),
  box(-16, -11.5, 0, 1.25, 15, 15.5, lowWallTex),
  box(-6.25, -5.75, 0, 1, 4.5, 8, lowWallTex),
  box(-22.5, -19.5, 0, 1, 10, 10.5, lowWallTex),
  box(-15, -14, 0, 1, 4, 6, { all: 'favela_block', top: 'favela_concrete' }),
];

const course: Block[] = [
  // Mantle ledges: 0.75, 1.0, 1.5, 2.0, then 1.0 more onto the roof.
  ...[0.75, 1, 1.5, 2].map((h, i) =>
    box(-23 + i * 2, -21 + i * 2, 0, h, -3, -1, { all: i % 2 ? 'favela_block' : 'favela_concrete', top: 'favela_red_cement' })),
  // Two roofs with a 4.5 m gap between them.
  box(-22, -15, 0, 3, -8, -3, { all: 'favela_brick', top: 'favela_red_cement' }),
  box(-22, -15, 0, 3, -17.5, -12.5, { all: 'favela_ochre', top: 'favela_red_cement' }, { texScale: 3 }),
  panel('n', -8, -18.5, 0, 2.5, 'favela_shutter'),
  panel('s', -12.5, -20, 0, 2.5, 'favela_shutter'),
  panel('w', -22, -5.5, 0.5, 2, 'favela_window_lit', 'favela_brick'),
  // Stairs from the range side up to the terrace.
  stairs('e', -17, -18.75, 2.5, 4),
];

const terraceTex = (side: string): TexSet => ({ all: side, top: 'favela_cement' });
const parapet = (x0: number, x1: number) => box(x0, x1, 4, 5, -14.25, -14, lowWallTex);
const terrace: Block[] = [
  box(-15, -5, 0, 4, -22.5, -14, terraceTex('favela_brick')),
  box(-5, 8, 0, 4, -22.5, -14, terraceTex('favela_block')),
  box(8, 11, 0, 4, -22.5, -18, terraceTex('favela_block')),
  box(11, 22, 0, 4, -22.5, -14, terraceTex('favela_brick')),
  parapet(-15, -13), parapet(14, 17), parapet(20, 22),
  // The long slide: 4 m down over 15 m into the yard.
  { shape: 'ramp', at: [-10, 0, -6.5], size: [6, 4, 15], tex: { all: 'favela_brick', top: 'favela_cement' } },
  // The alley's stairs and the back court's stairs.
  stairs('n', 9.5, -16, 3, 4),
  stairs('n', 18.5, -12, 3, 4),
  // Cover up top.
  ...tank(-1, 4, -19.5),
  box(2, 5, 4, 5, -17, -16.5, lowWallTex),
  box(-9, -6, 4, 5, -17.5, -17, lowWallTex),
  crate(14.5, 4, -17.5, 15), crate(15.5, 4, -17.25), crate(-13, 4, -20, 30),
  box(17, 20, 4, 6.5, -20.5, -18, { all: 'favela_tin', top: 'favela_tin' }),
  panel('s', -18, 18.5, 4, 2, 'favela_wood_door', 'favela_tin'),
];

const alley: Block[] = [
  // West of the first leg.
  box(-7, -4, 0, 7.5, -14, -6, 'favela_turquoise', { texScale: 3 }),
  box(-7, -4, 0, 8, -6, 1, 'favela_ochre', { texScale: 3 }),
  // North of the second leg; its east end is the angled wall of the third.
  box(-4, 1, 0, 7.5, -14, -8.75, 'favela_blue', { texScale: 3 }),
  { shape: 'prism', at: [1, 0, -8.75], points: [[0, 0], [4, 0], [7, -5.25], [0, -5.25]], height: 8, tex: 'favela_coral', texScale: 3 },
  // East side of the third leg.
  { shape: 'prism', at: [6.75, 0, -6], points: [[0, 0], [4.5, -8], [7.25, -8], [7.25, 0]], height: 7.5, tex: 'favela_cream', texScale: 3 },
  // Between the alley and the house side, with a way through.
  box(-1.25, 3.5, 0, 7, -6, 1, 'favela_plaster', { texScale: 3 }),
  box(6, 14, 0, 7.5, -6, 1, 'favela_brick'),
  // Drain grates down the middle.
  ...([[-2.625, 0], [-2.625, -3], [-2.625, -6.5], [1, -7.375], [5, -7.375], [8.5, -10.5]] as const)
    .map(([x, z]) => box(x - 0.5, x + 0.5, 0, 0.02, z - 0.5, z + 0.5, 'favela_drain', { texScale: 1, collide: false })),
  // Fronts.
  panel('e', -4, -2, 0, 2.5, 'favela_shutter'),
  panel('e', -4, -4.5, 3.25, 2, 'favela_shutter'),
  panel('e', -4, -11, 3, 2, 'favela_fan', 'favela_turquoise'),
  panel('w', -1.25, -3.5, 2.75, 2, 'favela_window', 'favela_plaster'),
  panel('s', -8.75, -1.5, 0, 2.5, 'favela_lamp', 'favela_blue'),
  panel('s', -8.75, 2.5, 0.75, 2, 'favela_laundry', 'favela_coral'),
  panel('n', -6, 1, 0, 2.5, 'favela_door', 'favela_plaster'),
  panel('n', -6, 7.5, 0, 1.5, 'favela_meter', 'favela_brick'),
  panel('n', -6, 7.5, 3, 2, 'favela_window_lit', 'favela_brick'),
  panel('s', 1, -5.5, 0, 2.5, 'favela_shutter'),
  panel('s', 1, -5.5, 3.5, 2, 'favela_shutter'),
  panel('s', 1, 1, 3.25, 2, 'favela_window', 'favela_plaster'),
  panel('s', 1, 7.5, 3.25, 2, 'favela_window_lit', 'favela_brick'),
  panel('s', 1, 11.5, 0, 2.5, 'favela_gate'),
];

const slabTex: TexSet = { all: 'favela_concrete', top: 'favela_boards', bottom: 'favela_ceiling' };
const roofTex: TexSet = { all: 'favela_concrete', top: 'favela_red_cement', bottom: 'favela_ceiling' };
const house: Block[] = [
  // Ground floor: north and south rooms.
  wallNS(3, 15, -1, 0, 2.75, [[5, 6.5, 1, 2.25], [11, 12.25, 0, 2.25], [13, 14.25, 1, 2.25]], 'favela_coral', 'favela_cream'),
  wallNS(3, 15, 8.75, 0, 2.75, [[10, 11.25, 0, 2.25], [12.5, 14, 1, 2.25]], 'favela_cream', 'favela_coral'),
  wallEW(-0.75, 8.75, 3, 0, 2.75, [[1, 2.25, 0, 2.25], [4, 5.5, 1, 2.25]], 'favela_coral', 'favela_cream'),
  wallEW(-0.75, 8.75, 14.75, 0, 2.75, [[0.25, 1.75, 1, 2.25]], 'favela_cream', 'favela_coral'),
  wallEW(-0.75, 8.75, 9, 0, 2.75, [[2.5, 3.75, 0, 2.25], [5.5, 7, 1, 2]], 'favela_cream', 'favela_cream'),
  // First floor, with the stairwell left open.
  box(-1, 7.25, 2.75, 3, 3, 15, slabTex),
  box(7.25, 9, 2.75, 3, 3, 4.75, slabTex),
  box(7.25, 9, 2.75, 3, 7.75, 15, slabTex),
  box(8.75, 9, 2.75, 3, 4.75, 7.75, slabTex),
  stairs('n', 8, 6.25, 1.5, 3, { all: 'favela_concrete', top: 'favela_boards', pz: 'favela_riser' }),
  box(7, 7.25, 3, 4, 5.25, 7.75, 'favela_boards'),
  box(7, 8.75, 3, 4, 7.75, 8, 'favela_boards'),
  // Upper walls.
  wallNS(3, 15, -1, 3, 2.75, [[5, 6.5, 1, 2.25], [10, 11.25, 0, 2.25], [13.25, 14.5, 1, 2.25]], 'favela_turquoise', 'favela_plaster'),
  wallNS(3, 15, 8.75, 3, 2.75, [[11, 12.5, 1, 2.25]], 'favela_plaster', 'favela_turquoise'),
  wallEW(-0.75, 8.75, 3, 3, 2.75, [[2, 3.5, 1, 2.25]], 'favela_turquoise', 'favela_plaster'),
  wallEW(-0.75, 8.75, 14.75, 3, 2.75, [[0.25, 1.75, 1, 2.25]], 'favela_plaster', 'favela_turquoise'),
  wallEW(-0.75, 8.75, 9, 3, 2.75, [[1, 2.25, 0, 2.25], [4.5, 6, 1, 2.25]], 'favela_plaster', 'favela_plaster'),
  // Balcony over the yard.
  box(-2.5, -1, 2.75, 3, 8, 13, roofTex),
  box(-2.5, -2.25, 3, 4, 8, 13, lowWallTex),
  box(-2.25, -1, 3, 4, 8, 8.25, lowWallTex),
  box(-2.25, -1, 3, 4, 12.75, 13, lowWallTex),
  // The laje and its parapet, open where the stairs arrive (south) and to drop off (east).
  box(-1, 9, 5.75, 6, 3, 15, roofTex),
  box(-1, -0.75, 6, 7, 3, 15, lowWallTex),
  box(8.75, 9, 6, 7, 3, 8, lowWallTex),
  box(8.75, 9, 6, 7, 10, 15, lowWallTex),
  box(-0.75, 8.75, 6, 7, 3, 3.25, lowWallTex),
  box(-0.75, 2.5, 6, 7, 14.75, 15, lowWallTex),
  box(4, 8.75, 6, 7, 14.75, 15, lowWallTex),
  // Outside stairs: up from the back court to a landing level with the roof.
  stairs('w', 7, 15.75, 1.5, 6),
  box(2.5, 4, 0, 6, 15, 16.5, { all: 'favela_brick', top: 'favela_cement' }),
  ...tank(1, 6, 5),
  // Fittings and fronts.
  panel('w', -1, 8, 0.25, 2, 'favela_flowers', 'favela_coral'),
  panel('w', -1, 4, 0, 1.5, 'favela_meter', 'favela_brick'),
  panel('w', -1, 8, 3, 2, 'favela_fan', 'favela_turquoise'),
  panel('n', 3, 7.25, 0, 2.5, 'favela_shutter'),
  panel('e', 9, 5.5, 0.25, 2.5, 'favela_shutter'),
  panel('e', 9, 7, 3.25, 2, 'favela_laundry', 'favela_turquoise'),
  panel('s', 3.25, 3.25, 0, 1.5, 'favela_pictures', 'favela_cream'),
  panel('n', 9, 0.5, 0, 2, 'favela_books', 'favela_cream'),
  box(5.5, 7.5, 0, 1, 11.5, 12.25, { all: 'favela_wood_door', top: 'favela_boards' }, { texScale: 1 }),
  crate(1, 0, 4.25, 0),
  woodCrate(2, 3, 13.5, 15),
  { shape: 'box', at: [3.5, 2.625, 6], size: [0.5, 0.125, 0.5], tex: { all: 'favela_ceiling', bottom: 'favela_ceiling_lamp' }, texScale: 0.5, collide: false },
  { shape: 'box', at: [3.5, 2.625, 12], size: [0.5, 0.125, 0.5], tex: { all: 'favela_ceiling', bottom: 'favela_ceiling_lamp' }, texScale: 0.5, collide: false },
  { shape: 'box', at: [3.5, 5.625, 8], size: [0.5, 0.125, 0.5], tex: { all: 'favela_ceiling', bottom: 'favela_ceiling_lamp' }, texScale: 0.5, collide: false },
];

const backCourt: Block[] = [
  { shape: 'prefab', name: 'stall', at: [15.5, 0, 9.5], yaw: 90 },
  ...tank(19.5, 0, 15.5),
  crate(12, 0, 5), crate(13, 0, 5.25, 15), crate(12.25, 1, 5, 30),
  woodCrate(19, 0, 4, 45, 1.25),
  box(11, 14, 0, 1.25, 12.5, 13, lowWallTex),
  box(17.5, 20, 0, 1, 7.5, 8, lowWallTex),
  // A kiosk that breaks the long corridor north.
  box(14, 16.5, 0, 2.5, -5, -2, { all: 'favela_plaster', top: 'favela_tin' }),
  box(14, 16.75, 2.5, 2.75, -5.25, -1.75, 'favela_tin'),
  panel('e', 16.5, -3.5, 0, 2.5, 'favela_shutter'),
  crate(20.5, 0, -7, 15),
];

const light = (at: V3, intensity: number, radius: number, color = '#ffac55', flicker?: number): MapEntity =>
  ({ type: 'light', at, color, intensity, radius, ...(flicker ? { flicker } : {}) });
const dummy = (at: V3, yaw: number): MapEntity => ({ type: 'target', kind: 'dummy', at, yaw });
const foe = (enemy: EnemyKind, at: V3, yaw: number): MapEntity => ({ type: 'enemy_spawn', enemy, at, yaw });
const supply = (item: PickupKind, at: V3): MapEntity => ({ type: 'pickup', item, at });
const plate = (at: V3, travel?: number): MapEntity => ({ type: 'target', kind: 'plate', at, yaw: 0, ...(travel ? { travel } : {}) });

/** Practice turret zone in the back court: hazard stripes on the ground show where it shoots. */
const ZONE = { at: [14, 0, 14] as V3, size: [7, 3, 6] as V3 };
const stripes: Block[] = ([[0, -3, 7, 0.25], [0, 3, 7, 0.25], [-3.5, 0, 0.25, 6], [3.5, 0, 0.25, 6]] as const).map(([x, z, w, d]) => ({
  shape: 'box', at: [ZONE.at[0] + x, 0, ZONE.at[2] + z], size: [w, 0.02, d], tex: 'hazard_stripe', texScale: 1, collide: false, note: 'turret zone',
}));

const entities: MapEntity[] = [
  { type: 'turret', at: [21, 0, 8], yaw: 225, zone: ZONE },
  { type: 'player_start', at: [-27, 0, 19.5], yaw: 0 },
  plate([-27, 0, 9.5]),
  plate([-28.25, 0, -0.5], 1.5),
  plate([-25.75, 0, -10.5]),
  plate([-28.5, 0, -20.5], 2),
  dummy([-29.25, 0, 13], 180),
  dummy([-25.75, 0, 12.5], 180),
  dummy([-22, 0, 17.5], 90),
  // House: one on each floor, one watching the back court, a Sprinter on the terrace. They wait until they notice you.
  foe('possessed', [4.25, 0, 12], 90),
  foe('possessed', [2.75, 3, 6], 180),
  foe('possessed', [16, 0, 4], 0),
  foe('sprinter', [3, 4, -19], 180),

  supply('smg_ammo', [-23.5, 0, 17.5]),
  supply('shells', [-23.5, 0, 16.5]),
  supply('plate', [-0.25, 0, 13.75]),
  supply('medkit', [6.5, 0, 13.25]),
  supply('smg_ammo', [12.5, 0, 14]),
  supply('shells', [-8, 4, -16]),
  supply('plate', [6, 6, 12]),

  light([-28.25, 4, 11], 22, 14),
  light([-28.25, 4, -13], 22, 14, '#ffac55', 0.15),
  light([-14, 4, 17], 26, 16),
  light([-3, 4, 10], 18, 12, '#ffb866'),
  light([3.5, 2.25, 6], 6, 8, '#ffcf8a'),
  light([3.5, 2.25, 12], 6, 8, '#ffcf8a'),
  light([3.5, 5.25, 8], 9, 11, '#ffcf8a'),
  light([-2.25, 3.5, -3], 10, 11),
  light([2.5, 3.5, -7.5], 12, 11, '#ffac55', 0.2),
  light([-18.5, 4.5, -10], 22, 14),
  light([-4, 7, -18], 24, 15),
  light([15.5, 4, 9.5], 18, 13),
  light([19, 4.5, -6], 22, 14),
  light([9.5, 5, -13], 10, 11),
];

export const laje: MapDef = {
  version: 1,
  name: 'laje',
  sky: 'favela_sky',
  ambient: { sky: '#8794b8', ground: '#5c5048', intensity: 0.95 },
  // The moon in the panorama hangs in the east.
  sun: { color: '#b4c6ee', intensity: 2.5, dir: [-0.55, -0.75, -0.35] },
  fog: { color: '#10131f', near: 25, far: 110 },
  prefabs,
  blocks: [...groundBlocks, ...perimeter, ...range, ...yard, ...course, ...terrace, ...alley, ...house, ...backCourt, ...stripes],
  entities,
};
