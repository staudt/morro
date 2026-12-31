import type { EnemyKind } from '../enemies';
import type { ContainerKind } from '../loot';
import type { PickupKind } from '../pickups';
import type { Block, CableStation, MapDef, MapEntity, TexSet } from '../../world/mapFormat';
import { box, crate, find as searchable, light, panel, stairs, wallEW, wallNS, woodCrate, type Dir, type Hole, type Tex } from './kit';

/**
 * Centro: the ruins of downtown, 120 x 107 m at the foot of Morro do Sereno, one storey below its street. x east, y up, z south.
 *
 *            stairs W      avenue, sloping down     stairs E
 *   z  49  ─────┴───────────────┴──────────────────────┴─────   market street
 *   z  62   collapsed    gallery │ avenue │  bank     petrol
 *            offices             │        │           station
 *   z  92  ═══ viaduct ═══╗ fallen piece   ╔═══ viaduct ══ ramp   cross street underneath
 *   z 108   cinema   square      │        │  police   car park, tower
 *                    metro ▼     │        │
 *   z 144  ──────────────────────┴────────┴──────────────────   south street
 *
 * Streets, the square and the car park are wide open, with only wrecks for cover. The viaduct looks over all of it. The
 * way out is underground: a station below the square with two flights of stairs.
 */
type Range = [number, number];
type Rect = [x0: number, x1: number, z0: number, z1: number];

/** Ways through the last row of the favela's houses, west to east. The avenue is the middle one. */
export const WAYS: Range[] = [[-23, -17.5], [-5, 7], [19.5, 25]];
const WEST = -60, EAST = 60, NORTH = 49, SOUTH = 156;
/** The streets, and the pavements and blocks a kerb higher. */
const G = -3, S = G + 0.125;
/** Floor of the metro station, and the viaduct's road. */
const DEEP = G - 5, DECK = G + 6;

const blocks: Block[] = [];
const entities: MapEntity[] = [];
const put = (...b: Block[]) => { blocks.push(...b); };

const lowWall: TexSet = { all: 'favela_brick', top: 'favela_concrete' };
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

