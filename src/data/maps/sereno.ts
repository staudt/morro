import type { ContainerKind } from '../loot';
import type { EnemyKind } from '../enemies';
import type { PickupKind } from '../pickups';
import type { Block, MapDef, MapEntity, TexSet } from '../../world/mapFormat';
import {
  box, crate, facades, find as searchable, light, panel, prefabs, stairs, tank, wallEW, wallNS, woodCrate, type Deco, type Dir, type Hole, type Tex,
} from './kit';
import { centroAir, centroBlocks, centroEntities, centroStation, WAYS } from './centro';
import { forest, forestBlocks, forestEntities, forestStation, GAPS } from './mata';

/**
 * Morro do Sereno: the first district, 72 x 84 m with a forest above it and downtown below it, climbing a hill from south to north. x east, y up, z south.
 *
 *   downtown y -3  south of z 46, down through three gaps between the last houses. See centro.ts.
 *   level 0  y 0   z  30 to  46   the street
 *   level 1  y 3   z  14 to  30
 *   level 2  y 6   z  -2 to  14
 *   level 3  y 9   z -18 to  -2
 *   level 4  y 12  z -38 to -18   the football court, the boss's house and the water tower
 *   forest   y 12 and up, north of z -38, through three gaps between the last houses. See mata.ts.
 *
 * Every level is one storey higher than the one before, and its houses lean against the next one's edge. So flat roofs
 * continue the lane behind them, and upper floors open onto it. Stairs never line up from one level to the next.
 */
const WEST = -36, EAST = 36;
const STOREY = 3;
/** Southern edge of each level. Its northern edge is the next one's. */
const EDGE = [46, 30, 14, -2, -18, -38];
const ground = (level: number) => level * STOREY;

const blocks: Block[] = [];
const entities: MapEntity[] = [];
const lowWall: TexSet = { all: 'favela_brick', top: 'favela_concrete' };

// Terrain -----------------------------------------------------------------------------------------------------------

const TOPS = ['wet_asphalt', 'favela_cement', 'favela_wet', 'favela_cement', 'favela_concrete'];
for (let l = 0; l <= 4; l++) {
  blocks.push(box(WEST, EAST, -1, ground(l), EDGE[l + 1], EDGE[l], { all: l % 2 ? 'favela_brick' : 'favela_block', top: TOPS[l] }));
}
blocks.push(
  box(WEST, EAST, 0, 0.125, 30, 33.5, { all: 'favela_concrete', top: 'sidewalk' }),
  // Interrupted where the avenue goes down to the city.
  ...[[WEST, WAYS[1][0]], [WAYS[1][1], EAST]].map(([a, b]) => box(a, b, 0, 0.125, 43.5, 46, { all: 'favela_concrete', top: 'sidewalk' })),
);

/** A low wall along a level's southern edge, except where something opens onto it. */
function edge(level: number, gaps: [number, number][]) {
  let x = WEST;
  for (const [a, b] of [...gaps, [EAST, EAST] as [number, number]].sort((p, q) => p[0] - q[0])) {
    if (a - x >= 0.5) blocks.push(box(x, a, ground(level), ground(level) + 1, EDGE[level] - 0.25, EDGE[level], lowWall));
    x = Math.max(x, b);
  }
}

/** Steps from one level up to the next. */
const climb = (level: number, x: number, width: number) =>
  blocks.push(stairs('n', x, EDGE[level + 1] + STOREY / 2, width, STOREY, undefined, ground(level)));

// Houses ------------------------------------------------------------------------------------------------------------

/** Offsets along a wall, from its western or northern end. Doors are wide enough for a Bruiser. */
const door = (at: number, w = 1.5): Hole => [at, at + w, 0, 2.25];
const win = (at: number, w = 1.5): Hole => [at, at + w, 1, 2.25];
type Holes = Partial<Record<Dir, Hole[]>>;

interface Building {
  x: [number, number];
  z: [number, number];
  level: number;
  /** One entry per floor. */
  floors: { out: string; in: string; floor: string; holes: Holes; /** Stairs to the floor above: centre and direction. */ up?: [number, number, Dir] }[];
  /** Sides of the roof with a low wall. */
  parapet: string;
  /** Inner walls: floor, direction, line, from, to, holes. */
  walls?: [floor: number, along: 'ew' | 'ns', line: number, from: number, to: number, holes: Hole[]][];
}

const moved = (holes: Hole[] | undefined, by: number): Hole[] => (holes ?? []).map(([a, b, lo, hi]) => [a + by, b + by, lo, hi]);

function house({ x: [x0, x1], z: [z0, z1], level, floors, parapet, walls = [] }: Building) {
  floors.forEach(({ out, in: inner, floor, holes, up }, f) => {
    const y = ground(level) + f * STOREY, h = STOREY - 0.25;
    blocks.push(
      wallNS(z0, z1, x0, y, h, moved(holes.w, z0), out, inner),
      wallNS(z0, z1, x1 - 0.25, y, h, moved(holes.e, z0), inner, out),
      wallEW(x0 + 0.25, x1 - 0.25, z0, y, h, moved(holes.n, x0), out, inner),
      wallEW(x0 + 0.25, x1 - 0.25, z1 - 0.25, y, h, moved(holes.s, x0), inner, out),
      box(x0 + 0.25, x1 - 0.25, y, y + 0.02, z0 + 0.25, z1 - 0.25, floor, { collide: false }),
    );
    const top = f + 1 < floors.length ? floor : 'favela_red_cement';
    const slab = (a: number, b: number, c: number, d: number) => {
      if (b - a > 0.01 && d - c > 0.01) blocks.push(box(a, b, y + h, y + STOREY, c, d, { all: 'favela_concrete', top, bottom: 'favela_ceiling' }));
    };
    if (!up) return slab(x0, x1, z0, z1);
    const [sx, sz, dir] = up, across = dir === 'n' || dir === 's';
    const hx = across ? 0.75 : STOREY / 2, hz = across ? STOREY / 2 : 0.75;
    blocks.push(stairs(dir, sx, sz, 1.5, STOREY, { all: 'favela_concrete', top: 'favela_boards', pz: 'favela_riser' }, y));
    slab(x0, x1, z0, sz - hz);
    slab(x0, x1, sz + hz, z1);
    slab(x0, sx - hx, sz - hz, sz + hz);
    slab(sx + hx, x1, sz - hz, sz + hz);
  });
  for (const [f, along, line, from, to, holes] of walls) {
    const y = ground(level) + f * STOREY, tex = floors[f].in;
    blocks.push(along === 'ew' ? wallEW(from, to, line, y, STOREY - 0.25, moved(holes, from), tex, tex) : wallNS(from, to, line, y, STOREY - 0.25, moved(holes, from), tex, tex));
  }
  const r = ground(level) + floors.length * STOREY;
  if (parapet.includes('w')) blocks.push(box(x0, x0 + 0.25, r, r + 1, z0, z1, lowWall));
  if (parapet.includes('e')) blocks.push(box(x1 - 0.25, x1, r, r + 1, z0, z1, lowWall));
  if (parapet.includes('n')) blocks.push(box(x0 + 0.25, x1 - 0.25, r, r + 1, z0, z0 + 0.25, lowWall));
  if (parapet.includes('s')) blocks.push(box(x0 + 0.25, x1 - 0.25, r, r + 1, z1 - 0.25, z1, lowWall));
}

/** A house nobody gets into. Pictures by side: offset from the middle, height, size, texture. */
function shut(x0: number, x1: number, z0: number, z1: number, level: number, storeys: number, tex: string, pictures: Partial<Record<Dir, Deco[]>>, eave = true) {
  const y = ground(level), h = storeys * STOREY;
  blocks.push(box(x0, x1, y, y + h, z0, z1, { all: tex, top: 'favela_red_cement' }, /brick|block/.test(tex) ? {} : { texScale: 3 }));
  if (eave) blocks.push(box(x0, x1, y + h, y + h + 0.25, z0, z1 + 0.25, 'favela_tin'));
  const line = { n: z0, s: z1, e: x1, w: x0 };
  for (const [dir, list] of Object.entries(pictures) as [Dir, Deco[]][]) {
    const mid = dir === 'n' || dir === 's' ? (x0 + x1) / 2 : (z0 + z1) / 2;
    for (const [off, up, size, pic] of list) blocks.push(panel(dir, line[dir], mid + off, y + up, size, pic, tex));
  }
}

// Things ------------------------------------------------------------------------------------------------------------

/** Something to search, with its back at `line` and its front facing `dir`. */
function find(kind: ContainerKind, dir: Dir, line: number, along: number, y: number) {
  const f = searchable(kind, dir, line, along, y);
  blocks.push(f.block);
  entities.push(f.entity);
}