/** A rectangle with rectangles cut out of it. */
function minus([x0, x1, z0, z1]: Rect, holes: readonly Rect[]): Rect[] {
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

// Ground -------------------------------------------------------------------------------------------------------------

/** Where stairs go down to the metro. */
const SHAFTS: Rect[] = [[-31, -28, 131, 136], [-17, -12, 140, 143]];
const street = (rect: Rect, y0: number, y1: number, top: string, texScale = 2) =>
  put(...minus(rect, SHAFTS).map(([a, b, c, d]) => box(a, b, y0, y1, c, d, { all: 'favela_concrete', top }, { ground: true, texScale })));

street([WEST, EAST, NORTH, SOUTH], G - 1, G, 'wet_asphalt');
street([-50, -8, 62, 92], G, S, 'sidewalk');
street([10, 31, 62, 92], G, S, 'sidewalk');
street([31, 50, 62, 92], G, S, 'favela_cement');
street([-50, -33, 108, 144], G, S, 'sidewalk');
street([-33, -8, 108, 144], G, S, 'centro_wave', 4);
street([10, 31, 108, 144], G, S, 'sidewalk');
street([31, 50, 108, 144], G, S, 'asphalt');
street([WEST, -58, 62, SOUTH], G, S, 'sidewalk');
street([58, EAST, 62, SOUTH], G, S, 'sidewalk');
street([-58, 58, 154, SOUTH], G, S, 'sidewalk');

/** Worn paint on the road. */
const paint = (x0: number, x1: number, z0: number, z1: number) => put(box(x0, x1, G, G + 0.015, z0, z1, 'favela_ceiling', { collide: false }));
for (let x = -57; x < 57; x += 6) {
  for (const z of [55.5, 100, 149]) if (z !== 100 || x < -16 || x > 12) paint(x, x + 2.5, z - 0.08, z + 0.08);
}
for (let z = 64; z < 142; z += 6) for (const x of [-2.75, 4.75]) if (z < 92 || z > 106) paint(x - 0.08, x + 0.08, z, z + 2.5);
for (let i = 0; i < 12; i++) for (const z of [92.75, 105.25]) paint(-5 + i, -4.5 + i, z - 1, z + 1);

// The way down from the favela ---------------------------------------------------------------------------------------

{
  const tops = ['favela_concrete', 'favela_cement', 'favela_concrete', 'wet_asphalt', 'favela_concrete', 'favela_cement', 'favela_concrete'];
  const cuts = [-36, ...WAYS.flat(), 36];
  tops.forEach((top, i) => put(box(cuts[i], cuts[i + 1], G - 1, 0, 46, NORTH, { all: 'favela_brick', top })));
  // The avenue, between walls that go down with it.
  const [a, b] = WAYS[1], run = 13, steps = 5;
  put({ shape: 'ramp', at: [(a + b) / 2, G, NORTH + run / 2], size: [b - a, -G, run], tex: { all: 'favela_brick', top: 'wet_asphalt' } });
  for (let i = 0; i < steps; i++) {
    const z = NORTH + (i * run) / steps, top = (G * i) / steps + 0.9;
    put(box(a - 0.25, a, G, top, z, z + run / steps, lowWall), box(b, b + 0.25, G, top, z, z + run / steps, lowWall));
  }
  for (const [from, to] of [WAYS[0], WAYS[2]]) put(stairs('n', (from + to) / 2, NORTH - G / 2, to - from, -G, undefined, G));
  // The backs of the houses, high above the city's first street.
  for (const [x, up, size, pic] of [
    [-33, 0.5, 2, 'favela_window'], [-27, 3.5, 2, 'favela_window_lit'], [-14, 3.5, 2, 'favela_laundry'], [-8, 0.5, 2, 'favela_ac'], [-8, 6.5, 2, 'favela_window_lit'],
    [10, 3.5, 2, 'favela_curtains'], [16, 0.5, 2, 'favela_window'], [16, 6.5, 2, 'favela_laundry'], [28, 3.5, 2, 'favela_window_lit'], [33, 0.5, 2, 'favela_ac'],
  ] as const) put(panel('s', NORTH, x, up, size, pic));
  for (const x of [-32, -10, 12, 31]) put(panel('s', NORTH, x, G, 3, 'centro_tags'));
}

// Buildings nobody gets into, all around ---------------------------------------------------------------------------------

/** The facades' pictures show storeys and bays of 3 m, so all of this measures multiples of 3. */
const STOREY = 3, FACADE = { texScale: 6 };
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
const O = 'centro_office', C = 'centro_glass', B = 'centro_sobrado';
skyline('s', NORTH, WEST, [[9, 6, O], [9, 4, B], [6, 7, O]]);
skyline('s', NORTH, 36, [[9, 5, B], [6, 8, O], [9, 6, O]]);
skyline('e', WEST, 48, [[12, 7, O], [9, 4, B], [15, 9, C], [9, 5, B], [12, 8, O], [18, 5, O], [9, 4, B], [12, 10, C], [12, 6, O]]);
skyline('w', EAST, 48, [[9, 5, O], [15, 8, C], [12, 6, O], [9, 4, B], [15, 7, O], [12, 5, B], [15, 11, O], [21, 6, O]]);
skyline('n', SOUTH, WEST, [[12, 5, O], [9, 4, B], [15, 9, O], [9, 5, B], [12, 7, C], [15, 5, O], [9, 4, B], [12, 8, O], [15, 10, C], [12, 6, O]]);
// The tower by the car park, a storey too deep into it.
tower([33, 48, 120, 141], 9, C, 'nw');
tower([36, 48, 126, 141], 13, C);

// Buildings to go into -------------------------------------------------------------------------------------------------------

interface Shell {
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
const inner = { all: 'favela_concrete', top: 'favela_cement', pz: 'favela_riser' };
/** A flight up one storey. (x, z) is the middle of its footprint. */
const flight = (up: Dir, x: number, y: number, z: number, h: number, w = 1.5) => put(stairs(up, x, z, w, h, inner, y));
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

// The gallery: two floors of shops around a hall whose skylight came down --------------------------------------------------

{
  const x: Range = [-30, -10], z: Range = [65, 89], h = 3.5, U = S + h, hall: Rect = [-22, -14, 72, 83];
  shell({
    x, z, h,
    floors: [{ out: 'favela_cream', in: 'favela_plaster', floor: 'favela_terrazzo' }, { out: 'favela_cream', in: 'favela_cream', floor: 'floor_tile', top: 'favela_red_cement' }],
    holes: [[0, 'e', 70, 74, 0, 2.75], [0, 'e', 80, 84, 0, 2.75], [0, 's', -21, -18], [0, 'w', 75, 77], [1, 'e', 75, 79, 0.75, 2.75]],
    gone: [[hall, well('e', -20, 66.25, h, 2)], [[-21, -15, 73, 82]]],
  });
  flight('e', -20, S, 66.25, h, 2);
  // Shops along the west side, on both floors.
  for (const y of [S, U]) {
    put(wallNS(65.25, 88.75, -24.5, y, h - 0.25, [[68, 70, 0, 2.5], [75, 77, 0, 2.5], [81, 84, 0, 2.5]], 'favela_plaster', 'favela_blue'));
    for (const at of [72.5, 79]) put(wallEW(-29.75, -24.5, at, y, h - 0.25, y === U && at === 79 ? [[-28, -26.5, 0, 2.5]] : [], 'favela_turquoise', 'favela_coral'));
  }
  // What is left of the railing around the hall.
  put(box(-22.25, -22, U, U + 1, 72, 78, 'favela_tin'), box(-14, -13.75, U, U + 1, 75, 83, 'favela_tin'), box(-22, -17, U, U + 1, 83, 83.25, 'favela_tin'));
  heap(-18, S, 78, 6, 5, 1.4, 20);
  put(woodCrate(-12, S, 77, 15), box(-13, -11.5, S, S + 1, 86.5, 87.25, 'favela_boards'), box(-29.25, -28.5, S, S + 1, 80, 83, 'favela_groceries', { texScale: 1 }));
  find('till', 'e', -29.75, 67, S);
  find('till', 'w', -24.75, 74, S);
  find('fridge', 'n', 88.75, -28, S);
  find('till', 'n', 88.75, -14, S);
  find('drawer', 'e', -29.75, 70, U);
  find('till', 'n', 78.75, -26, U);
  find('locker', 'n', 88.75, -27, U);
  bulb(-27, S, 69, h, 6);
  bulb(-27, S, 84, h, 6, 0.3);
  bulb(-12, S, 77.5, h, 6);
  bulb(-27, U, 76, h, 6);
  bulb(-17, U, 86, h, 6, 0.2);
  sign('e', -10, 77, S + 3.75, 2, 'centro_shop');
}

// The offices that came down: half of three floors, open to the street like a doll's house -----------------------------------------

{
  const x: Range = [-48, -33], z: Range = [65, 77], h = 3.5, floor = (n: number) => S + n * h;
  const E1 = well('n', -34.5, 69, h), W1 = well('n', -46.5, 69, h);
  shell({
    x, z, h, open: 's',
    floors: [{ out: 'favela_concrete', in: 'favela_cement', floor: 'floor_tile' }, { out: 'favela_concrete', in: 'favela_plaster', floor: 'favela_terrazzo' }, { out: 'favela_concrete', in: 'favela_cement', floor: 'floor_tile' }],
    holes: [[0, 'n', -42, -39.5], [0, 'e', 72, 74]],
    // Each floor broke off along another line.
    gone: [[E1, [-39.5, -36, 74.5, 77]], [W1, [-45, -40, 75, 77], [-36, -33, 73.5, 77]], [E1, [-48, -42, 73, 77], [-39, -36, 74.5, 77]]],
  });
  flight('n', -34.5, floor(0), 69, h);
  flight('n', -46.5, floor(1), 69, h);
  flight('n', -34.5, floor(2), 69, h);
  for (const px of [-44, -40]) put(box(px - 0.25, px + 0.25, S, floor(2) - 0.25, 72, 72.5, 'favela_concrete'));
  // The other half, now a way up to the first floor.
  fallen('n', -43.5, S, 82, 5, h, 10);
  heap(-37, S, 82.5, 6, 7, 2.2, 75);
  heap(-46, S, 87.5, 5, 4, 1.2, 10);
  put(box(-33.5, -33, S, S + 2.5, 80, 82, 'favela_concrete'), box(-48, -47.5, S, S + 4.5, 77, 79, 'favela_concrete'), box(-48, -47.5, S, S + 2, 79, 81.5, 'favela_concrete'));
  put(wallEW(-42, -36, 70, floor(1), h - 0.25, [[-40, -38.5, 0, 2.5]], 'favela_plaster', 'favela_cream'));
  put(box(-42, -40.5, floor(0), floor(0) + 0.75, 74, 74.75, 'favela_boards'), box(-44, -42.5, floor(2), floor(2) + 0.75, 68, 68.75, 'favela_boards'));
  find('files', 's', 65.25, -37.5, floor(0));
  find('files', 'e', -47.75, 73, floor(0));
  find('files', 's', 65.25, -40, floor(1));
  find('files', 's', 65.25, -38.5, floor(1));
  find('drawer', 'e', -47.75, 71.5, floor(2));
  find('files', 's', 65.25, -39, floor(2));
  find('locker', 's', 65.25, -44, floor(3));
  bulb(-41, floor(0), 68, h, 6);
  bulb(-38, floor(1), 68, h, 7, 0.25);
  bulb(-42, floor(2), 67.5, h, 6);
  put(box(-48, -47.75, floor(3), floor(3) + 1, 65, 73, lowWall), box(-47.75, -33, floor(3), floor(3) + 1, 65, 65.25, lowWall));
}

// The bank, with columns to the avenue and a vault at the back ----------------------------------------------------------------------

{
  const x: Range = [13.5, 29.5], z: Range = [65, 87], h = 5.5;
  shell({
    x, z, h, bay: 5.5, sill: [2, 4.25], floors: [{ out: 'concrete', in: 'favela_cream', floor: 'favela_star_tile' }],
    holes: [[0, 'w', 74, 78, 0, 3.25], [0, 'n', 24.5, 26.5], [0, 'e', 69, 71.5, 0, 2.5]],
    gone: [[[15, 19, 80, 84]]],
  });
  for (const cz of [67, 72, 80, 85]) pillar(12.25, S, cz, 1, h - 0.25);
  put(box(11.5, 13.5, S + h - 0.25, S + h + 0.75, 65, 87, 'concrete'), box(10.75, 13.5, S, S + 0.25, 73, 79, 'favela_concrete'));
  sign('w', 11.5, 76, S + h + 0.75 - 2.5, 2.5, 'centro_banco');
  // The counter, and offices behind it.
  put(box(19, 19.75, S, S + 1.1, 65.25, 73, { all: 'favela_boards', top: 'favela_terrazzo' }), box(19, 19.75, S, S + 1.1, 75, 80, { all: 'favela_boards', top: 'favela_terrazzo' }));
  put(wallNS(65.25, 78.5, 22.5, S, h - 0.25, [[70, 72.5, 0, 2.5]], 'favela_cream', 'favela_plaster'));
  // Steel all around the vault. Its door never closed again.
  put(
    { ...wallEW(21.5, 29.25, 78.5, S, h - 0.25, [[23.5, 25.75, 0, 2.5]], 'lab_panel', 'lab_panel'), texScale: 2 },
    { ...wallNS(78.75, 86.75, 21.5, S, h - 0.25, [], 'lab_panel', 'lab_panel'), texScale: 2 },
    { shape: 'box', at: [26.6, S, 77.6], yaw: 35, size: [2.25, 2.25, 0.3], tex: { all: 'favela_tin', pz: 'door_safe', nz: 'door_safe' }, texScale: 2.25 },
  );
  find('till', 'e', 19.75, 67, S);
  find('till', 'e', 19.75, 71, S);
  find('files', 'w', 29.25, 67, S);
  find('files', 'w', 29.25, 74, S);
  find('vault', 'w', 29.25, 81, S);
  find('vault', 'w', 29.25, 84, S);
  find('vault', 'n', 86.75, 24, S);
  find('safe', 'e', 21.75, 83.5, S);
  put(box(25, 26.75, S, S + 0.75, 66.5, 67.25, 'favela_boards'), box(15.5, 16.25, S, S + 0.5, 68, 71, 'favela_blue'));
  heap(17, S, 82, 4, 3.5, 1, 50);
  bulb(16.5, S, 76, h, 9);
  bulb(26, S, 71, h, 7);
  bulb(25.5, S, 82.5, h, 10);
}

// The petrol station --------------------------------------------------------------------------------------------------------------

{
  for (const [px, pz] of [[36, 67], [46, 67], [36, 75], [46, 75]]) put(box(px - 0.25, px + 0.25, S, S + 4.75, pz - 0.25, pz + 0.25, 'favela_cream'));
  put(box(34, 48, S + 4.75, S + 5.5, 65, 77, { all: 'favela_red_cement', bottom: 'ceiling', top: 'favela_tin' }));
  for (const pz of [68.5, 73.5]) {
    put(box(37.5, 44.5, S, S + 0.25, pz - 0.6, pz + 0.6, 'favela_concrete'));
    for (const px of [39, 43]) put(box(px - 0.45, px + 0.45, S + 0.25, S + 1.9, pz - 0.3, pz + 0.3, { all: 'favela_red_cement', pz: 'favela_meter', nz: 'favela_meter' }, { texScale: 0.9 }));
  }
  shell({ x: [35, 48], z: [82, 90], h: 3.5, bay: 0, floors: [{ out: 'favela_cream', in: 'favela_kitchen', floor: 'favela_ceramic' }], holes: [[0, 'n', 40.5, 42.5], [0, 'n', 36, 39.5, 1, 2.5], [0, 'n', 43.5, 47, 1, 2.5], [0, 'w', 86, 88]] });
  put(box(38, 41, S, S + 1.25, 85.5, 86, 'favela_groceries', { texScale: 1.25 }), box(42.5, 45, S, S + 1.25, 85.5, 86, 'favela_groceries', { texScale: 1.25 }));
  find('till', 's', 82.25, 44.5, S);
  find('fridge', 'n', 89.75, 38, S);
  find('fridge', 'n', 89.75, 39.5, S);
  find('toolbox', 'w', 47.75, 88, S);
  put(box(48.75, 49.25, S, S + 5, 63, 63.5, 'favela_tin'), box(48, 50, S + 5, S + 7, 63.1, 63.4, 'ceiling'));
  sign('n', 63.1, 49, S + 5, 2, 'centro_posto');
  sign('s', 63.4, 49, S + 5, 2, 'centro_posto');
  put({ shape: 'prefab', name: 'wreck', at: [41, S, 71], yaw: 4 }, { shape: 'prefab', name: 'wreck', at: [33, S, 80.5], yaw: 70 });
  lamp(41, S + 4.4, 71, 26, 0.25, '#dfe8d0');
  bulb(41.5, S, 87.5, 3.5);
}

// The viaduct ---------------------------------------------------------------------------------------------------------------------

{
  const N = 96, Z = 104, under = DECK - 0.75;
  const road = (x0: number, x1: number) => put(box(x0, x1, under, DECK, N, Z, { all: 'concrete', top: 'asphalt' }));
  road(WEST, -14);
  road(14, 36);
  // Down to the street in the east. In the middle a piece fell and leans against what still stands.
  put({ shape: 'ramp', at: [45, G, 100], yaw: 90, size: [8, DECK - G, 18], tex: { all: 'concrete', top: 'asphalt' } });
  fallen('w', -7.5, G, 100, 6.5, DECK - G, 13, 'asphalt');
  heap(3, G, 98, 4, 3.5, 1.1, 60);
  heap(-3, G, 103.5, 5, 2.5, 0.9, 5);
  for (const x of [-52, -38, -24, 18, 32]) put(box(x - 0.6, x + 0.6, G, under - 0.75, 98.5, 101.5, 'concrete'), box(x - 0.75, x + 0.75, under - 0.75, under, 96.5, 103.5, 'concrete'));
  // Parapets, with gaps where something went over the edge.
  const rail = (x0: number, x1: number, z: number) => put(box(x0, x1, DECK, DECK + 0.9, z - 0.15, z + 0.15, 'concrete'));
  for (const [a, b] of [[-60, -44], [-40, -26], [-24, -16], [15, 27], [30, 36]]) rail(a, b, N + 0.15);
  for (const [a, b] of [[-55.5, -35], [-31, -18], [16, 36]]) rail(a, b, Z - 0.15);
  for (let i = 0; i < 6; i++) for (const z of [N + 0.15, Z - 0.15]) put(box(36 + i * 3, 39 + i * 3, G, DECK - i + 0.6, z - 0.15, z + 0.15, 'concrete'));
  // Steps down to the western street.
  put(stairs('n', -57.5, Z + (DECK - G) / 2, 3, DECK - G, { all: 'concrete', top: 'favela_cement', pz: 'favela_riser' }, G));
  put(
    { shape: 'prefab', name: 'bus', at: [-46, DECK, 98.2], yaw: 4 }, { shape: 'prefab', name: 'wreck', at: [-33, DECK, 101.5], yaw: 160 }, { shape: 'prefab', name: 'wreck', at: [-20, DECK, 98.5], yaw: 25 },
    { shape: 'prefab', name: 'wreck', at: [22, DECK, 101.6], yaw: 185 }, { shape: 'prefab', name: 'kombi', at: [29.5, DECK, 98.6], yaw: 12 },
    woodCrate(-28, DECK, 102.6, 10, 1.25), woodCrate(24.5, DECK, 97.4, 30),
  );
  find('cargo', 'n', Z - 0.3, -25, DECK);
  find('toolbox', 's', N + 0.3, 17, DECK);
  // People lived under it.
  put({ shape: 'prefab', name: 'stall', at: [-45, G, 103], yaw: 180 }, { shape: 'prefab', name: 'stall', at: [25, G, 97.5] });
  put(box(-33, -31, G, G + 0.3, 101.5, 102.5, 'favela_blue'), box(-29.5, -27.5, G, G + 0.3, 97.5, 98.5, 'favela_coral'), box(-36, -35.5, G, G + 1.75, 97, 102, 'favela_tin'), box(-34, -30, G, G + 1, 96, 96.25, 'favela_tin'));
  pillar(-31, G, 99.8, 0.65, 0.85, 'centro_rust');
  fire(-31, G + 1.35, 99.8, 0.5);
  find('toolbox', 'e', -35.5, 100, G);
  find('drawer', 'w', 31.4, 100, G);
  lamp(-47, under - 0.6, 99, 16, 0.2);
  lamp(24, under - 0.6, 101, 18);
  lamp(-24, DECK + 4.5, 103.4, 20, 0.15);
  lamp(27, DECK + 4.5, 96.6, 20);
}

// The square, its fountain and its newsstand --------------------------------------------------------------------------------------------

{
  const [fx, fz] = [-20, 121];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (i !== 3) put({ shape: 'box', at: [fx + Math.cos(a) * 4, S, fz + Math.sin(a) * 4], yaw: 90 - (a * 180) / Math.PI, size: [3.45, 0.6, 0.5], tex: 'favela_concrete' });
  }
  put({ shape: 'cylinder', at: [fx, S, fz], size: [7.8, 0.04, 7.8], sides: 8, tex: 'favela_wet', collide: false });
  put(box(fx - 0.9, fx + 0.9, S, S + 1.4, fz - 0.9, fz + 0.9, 'concrete'), box(fx - 0.4, fx + 0.4, S + 1.4, S + 6, fz - 0.4, fz + 0.4, 'favela_concrete'), box(fx - 0.55, fx + 0.55, S + 1.4, S + 1.7, fz - 0.55, fz + 0.55, 'favela_concrete'));
  /** A dead tree in a stone bed. */
  const tree = (x: number, z: number, turn: number) => {
    const bark = 'mata_earth';
    put(box(x - 0.9, x + 0.9, S, S + 0.4, z - 0.9, z + 0.9, { all: 'favela_concrete', top: 'mata_earth' }), { shape: 'cylinder', at: [x, S + 0.4, z], size: [0.42, 3, 0.42], sides: 6, tex: bark }, { shape: 'cylinder', at: [x, S + 3.4, z], size: [0.26, 2, 0.26], sides: 5, tex: bark });
    for (let i = 0; i < 4; i++) {
      const a = turn + i * 1.7, y = S + 3 + i * 0.55, reach = 1.5 - i * 0.2, yaw = (-a * 180) / Math.PI;
      put(
        { shape: 'box', at: [x + Math.cos(a) * reach * 0.5, y, z + Math.sin(a) * reach * 0.5], yaw, size: [reach, 0.12, 0.12], tex: bark, collide: false },
        { shape: 'box', at: [x + Math.cos(a) * reach, y, z + Math.sin(a) * reach], yaw, size: [0.1, 1.1, 0.1], tex: bark, collide: false },
        { shape: 'box', at: [x + Math.cos(a) * (reach + 0.35), y + 0.9, z + Math.sin(a) * (reach + 0.35)], yaw, size: [0.7, 0.08, 0.08], tex: bark, collide: false },
      );
    }
  };
  for (const [x, z, t] of [[-29, 112, 0], [-21, 111.5, 1.1], [-12, 112, 2.3], [-11, 121, 0.6], [-11, 131, 1.9], [-21, 132, 2.8], [-24, 140.5, 0.3]]) tree(x, z, t);
  const bench = (x: number, z: number, yaw: number) => put({ shape: 'box', at: [x, S, z], yaw, size: [2, 0.45, 0.6], tex: { all: 'favela_concrete', top: 'favela_boards' }, texScale: 1 });
  for (const [x, z, yaw] of [[-25, 112, 0], [-16.5, 112, 5], [-11, 126, 90], [-26.5, 121, 90], [-16, 131, -10], [-26, 129, 30]]) bench(x, z, yaw);
  // The newsstand.
  put(box(-12, -9, S, S + 1, 115, 117, 'favela_shutter', { texScale: 1 }), box(-12, -9, S + 2.25, S + 2.5, 114.5, 117.5, 'favela_tin'), ...[-12, -9.2].flatMap((x) => [115, 116.8].map((z) => box(x, x + 0.2, S + 1, S + 2.25, z, z + 0.2, 'favela_tin'))));
  find('till', 'w', -12, 116, S);
  lamp(-24, S + 4.5, 117, 26);
  lamp(-14, S + 4.5, 127, 24, 0.12);
  lamp(-9.5, S + 4.5, 136, 20);
}

// The cinema ----------------------------------------------------------------------------------------------------------------------

{
  const x: Range = [-49, -35], z: Range = [111, 139], h = 6;
  shell({
    x, z, h, bay: 0, floors: [{ out: 'favela_red_cement', in: 'favela_coral', floor: 'favela_boards' }],
    holes: [[0, 'e', 112.5, 116.5, 0, 3], [0, 'w', 135.5, 137.5]], gone: [[[-46, -40, 125, 132]]],
  });
  put(wallEW(-48.75, -35.25, 118, S, h - 0.25, [[-47, -45, 0, 2.5], [-39, -37, 0, 2.5]], 'favela_cream', 'favela_coral'));
  put(box(-35, -32.5, S + 3.5, S + 4.5, 110.5, 118.5, { all: 'favela_cream', bottom: 'ceiling_light_panel' }));
  sign('e', -35, 114.5, S + 4.5, 3, 'centro_cine');
  // The screen, and rows of seats with two aisles.
  put(box(-47, -37, S + 1.25, S + 5.25, 138.5, 138.75, 'favela_ceiling', { texScale: 4 }), box(-48, -36, S, S + 0.75, 137, 138.75, 'favela_boards'));
  for (let i = 0; i < 6; i++) {
    const at = 121 + i * 2.25;
    put(box(-46.75, -42.75, S, S + 0.9, at, at + 0.6, 'favela_red_cement', { texScale: 1 }));
    if (i !== 3) put(box(-41.25, -37.25, S, S + 0.9, at, at + 0.6, 'favela_red_cement', { texScale: 1 }));
  }
  heap(-43, S, 128.5, 5, 4, 1.3, 30);
  put(box(-43.5, -40.5, S, S + 1.1, 113, 113.75, { all: 'favela_boards', top: 'favela_terrazzo' }));
  find('till', 'e', -48.75, 113, S);
  find('fridge', 's', 111.25, -45, S);
  find('drawer', 'n', 118, -42, S);
  find('locker', 'e', -48.75, 134, S);
  find('drawer', 'w', -35.25, 136, S);
  bulb(-41, S, 115, h, 9, 0.15);
  // Somebody still runs the projector.
  entities.push({ ...light([-42, S + 4.5, 119], 34, 26, '#c8d4ff', 0.45), bare: true } as MapEntity);
}

// The police station and the car park behind it ------------------------------------------------------------------------------------

{
  const x: Range = [13.5, 28.5], z: Range = [111, 129], h = 3.5, U = S + h;
  shell({
    x, z, h, floors: [{ out: 'favela_plaster', in: 'favela_cement', floor: 'tile_subway_floor' }, { out: 'favela_plaster', in: 'favela_cream', floor: 'favela_ceramic' }],
    holes: [[0, 'w', 116, 119], [0, 'e', 113, 115], [1, 'e', 119, 121.5, 0.5, 2.75]], gone: [[well('n', 27, 118.5, h)], [[14, 18, 124, 128.75]]],
  });
  flight('n', 27, S, 118.5, h);
  sign('w', 13.5, 117.5, S + 3.75, 2.5, 'centro_policia');
  // Cells: bars stop bodies, not bullets.
  const bars = { blocksShots: false, texScale: 2 }, wire = { all: 'chainlink_fence', top: '', bottom: '' };
  put(wallEW(13.75, 24.5, 121, S, h - 0.25, [[15, 17, 0, 2.5]], 'favela_cement', 'favela_block'));
  put(box(18, 18.06, S, S + 3.25, 121.25, 124.5, wire, bars), box(18, 18.06, S, S + 3.25, 126.5, 128.75, wire, bars));
  put(box(18.06, 28.25, S, S + 3.25, 124.9, 124.96, wire, bars));
  put(wallNS(121.25, 124.9, 24.25, S, h - 0.25, [[122, 123.75, 0, 2.5]], 'favela_block', 'favela_block'));
  put(box(16, 16.75, S, S + 1.1, 113, 115.5, { all: 'favela_boards', top: 'favela_terrazzo' }), box(16.75, 19.5, S, S + 1.1, 113, 113.75, { all: 'favela_boards', top: 'favela_terrazzo' }));
  put(wallNS(111.25, 128.75, 20.5, U, h - 0.25, [[113, 115, 0, 2.5], [123, 125, 0, 2.5]], 'favela_cream', 'favela_blue'), wallEW(13.75, 20.5, 119, U, h - 0.25, [], 'favela_cream', 'favela_cream'));
  put(box(16, 17.75, U, U + 0.75, 114, 114.75, 'favela_boards'), box(23, 24.75, U, U + 0.75, 124, 124.75, 'favela_boards'));
  // Plaster that fell with the roof.
  put({ shape: 'box', at: [16, U, 126.5], yaw: 30, size: [2.5, 0.4, 1.5], tex: 'centro_rubble' });
  find('files', 's', 111.25, 18, S);
  find('locker', 's', 111.25, 23, S);
  find('drawer', 'n', 128.75, 21, S);
  find('locker', 'e', 13.75, 113, U);
  find('files', 'e', 13.75, 116.5, U);
  find('files', 'e', 13.75, 121.5, U);
  find('safe', 'n', 128.75, 24, U);
  find('locker', 'n', 128.75, 26.5, U);
  bulb(22, S, 116, h, 7);
  bulb(21.5, S, 127, h, 6, 0.4);
  bulb(17, U, 115, h, 6);
  bulb(24.5, U, 126, h, 7);
  // The car park, fenced towards the street.
  const fence = (x0: number, x1: number, z0: number, z1: number) => put(box(x0, x1, S, S + 2.5, z0, z1, wire, bars));
  fence(49.9, 49.95, 108, 112);
  fence(49.9, 49.95, 116, 120);
  fence(31, 38, 108.05, 108.1);
  fence(43, 49.9, 108.05, 108.1);
  for (let i = 0; i < 6; i++) put(box(32 + i * 2.8, 32.1 + i * 2.8, S, S + 0.015, 113.5, 118.5, 'favela_ceiling', { collide: false }));
  put({ shape: 'prefab', name: 'wreck', at: [33.4, S, 116], yaw: 88 }, { shape: 'prefab', name: 'wreck', at: [39, S, 115.6], yaw: 94 }, { shape: 'prefab', name: 'wreck', at: [46.5, S, 111], yaw: 20 });
  // Rubble in the lot between the station and the tower.
  heap(24, S, 137, 7, 6, 1.8, 40);
  heap(16, S, 140, 5, 4, 1.1, 110);
  put(crate(28.5, S, 133, 10), crate(28.6, S + 1, 133.1, 30), woodCrate(20, S, 132.5, 25, 1.25), box(12, 16, S, S + 1, 133, 133.25, lowWall));
  find('cargo', 'n', 143.5, 29, S);
  lamp(30.5, S + 4.5, 114, 22);
  lamp(41, S + 4.5, 118.5, 18, 0.2);
  lamp(20, S + 4.5, 143, 18);
}

// The metro station below the square ---------------------------------------------------------------------------------------------------

{
  const [x0, x1, z0, z1] = [-36, -8, 131, 152], edge = 145.5, top = G - 1, tile = 'tile_subway', wall = { texScale: 2 };
  put(
    box(x0, x1, DEEP - 1, DEEP, z0, edge, { all: 'concrete', top: 'tile_subway_floor' }), box(x0, x1, DEEP - 2, DEEP - 1, edge, z1, 'favela_concrete'),
    box(x0 - 0.5, x0, DEEP - 2, top, z0 - 0.5, z1 + 0.5, tile, wall), box(x1, x1 + 0.5, DEEP - 2, top, z0 - 0.5, z1 + 0.5, tile, wall),
    box(x0, x1, DEEP - 2, top, z0 - 0.5, z0, tile, wall), box(x0, x1, DEEP - 2, top, z1, z1 + 0.5, tile, wall),
    box(x0, x1, DEEP, DEEP + 0.02, edge - 0.6, edge - 0.2, 'hazard_stripe', { texScale: 0.4, collide: false }),
    ...[147.2, 149.2].map((z) => box(x0, x1, DEEP - 1, DEEP - 0.85, z - 0.05, z + 0.05, 'centro_rust', { collide: false })),
    // Where the tunnel goes on.
    box(x0, x0 + 0.05, DEEP - 1, DEEP + 3, 146, 150.5, 'ceiling', { collide: false }), box(x1 - 0.05, x1, DEEP - 1, DEEP + 3, 146, 150.5, 'ceiling', { collide: false }),
  );
  // Above ground each stair has a wall around it, open where the steps begin, and a light that is seen across the square.
  const [a, b] = SHAFTS;
  put(stairs('n', (a[0] + a[1]) / 2, (a[2] + a[3]) / 2, a[1] - a[0], G - DEEP, { all: 'concrete', top: 'favela_cement', pz: 'favela_riser' }, DEEP));
  put(stairs('e', (b[0] + b[1]) / 2, (b[2] + b[3]) / 2, b[3] - b[2], G - DEEP, { all: 'concrete', top: 'favela_cement', pz: 'favela_riser' }, DEEP));
  put(
    box(a[0] - 0.25, a[0], S, S + 1, a[2], a[3] + 0.25, tile, wall), box(a[1], a[1] + 0.25, S, S + 1, a[2], a[3] + 0.25, tile, wall), box(a[0], a[1], S, S + 1, a[3], a[3] + 0.25, tile, wall),
    box(b[0] - 0.25, b[1], S, S + 1, b[2] - 0.25, b[2], tile, wall), box(b[0] - 0.25, b[1], S, S + 1, b[3], b[3] + 0.25, tile, wall), box(b[0] - 0.25, b[0], S, S + 1, b[2], b[3], tile, wall),
  );
  for (const [x, z] of [[-27.4, 130.6], [-11.6, 143.7]]) {
    put(box(x - 0.1, x + 0.1, S, S + 3, z - 0.1, z + 0.1, 'favela_tin'), box(x - 0.6, x + 0.6, S + 3, S + 4.2, z - 0.1, z + 0.1, 'ceiling'));
    for (const [dir, line] of [['n', z - 0.1], ['s', z + 0.1]] as const) sign(dir, line, x, S + 3, 1.2, 'centro_metro');
    entities.push({ ...light([x, S + 4.6, z], 12, 12, '#7fa8ff'), bare: true, beacon: 90 } as MapEntity);
  }
  // Barriers, ticket office, columns and a train that never left.
  for (let x = -26; x < -18.5; x += 1.75) put(box(x, x + 0.4, DEEP, DEEP + 1, 135.5, 137, 'favela_tin'));
  put(box(-36, -31.5, DEEP, DEEP + 1.1, 138, 138.5, { all: tile, top: 'favela_terrazzo' }));
  for (const x of [-32, -24, -19]) put(box(x - 0.4, x + 0.4, DEEP, top, 143, 143.8, tile, wall));
  put(
    ...[[-33, -29.5], [-28, -24.5], [-23, -19.5]].map(([p, q]) => box(p, q, DEEP, DEEP + 2.4, 145.9, 146, { all: 'metal_shutter' }, { texScale: 2.4 })),
    box(-33, -19.5, DEEP - 0.35, DEEP, 145.9, 148.9, { all: 'favela_tin', top: 'tile_subway_floor' }), box(-33, -19.5, DEEP + 2.4, DEEP + 2.6, 145.9, 148.9, { all: 'favela_tin', bottom: 'ceiling' }),
    box(-33, -19.5, DEEP, DEEP + 1, 148.8, 148.9, 'metal_shutter'), box(-33, -32.9, DEEP, DEEP + 2.4, 146, 148.8, 'metal_shutter'), box(-19.6, -19.5, DEEP, DEEP + 2.4, 146, 148.8, 'metal_shutter'),
    ...[-33, -27, -19.6].map((x) => box(x, x + 0.1, DEEP + 1, DEEP + 2.4, 148.8, 148.9, 'favela_tin')),
  );
  find('till', 's', z0, -34, DEEP);
  find('locker', 'e', x0, 135.5, DEEP);
  find('locker', 's', z0, -11, DEEP);
  find('drawer', 'e', -32.9, 147.5, DEEP);
  find('cargo', 'w', x1, 144, DEEP);
  for (const x of [-26, -14]) put({ shape: 'box', at: [x, top - 0.06, 134], size: [2, 0.06, 2], tex: { all: 'favela_tin', bottom: 'ceiling_light_panel' }, collide: false });
  entities.push(
    { ...light([-26, top - 0.5, 134], 14, 14, '#d8e6e0', 0.25), bare: true } as MapEntity, { ...light([-14, top - 0.5, 134], 12, 13, '#d8e6e0'), bare: true } as MapEntity,
    { ...light([-26, DEEP + 2, 147.4], 6, 8, '#ffcf8a', 0.3), bare: true } as MapEntity, light([-27, top - 0.7, 142], 12, 13, '#ffcf8a'),
    { type: 'extraction', at: [-26, DEEP, 141.5], size: [10, 3.5, 7], name: 'Metro' },
  );
}

// Streets ---------------------------------------------------------------------------------------------------------------------------

{
  const wreck = (x: number, z: number, yaw: number) => put({ shape: 'prefab', name: 'wreck', at: [x, G, z], yaw });
  for (const [x, z, yaw] of [[-40, 57, 8], [-29, 53.5, 190], [14, 58.5, 170], [30, 54, 12], [44, 57.5, 95], [-3.5, 70, 80], [6, 78, 268], [-54, 72, 95], [-55.5, 88, 60], [54, 70, 88], [53, 86, 110],
    [5.5, 112, 85], [-3, 121, 100], [4, 134, 265], [-54, 126, 88], [54, 128, 92], [-38, 147, 5], [14, 151.5, 175], [36, 147.5, 14]]) wreck(x, z, yaw);
  // Two buses block most of a street each. The way through is inside, or around them.
  put({ shape: 'prefab', name: 'bus', at: [1, G, 88.5], yaw: 14 }, { shape: 'prefab', name: 'bus', at: [-1.5, G, 148.5], yaw: 62 });
  // The strip in the middle of the avenue.
  for (const [a, b] of [[66, 82], [112, 130], [134, 141]]) put(box(0.25, 1.75, G, G + 0.3, a, b, { all: 'favela_concrete', top: 'mata_earth' }));
  // A barricade across the market street, from when somebody still held it.
  put(crate(-13, G, 57, 20), crate(-13.4, G, 58.4, 5), crate(-13.2, G + 1, 57.6, 40), woodCrate(-12.6, G, 55.6, 12, 1.25), box(-15, -12, G, G + 1, 60, 60.5, 'concrete_stripe'), box(-14, -13.5, G, G + 1, 51, 54, 'concrete_stripe'));
  for (const [x, z, long] of [[18, 104, 0], [9, 109, 1], [-52, 110, 0], [51, 95, 1], [24, 146, 0], [-20, 152, 0]]) put(box(x, x + (long ? 0.5 : 3), G, G + 1, z, z + (long ? 3 : 0.5), 'concrete_stripe'));
  heap(-34, G, 60, 5, 3.5, 1.1, 15);
  heap(40, G, 50.8, 6, 3.4, 1.4, 0);
  heap(-57, G, 95, 4, 4, 1.2, 40);
  heap(52, G, 150, 5, 4, 1.4, 70);
  put({ shape: 'prefab', name: 'stall', at: [-37, G, 51], yaw: 0 }, { shape: 'prefab', name: 'stall', at: [13, G, 51], yaw: 0 }, { shape: 'prefab', name: 'stall', at: [30, G, 60], yaw: 180 });
  find('drawer', 'n', 61.9, -44, G);
  // Few of the street lamps still work.
  for (const [x, z, power, flicker] of [[-44, 61.5, 22, 0], [-14, 61.5, 24, 0], [11, 61.5, 24, 0.15], [44, 61.5, 20, 0], [-8.5, 80, 22, 0], [10.5, 90, 20, 0.2], [-51, 80, 20, 0], [51, 92, 22, 0], [10.5, 122, 22, 0],
    [-51, 118, 20, 0.2], [51, 122, 20, 0], [-40, 144.5, 20, 0], [10.5, 144.5, 24, 0], [40, 144.8, 20, 0.15], [51, 153.9, 22, 0], [-51, 153.9, 20, 0]]) lamp(x, G + 4.75, z, power, flicker || undefined);
}

// Nobody leaves the city over its roofs: solid air from its last fronts outwards, as on the hill -----------------------------------------

for (const b of [
  box(WEST - 4, WEST, G - 1, 50, 45, SOUTH + 4, ''), box(EAST, EAST + 4, G - 1, 50, 45, SOUTH + 4, ''), box(WEST, EAST, G - 1, 50, SOUTH, SOUTH + 4, ''),
  box(WEST, -36, G - 1, 50, 45, NORTH, ''), box(36, EAST, G - 1, 50, 45, NORTH, ''),
]) blocks.push({ ...b, blocksShots: false, surface: 'concrete', note: 'edge of the city' });

// Who is left -----------------------------------------------------------------------------------------------------------------------

foe('possessed', -30, G, 57, 270);
foe('possessed', 26, G, 57, 90);
foe('possessed', 37, G, 55, 60);
foe('sprinter', -54, G, 80, 180);
foe('possessed', -12, S, 79, 90);
foe('possessed', -27, S, 77, 270);
foe('possessed', -12, S + 3.5, 86, 90);
foe('possessed', -40, S + 3.5, 73, 180);
foe('possessed', 45, S, 79, 0);
foe('possessed', 41, S, 88, 0);
foe('electrician', -45, DECK, 102, 270);
foe('bruiser', 26, G, 101, 90);
foe('possessed', 33, DECK, 100, 270);
foe('possessed', -42, S, 135, 0);
foe('possessed', -14, DEEP, 137, 90);
foe('sprinter', -22, DEEP, 140, 0);
foe('possessed', -28, DEEP, 147.4, 90);
foe('electrician', 40, S, 111, 90);
foe('possessed', 27, G, 150, 90);
// One gang works on the bank's vault, the other holds the police station.
foe('gangster', 16.5, S, 73, 90);
foe('gangster', 24.5, S, 81, 0);
foe('gangster', 26, S, 72.5, 90);
foe('gangster', 16, S, 119.5, 90);
foe('gangster', 23, S, 113.5, 90);
foe('gangster', 23.5, S + 3.5, 121, 0);
// A squad of the Militia patrols the square, above the only way out. The possessed there are gone.
foe('militia', -20, S, 114.5, 90);
foe('militia', -23, S, 114.5, 90);
foe('militia', -23, S, 117, 90);
foe('militia', -26, S, 115.5, 90);
// Where there are tills and files there are people who search them.
foe('scavenger', -38, S, 75, 90);
foe('scavenger', -28, S + 3.5, 86, 180);
foe('scavenger', -33, G, 98, 90);

supply('smg_ammo', -41, S + 7, 72);
supply('shells', 20.5, S, 68);
supply('medkit', 46, S, 84);
supply('plate', -18, DECK, 101);
supply('smg_ammo', 22, S + 3.5, 127);
supply('medkit', -38, S, 116);
supply('plate', -10, DEEP, 137);
supply('shells', 20, S, 126.5);

entities.push({ type: 'player_start', at: [55, G, 152.5], yaw: 90 });

/** Moonlit haze: paler than up in the lanes and clearer, so that the far towers and the hill show as shapes. */
export const centroAir: NonNullable<MapDef['airs']>[number] = {
  x: [-90, 90], z: [26, 190], fade: 24, fog: { color: '#1a2230', near: 10, far: 135 }, ambient: 1.6, haze: 0.8,
};

/** The lower end of the cable car, on stilts over the avenue south of the viaduct. The upper one is in mata.ts. */
export const centroStation: CableStation = { at: [1, G, 126], deck: 4 };

export { blocks as centroBlocks, entities as centroEntities };