/** A ceiling lamp. */
function bulb(x: number, y: number, z: number, power = 6) {
  blocks.push({
    shape: 'box', at: [x, y + 2.625, z], size: [0.5, 0.125, 0.5], tex: { all: 'favela_ceiling', bottom: 'favela_ceiling_lamp' }, texScale: 0.5, collide: false,
  });
  entities.push(light([x, y + 2.25, z], power, 9, '#ffcf8a'));
}
const lamp = (x: number, y: number, z: number, power = 18, flicker?: number) => entities.push(light([x, y, z], power, 14, '#ffac55', flicker));
const foe = (enemy: EnemyKind, x: number, y: number, z: number, yaw: number) => entities.push({ type: 'enemy_spawn', enemy, at: [x, y, z], yaw });
const supply = (item: PickupKind, x: number, y: number, z: number) => entities.push({ type: 'pickup', item, at: [x, y, z] });
const table = (x: number, y: number, z: number, w = 1.5, d = 0.75, tex: Tex = { all: 'favela_wood_door', top: 'favela_boards' }) =>
  blocks.push(box(x - w / 2, x + w / 2, y, y + 0.75, z - d / 2, z + d / 2, tex, { texScale: 1 }));

// Level 0: the street ------------------------------------------------------------------------------------------------

climb(0, -30, 3);
climb(0, 3, 4);
climb(0, 25, 3);
edge(1, [[-31.5, -28.5], [1, 5], [23.5, 26.5]]);
for (const [x, pic] of [
  [-25, 'favela_shutter'], [-21, 'favela_gate'], [-16, 'favela_shutter'], [-11, 'favela_gate'], [-5, 'favela_shutter'], [9, 'favela_shutter'], [13, 'favela_gate'],
  [18, 'favela_shutter'], [31, 'favela_gate'],
] as const) blocks.push(panel('s', 30, x, 0.125, 2.5, pic));
blocks.push(
  { shape: 'prefab', name: 'kombi', at: [-14, 0, 41.5], yaw: 5 },
  { shape: 'prefab', name: 'kombi', at: [29, 0, 38], yaw: 0 },
  { shape: 'prefab', name: 'stall', at: [-7, 0.125, 32] },
  { shape: 'prefab', name: 'stall', at: [14, 0.125, 44.5], yaw: 180 },
  crate(-20, 0.125, 32.5), crate(-19, 0.125, 32.25, 15), crate(-19.5, 1.125, 32.5, 30),
  woodCrate(9, 0, 40, 30, 1.25), woodCrate(10.25, 0, 40.75, 10), crate(19, 0.125, 32.5, 45),
  box(-4, 0, 0, 1, 37.5, 38, lowWall), box(16, 19.5, 0, 1, 37, 37.5, lowWall),
);
lamp(-26, 5, 33.5, 24);
lamp(-9, 5, 43, 24);
lamp(8, 5, 33.5, 24);
lamp(20, 5, 43.5, 24, 0.2);
lamp(31, 5, 34, 24);

// Level 1 -------------------------------------------------------------------------------------------------------------

const L1 = ground(1);
house({
  x: [-36, -27], z: [14, 23], level: 1, parapet: 'se',
  floors: [
    { out: 'favela_coral', in: 'favela_cream', floor: 'favela_ceramic', holes: { s: [door(3), win(6)], e: [win(5)] }, up: [-34.5, 17.5, 'n'] },
    { out: 'favela_turquoise', in: 'favela_plaster', floor: 'favela_boards', holes: { n: [door(6)], s: [win(1.5), win(5.5)], e: [win(4)] } },
  ],
  walls: [[0, 'ew', 19, -33, -27.25, [door(2)]]],
});
find('drawer', 's', 14.25, -29, L1);
find('fridge', 'w', -27.25, 21.5, L1);
find('drawer', 'e', -35.75, 21, L1 + 3);
table(-31.5, L1, 21.25);
bulb(-30.5, L1, 21);
bulb(-30.5, L1, 16.5, 5);
bulb(-31, L1 + 3, 18.5);
climb(1, -25.5, 3);
house({
  x: [-24, -13], z: [14, 24], level: 1, parapet: 'sew',
  floors: [{ out: 'favela_brick', in: 'favela_blue', floor: 'favela_star_tile', holes: { s: [door(1.5), win(5), door(8)], w: [win(6)], e: [door(7)] } }],
  walls: [[0, 'ns', -18.5, 14.25, 23.75, [door(5.75)]]],
});
find('toolbox', 's', 14.25, -22, L1);
find('drawer', 's', 14.25, -15.5, L1);
find('locker', 'w', -13.25, 16.5, L1);
table(-15.75, L1, 20.5);
bulb(-21, L1, 19);
bulb(-16, L1, 18);
blocks.push(crate(-11.75, L1, 15), crate(-11.75, L1 + 1, 14.75, 15), woodCrate(-11.5, L1, 19, 30));
shut(-10.5, -2, 14, 22, 1, 2, 'favela_ochre', { s: [[-2.5, 0, 2.5, 'favela_shutter'], [1.5, 0, 2.5, 'favela_door'], [-2, 3.5, 2, 'favela_window_lit'], [2, 3.5, 2, 'favela_flowers']], n: [[0, 3.5, 2, 'favela_curtains']], e: [[1, 0, 1.5, 'favela_meter'], [0, 3.5, 2, 'favela_ac']] });
climb(1, 3, 4);
blocks.push(
  { shape: 'prefab', name: 'stall', at: [-0.25, L1, 25], yaw: 90 },
  crate(6.5, L1, 15.5, 10), box(0, 1, L1, L1 + 1, 18, 21, lowWall), box(5.5, 7.5, L1, L1 + 1, 21, 21.5, lowWall),
);
house({
  x: [8, 18], z: [14, 24], level: 1, parapet: 'sew',
  floors: [
    { out: 'favela_blue', in: 'favela_cream', floor: 'favela_terrazzo', holes: { w: [door(6)], s: [win(1.5), door(5.5)], e: [win(3)] }, up: [16.5, 21.5, 'n'] },
    { out: 'favela_plaster', in: 'favela_turquoise', floor: 'favela_boards', holes: { n: [door(2), win(6)], s: [win(2)], w: [win(5)], e: [win(1)] } },
  ],
  walls: [[1, 'ew', 18.5, 8.25, 15, [door(3)]]],
});
find('fridge', 's', 14.25, 10, L1);
find('drawer', 'w', 17.75, 16, L1);
find('drawer', 'e', 8.25, 21.5, L1 + 3);
find('locker', 'w', 17.75, 16.5, L1 + 3);
table(12, L1, 19);
bulb(12, L1, 18);
bulb(12, L1 + 3, 16.25, 5);
bulb(12, L1 + 3, 21.5);
climb(1, 19.25, 2.5);
house({
  x: [20.5, 29], z: [14, 23], level: 1, parapet: 'sw',
  floors: [{ out: 'favela_block', in: 'favela_cement', floor: 'favela_concrete', holes: { s: [door(1), win(4), win(6.25)], w: [win(4.5)] } }],
});
find('toolbox', 'w', 28.75, 17, L1);
find('drawer', 's', 14.25, 23, L1);
bulb(24.5, L1, 18);
shut(29, 36, 14, 21.5, 1, 2, 'favela_coral', { s: [[-1.5, 0, 2.5, 'favela_gate'], [1.5, 3.5, 2, 'favela_window_lit']], n: [[0, 3.5, 2, 'favela_laundry']] });
blocks.push(woodCrate(33, L1, 28, 20, 1.25), box(-22, -18, L1, L1 + 1, 27, 27.5, lowWall), crate(12, L1, 27.5, 30));
lamp(-32, L1 + 3.75, 26, 16);
lamp(-12, L1 + 4, 26);
lamp(5, L1 + 4.5, 22.5, 20);
lamp(19.25, L1 + 4, 19, 10, 0.15);
lamp(31, L1 + 4, 24, 16);

// Level 2 -------------------------------------------------------------------------------------------------------------

const L2 = ground(2);
edge(2, [[-36, -13], [1, 5], [8, 29]]);
shut(-36, -30, -2, 6, 2, 2, 'favela_cream', { s: [[0, 0, 2.5, 'favela_shutter'], [0, 3.5, 2, 'favela_curtains']], e: [[1.5, 0, 1.5, 'favela_breakers']], n: [[0, 3.5, 2, 'favela_window_lit']] });
house({
  x: [-30, -20], z: [-2, 8], level: 2, parapet: 'sew',
  floors: [{ out: 'favela_ochre', in: 'favela_plaster', floor: 'favela_mosaic', holes: { s: [win(1), door(4.5), win(7.5)], e: [door(7)] } }],
  walls: [[0, 'ew', 2.5, -29.75, -20.25, [door(1.5), door(6.5)]]],
});
find('drawer', 'e', -29.75, 5, L2);
find('fridge', 'w', -20.25, 0.5, L2);
find('locker', 's', -1.75, -27, L2);
table(-24.5, L2, 5.5);
bulb(-25, L2, 5.5);
bulb(-25, L2, 0.5, 5);
climb(2, -18.5, 3);
house({
  x: [-17, -6], z: [-2, 8], level: 2, parapet: 'se',
  floors: [
    { out: 'favela_brick', in: 'favela_cream', floor: 'favela_patio', holes: { s: [door(2), win(6), win(8.5)], w: [win(6)], e: [door(2)] }, up: [-7.25, 4.5, 'n'] },
    { out: 'favela_blue', in: 'favela_coral', floor: 'favela_boards', holes: { n: [door(1.5)], s: [win(3), win(7)], w: [win(3)], e: [win(1)] } },
  ],
  walls: [[1, 'ns', -11.5, -1.75, 7.75, [door(6)]]],
});
find('drawer', 'e', -16.75, 0.5, L2);
find('toolbox', 's', -1.75, -13, L2);
find('safe', 's', -1.75, -9.5, L2 + 3);
find('drawer', 'e', -16.75, 6, L2 + 3);
table(-11, L2, 3.5);
bulb(-12, L2, 3);
bulb(-14, L2 + 3, 4);
bulb(-9, L2 + 3, 1, 5);
blocks.push(crate(-4.75, L2, -1.25), crate(-4.75, L2 + 1, -1.25, 20), woodCrate(-5.25, L2, 4, 15));
shut(-3.5, 6, -2, 7, 2, 1, 'favela_turquoise', { s: [[-2.5, 0, 2.5, 'favela_shutter'], [1.5, 0, 2.5, 'favela_lamp']], w: [[1, 0.25, 2, 'favela_flowers']], e: [[1, 0.25, 2, 'favela_window']] }, false);
blocks.push(box(-3.5, 6, L2 + 3, L2 + 4, 6.75, 7, lowWall), ...tank(3.5, L2 + 3, 4.5), box(-3.5, -3.25, L2 + 3, L2 + 4, 1, 6.75, lowWall));
climb(2, 7.5, 3);
house({
  x: [9, 19], z: [-2, 8], level: 2, parapet: 'sw',
  floors: [
    { out: 'favela_coral', in: 'favela_blue', floor: 'favela_ceramic', holes: { s: [door(6.5), win(2)], e: [door(5)], w: [win(6)] }, up: [10.5, 3, 'n'] },
    { out: 'favela_block', in: 'favela_cream', floor: 'favela_boards', holes: { n: [door(7)], e: [win(2), win(6)], s: [win(1), win(5)] } },
  ],
  walls: [[0, 'ew', 1.5, 12, 18.75, [door(3)]]],
});
find('fridge', 's', -1.75, 14, L2);
find('drawer', 'w', 18.75, 0.5, L2);
find('drawer', 'w', 18.75, 6.5, L2 + 3);
find('toolbox', 's', -1.75, 13, L2 + 3);
table(15, L2, 4.5);
bulb(15, L2, 5);
bulb(14.5, L2 + 3, 3);
blocks.push(...tank(23, L2, 0.5), crate(26, L2, 1, 20), crate(26.5, L2, 5, 45), box(20.5, 24, L2, L2 + 1, 6, 6.5, lowWall));
house({
  x: [28, 36], z: [-2, 8], level: 2, parapet: 'sw',
  floors: [{ out: 'favela_plaster', in: 'favela_ochre', floor: 'favela_terrazzo', holes: { w: [door(6), win(2)], s: [win(2), win(5)] } }],
});
find('locker', 's', -1.75, 34, L2);
find('drawer', 'w', 35.75, 4, L2);
bulb(32, L2, 3);
blocks.push(woodCrate(-26, L2, 12.5, 10), box(-9, -6.5, L2, L2 + 1, 11, 11.5, lowWall), crate(22, L2, 11.5, 35), crate(23, L2, 11.75));
lamp(-31, L2 + 4, 9, 18);
lamp(-18.5, L2 + 4.5, 5, 12, 0.15);
lamp(-5, L2 + 4, 9.5, 14);
lamp(7.5, L2 + 4.25, 4, 12);
lamp(24, L2 + 4, 4, 20);

// Level 3 -------------------------------------------------------------------------------------------------------------

const L3 = ground(3);
edge(3, [[-36, -6], [-3.5, 19], [28, 36]]);
house({
  x: [-36, -26], z: [-18, -8], level: 3, parapet: 'se',
  floors: [
    { out: 'favela_block', in: 'favela_turquoise', floor: 'favela_star_tile', holes: { s: [win(2), door(6)], e: [win(7)] }, up: [-34.5, -12, 'n'] },
    { out: 'favela_coral', in: 'favela_cream', floor: 'favela_boards', holes: { n: [door(6)], s: [win(2), win(6)], e: [win(3)] } },
  ],
});
find('drawer', 's', -17.75, -30, L3);
find('fridge', 'w', -26.25, -14, L3);
find('locker', 'w', -26.25, -11, L3 + 3);
find('drawer', 'e', -35.75, -9.5, L3 + 3);
table(-30, L3, -12);
bulb(-30.5, L3, -13);
bulb(-31, L3 + 3, -13);
climb(3, -24.5, 3);
shut(-23, -14, -18, -10, 3, 2, 'favela_brick', { s: [[-2.5, 0, 2.5, 'favela_gate'], [2, 0, 2.5, 'favela_shutter'], [0, 3.5, 2, 'favela_window_lit']], n: [[-1, 3.5, 2, 'favela_laundry']], w: [[2, 0, 1.5, 'favela_meter']] });
house({
  x: [-14, -3], z: [-18, -8], level: 3, parapet: 'sew',
  floors: [{ out: 'favela_cream', in: 'favela_plaster', floor: 'favela_patio', holes: { s: [door(2.5), win(6), win(8.5)], e: [door(6)] } }],
  walls: [[0, 'ns', -8.5, -17.75, -8.25, [door(3)]]],
});
find('locker', 'e', -13.75, -16, L3);
find('drawer', 's', -17.75, -11, L3);
find('toolbox', 'w', -3.25, -16.5, L3);
table(-6, L3, -13);
bulb(-11, L3, -13);
bulb(-6, L3, -13);
climb(3, -0.5, 3);
house({
  x: [2, 12], z: [-18, -8], level: 3, parapet: 'sw',
  floors: [
    { out: 'favela_turquoise', in: 'favela_cream', floor: 'favela_mosaic', holes: { w: [door(6.5)], s: [win(3), win(6.5)], e: [door(7)] }, up: [10.5, -14, 'n'] },
    { out: 'favela_ochre', in: 'favela_blue', floor: 'favela_boards', holes: { n: [door(3)], s: [win(2), win(6)], w: [win(4)] } },
  ],
  walls: [[1, 'ew', -12, 2.25, 8.5, [door(4)]]],
});
find('drawer', 's', -17.75, 4, L3);
find('fridge', 'e', 2.25, -15, L3);
find('safe', 'e', 2.25, -10, L3 + 3);
find('drawer', 's', -17.75, 7.5, L3 + 3);
table(6.5, L3, -12);
bulb(6.5, L3, -13);
bulb(6, L3 + 3, -15);
bulb(5, L3 + 3, -10, 5);
blocks.push(crate(13.25, L3, -17.25), crate(13.25, L3 + 1, -17.25, 10));
shut(14.5, 24, -18, -10, 3, 1, 'favela_blue', { s: [[-2.5, 0, 2.5, 'favela_shutter'], [2, 0, 2.5, 'favela_door']], e: [[0, 0.25, 2, 'favela_fan']] }, false);
blocks.push(box(14.5, 24, L3 + 3, L3 + 4, -10.25, -10, lowWall), ...tank(17, L3 + 3, -14));
climb(3, 25.5, 3);
house({
  x: [27, 36], z: [-18, -9], level: 3, parapet: 'sw',
  floors: [{ out: 'favela_coral', in: 'favela_cement', floor: 'favela_concrete', holes: { w: [win(2)], s: [door(2), win(5.5)] } }],
});
find('toolbox', 's', -17.75, 33, L3);
find('locker', 'w', 35.75, -12, L3);
bulb(31.5, L3, -13.5);
blocks.push(box(-20, -16.5, L3, L3 + 1, -6, -5.5, lowWall), crate(15, L3, -5, 25), woodCrate(-28, L3, -4, 40), crate(21, L3, -4, 15), crate(22, L3, -4.25));
lamp(-24.5, L3 + 4, -11, 12);
lamp(-15, L3 + 4, -6.5, 18, 0.15);
lamp(-0.5, L3 + 4, -10, 16);
lamp(13, L3 + 4, -6, 16);
lamp(29, L3 + 3.75, -6.5, 16);

// Level 4: the top ------------------------------------------------------------------------------------------------------

const L4 = ground(4);
edge(4, [[-36, 2], [2, 12], [14.5, 36]]);
/** The court: a cage of wire fence that stops bodies but not bullets, with two ways in. */
const wire = { blocksShots: false, texScale: 2 };
const fence = (x0: number, x1: number, z0: number, z1: number) => blocks.push(box(x0, x1, L4, L4 + 3, z0, z1, { all: 'chainlink_fence', top: '', bottom: '' }, wire));
blocks.push(box(-14, 10, L4, L4 + 0.02, -36, -23, 'favela_cement', { collide: false }));
fence(-14, -4, -23.05, -23);
fence(0, 10, -23.05, -23);
fence(-14, 10, -36, -35.95);
fence(-14, -13.95, -36, -23);
fence(9.95, 10, -36, -31);
fence(9.95, 10, -27.5, -23);
for (const x of [-13.5, 9.25]) {
  blocks.push(box(x, x + 0.125, L4, L4 + 2, -31, -30.875, 'favela_tin'), box(x, x + 0.125, L4, L4 + 2, -28.125, -28, 'favela_tin'), box(x, x + 0.125, L4 + 2, L4 + 2.125, -31, -28, 'favela_tin'));
}
blocks.push(crate(-4, L4, -29.5, 20), crate(1, L4, -31, 70), woodCrate(-9, L4, -27, 15, 1.25));
house({
  x: [17, 31], z: [-37, -26], level: 4, parapet: 'nsew',
  floors: [
    { out: 'favela_mosaic', in: 'favela_cream', floor: 'favela_ceramic', holes: { s: [win(1.5), door(5.5, 2), win(10.5)], w: [door(4)], e: [win(5)] }, up: [29.25, -33, 'n'] },
    { out: 'favela_mosaic', in: 'favela_coral', floor: 'favela_boards', holes: { s: [win(1.5), win(5.5, 2), win(10.5)], w: [win(4)], n: [win(6)], e: [win(8)] }, up: [18.5, -30, 's'] },
  ],
  walls: [[0, 'ns', 22.5, -36.75, -26.25, [door(2), door(7)]], [1, 'ew', -31.5, 20, 30.75, [door(1, 1.75), door(6)]]],
});
find('locker', 'e', 17.25, -35, L4);
find('fridge', 's', -36.75, 20, L4);
find('drawer', 'e', 22.75, -31, L4);
find('safe', 's', -36.75, 25, L4 + 3);
find('locker', 'w', 30.75, -28.5, L4 + 3);
find('drawer', 's', -36.75, 21.5, L4 + 3);
table(26, L4, -31, 2, 1);
table(25, L4 + 3, -28.5, 2, 1);
bulb(20, L4, -31);
bulb(26, L4, -31, 8);
bulb(25, L4 + 3, -34, 8);
bulb(25, L4 + 3, -29);
// The water tower: four legs and a drum over the way out.
for (const [x, z] of [[-31, -34], [-25, -34], [-31, -28], [-25, -28]]) blocks.push(box(x - 0.25, x + 0.25, L4, L4 + 5, z - 0.25, z + 0.25, 'favela_concrete'));
blocks.push(
  box(-32, -24, L4 + 5, L4 + 5.25, -35, -27, 'favela_concrete'),
  { shape: 'cylinder', at: [-28, L4 + 5.25, -31], size: [6.5, 3.5, 6.5], sides: 14, tex: { all: 'favela_blue', top: 'favela_tin' } },
  crate(-20, L4, -34, 10), crate(-19, L4, -34.25), crate(-19.5, L4 + 1, -34.25, 30), box(-22, -18, L4, L4 + 1, -26, -25.5, lowWall),
  box(12, 14, L4, L4 + 1, -29, -28.5, lowWall), woodCrate(13, L4, -34, 20, 1.25),
);
lamp(-28, L4 + 4.5, -31, 26);
lamp(-16, L4 + 4.5, -21, 20);
lamp(-2, L4 + 5, -36.5, 24);
lamp(-2, L4 + 5, -21, 18, 0.2);
lamp(14, L4 + 4.5, -24, 20);

// Houses all around ----------------------------------------------------------------------------------------------------

/** `gaps`: from and to of houses that are left out. */
const row = (dir: Dir, line: number, start: number, y: number, widths: number[], tall: number, seed: number, gaps: [number, number][] = []) => {
  const colours = ['favela_brick', 'favela_cream', 'favela_blue', 'favela_block', 'favela_coral', 'favela_plaster', 'favela_ochre', 'favela_turquoise'];
  const low = ['favela_shutter', 'favela_gate', 'favela_door', 'favela_shutter'], high = ['favela_window_lit', 'favela_curtains', 'favela_laundry', 'favela_fan', 'favela_window', 'favela_flowers'];
  let at = start;
  widths.forEach((w, i) => {
    const n = i * 5 + seed, from = at;
    at += w;
    if (gaps.some(([a, b]) => from >= a && from < b)) return;
    blocks.push(...facades(dir, line, from, [{
      w, h: tall + ((n * 7) % 4) * 0.75, tex: colours[n % colours.length], out: i % 2 ? 0.25 : 0,
      deco: [[-w / 4 + 0.25, 0, 2.5, low[n % 4]], [w / 4 - 0.25, 3.5, 2, high[n % 6]], [-w / 4, 6.75, 2, high[(n + 2) % 6]]] as Deco[],
    }], 3, y));
  });
};
row('n', 46, WEST, 0, [6, 7, 5.5, 6.5, 6, 7, 5, 6, 6.5, 5.5, 5.5, 5.5], 9, 1, WAYS);
row('s', -38, WEST, L4, [7, 6, 7, 5, 6, 7, 6.5, 5.5, 7, 7.5, 7.5], 9, 4, GAPS);
// Their backs, as the forest sees them.
for (const [x, up, size, pic] of [
  [-33.5, 3.5, 2, 'favela_window_lit'], [-26, 0, 2.5, 'favela_door'], [-13, 3.5, 2, 'favela_laundry'], [-8, 0.5, 2, 'favela_ac'], [-1, 3.5, 2, 'favela_window_lit'],
  [4.5, 0, 2.5, 'favela_door'], [17, 3.5, 2, 'favela_curtains'], [24, 0.5, 2, 'favela_window'], [26, 6.5, 2, 'favela_window_lit'],
] as const) blocks.push(panel('n', -41, x, L4 + up, size, pic));
for (let l = 0; l <= 4; l++) {
  const depth = EDGE[l] - EDGE[l + 1], widths = depth > 16 ? [6, 7, 7] : [5, 6, 5];
  row('e', WEST, EDGE[l + 1], ground(l), widths, 10, l * 3);
  row('w', EAST, EDGE[l + 1], ground(l), widths, 10, l * 3 + 2);
}
// Nobody climbs out of the district, whatever they stand on.
const out = { blocksShots: false, surface: 'concrete' as const, note: 'edge of the map' };
blocks.push(
  { ...box(WEST - 3, WEST, 0, 40, -41, 49, ''), ...out }, { ...box(EAST, EAST + 3, 0, 40, -41, 49, ''), ...out },
);

// Who lives here now -----------------------------------------------------------------------------------------------------

foe('possessed', -14, 0, 34.5, 270);
foe('possessed', 10, 0, 34.5, 270);
foe('possessed', 4, 0, 41, 90);
foe('possessed', 15, 0, 34, 90);
foe('possessed', -30, L1, 20.5, 180);
foe('possessed', 12, L1, 21, 270);
foe('sprinter', 28, L1, 26, 90);
foe('possessed', -25, L2, 5, 0);
foe('possessed', -10, L2, 1, 180);
foe('sprinter', -9, L2 + 3, 3, 90);
foe('possessed', 2, L2, 10, 90);
foe('electrician', 23, L2, 3, 180);
foe('possessed', 15, L2 + 3, 3, 180);
foe('possessed', 32, L2, 3, 90);
foe('sprinter', -30, L3, -5, 270);
foe('possessed', -30, L3, -10, 180);
foe('possessed', -10, L3, -11, 180);
foe('electrician', -0.5, L3, -6, 180);
foe('possessed', 7, L3, -11, 90);
foe('possessed', 30, L3, -13, 180);
foe('bruiser', -12, L3, -5, 90);
foe('sprinter', -30, L4, -34, 180);
// Gangs of three hold a lane, the court and the boss's house. The possessed are kept at a distance, or they'd be at each other all the time.
foe('gangster', 19, L3, -6, 90);
foe('gangster', 22.5, L3, -7, 180);
foe('gangster', 25.5, L3, -5, 270);
foe('gangster', -6, L4, -27.5, 180);
foe('gangster', -1, L4, -33, 180);
foe('gangster', 5, L4, -26.5, 90);
foe('gangster', 20.5, L4, -28.5, 180);
foe('gangster', 26, L4, -28.5, 180);
foe('gangster', 25, L4 + 3, -28, 180);
// The Militia comes up from the street and holds the first lane.
foe('militia', -14, L1, 25.5, 270);
foe('militia', -11.5, L1, 24.5, 270);
foe('militia', -11.5, L1, 26.5, 270);
// Alone in the alleys and houses below.
foe('scavenger', -31, L1 + 3, 18, 200);
foe('scavenger', 24, L1, 18, 180);
foe('scavenger', -14, L2, 11, 90);
foe('scavenger', 32, L2, 11, 90);

supply('smg_ammo', -21, L1, 22);
supply('shells', 14, L1, 16);
supply('medkit', -28, L2, 4);
supply('plate', 11, L2 + 3, 6);
supply('shells', -5, L3, -10);
supply('smg_ammo', 34, L3, -16);
supply('medkit', 28, L4, -35);
supply('plate', 19, L4 + 3, -36);

entities.push(
  { type: 'player_start', at: [-33, 0.125, 44.5], yaw: -90 },
  { type: 'player_start', at: [34.5, 0.125, 44.75], yaw: 60 },
  { type: 'extraction', at: [29, 0, 41], size: [8, 3, 4], name: 'Kombi' },
  { type: 'extraction', at: [-28, L4, -31], size: [6, 3, 6], name: 'Water tower' },
);

export const sereno: MapDef = {
  version: 1,
  name: 'sereno',
  sky: 'favela_sky',
  ambient: { sky: '#7f8ba6', ground: '#463d36', intensity: 0.68 },
  sun: { color: '#a9bbdc', intensity: 1.75, dir: [-0.55, -0.75, -0.35] },
  fog: { color: '#0c0f13', near: 14, far: 90 },
  prefabs,
  airs: [centroAir],
  forest,
  cableway: { stations: [centroStation, forestStation] },
  blocks: [...blocks, ...forestBlocks, ...centroBlocks],
  entities: [...entities, ...forestEntities, ...centroEntities],
};
