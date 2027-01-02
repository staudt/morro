import type { Block, MapDef, MapEntity, PalmDef, SeaDef, TexSet, V3 } from '../../world/mapFormat';
import { cityKit, minus, type Range, type Rect } from './city';
import { box, crate, flight as stairway, light, stairs, wallEW, wallNS, woodCrate, type Tex } from './kit';
import { east, EAST_STREETS, HARBOUR } from './praiaEast';
import { west, WEST_STREETS } from './praiaWest';

/**
 * Praia: the beach along the southern edge of the city, after Copacabana. x east, y up, z south. It runs from x -280 to
 * 220, the map's whole width. This file has the middle and what all of it shares, praiaWest.ts and praiaEast.ts the rest. The city's blocks line up with those of the old map's downtown, which joins it in the north.
 *
 *   z 120  the town's first row of houses, see jardins.ts. Barricades across the side streets that lead elsewhere
 *   z 144  the city's front: apartments, a hotel, a bar and a market to go into. Alleys between them lead to the town
 *   z 148  avenue, y -3
 *   z 162  calcadao, the wave-patterned promenade, with kiosks and palms
 *   z 170  sand, a metre lower, level and then sloping
 *   z 198  waterline, y -5
 *   z 207  deep enough: nobody gets any farther, except along the pier
 */
const WEST = -280, EAST = 220;
const G = -3;
const NORTH = 120, FRONT = 144, KERB = 148, PROMENADE = 162, STRAND = 170, SLOPE = 186, DEEP = 207.5, END = 208;
/** The level sand, and how far it falls until END. */
const SAND = G - 0.875, FALL = 2.0625;
/** Where the sand ends and the harbour begins. */
const SANDS = HARBOUR.x[0];
/** Everything solid reaches down to here, so that nobody sees under it. */
const BASE = -8;
/** From where to where the town lies behind the front. */
const TOWN: Range = [-94, 86];
/** Side streets, west to east. The middle one is the avenue that comes down from the hill. */
const STREETS: Range[] = [...WEST_STREETS, [-58, -50], [-8, 10], [50, 58], ...EAST_STREETS];

const city = cityKit(G);
const { S, blocks, entities, put, foe, supply, find, shell, flight, well, bulb, heap } = city;

/** A cluster sheltering indoors, with a walkable point on the street outside. */
function sleepers(emergeAt: V3, ...sites: [at: V3, yaw: number][]) {
  for (const [at, yaw] of sites) entities.push({ type: 'enemy_spawn', enemy: 'possessed', at, yaw, dormant: true, emergeAt });
}

export const sea: SeaDef = { y: -5, shore: SLOPE + (SAND + 5) * ((END - SLOPE) / FALL), slope: FALL / (END - SLOPE), x: [-590, 530], z: 620, sand: [WEST, HARBOUR.x[0]] };
/** Height of the sand at z. */
const sand = (z: number) => SAND - Math.max(0, z - SLOPE) * sea.slope;
/** For things on the slope: a little into the sand, on the quarter grid. */
const settled = (z: number) => Math.floor((sand(z) - 0.1) * 8) / 8;

// Ground -------------------------------------------------------------------------------------------------------------

const slab = (x0: number, x1: number, z0: number, z1: number, y: number, top: string, extra: { texScale?: number; texTurn?: boolean } = {}) =>
  put({ ...box(x0, x1, BASE, y, z0, z1, { all: 'centro_shuttering', top }, { ground: true, texScale: extra.texScale }), ...(extra.texTurn && { texTurn: true }) });

// Strips two metres wide carry the markings. What lies between them is the same asphalt.
for (const [z0, z1, top] of [[KERB, 150, 'road_edge'], [150, 154, 'aero_runway'], [154, 156, 'road_double'], [156, 160, 'aero_runway'], [160, PROMENADE, 'road_edge']] as const) {
  slab(WEST - 12, EAST + 12, z0, z1, G, top, { texTurn: true });
}
STREETS.forEach(([a, b]) => slab(a, b, NORTH, KERB, G, 'aero_runway'));
{
  const cuts = [WEST, ...STREETS.flat(), EAST];
  for (let i = 0; i < cuts.length; i += 2) slab(cuts[i], cuts[i + 1], NORTH, KERB, S, 'cidade_pavers');
}
slab(WEST, EAST, PROMENADE, STRAND, S, 'centro_wave', { texScale: 4 });
slab(WEST, SANDS, STRAND, SLOPE, SAND, 'praia_sand');
put(
  { ...box(WEST, SANDS, BASE, SAND - FALL, SLOPE, END, 'praia_sand', { ground: true }) },
  { shape: 'ramp', at: [(WEST + SANDS) / 2, SAND - FALL, (SLOPE + END) / 2], size: [SANDS - WEST, FALL, END - SLOPE], tex: 'praia_sand', ground: true },
);
/** Zebra crossings, where the side streets meet the avenue. */
for (const [a, b] of STREETS) {
  for (let z = KERB + 0.75; z < PROMENADE - 0.5; z += 1.25) put(box(b + 1, b + 3.5, G, G + 0.015, z, z + 0.6, 'favela_ceiling', { collide: false }));
  for (let x = a + 0.75; x < b - 0.5; x += 1.25) put(box(x, x + 0.6, G, G + 0.015, 144.5, 147, 'favela_ceiling', { collide: false }));
}

/** Steps from the promenade down to the sand. */
const STEPS = [-242, -202, -187, -146, -118, -94, -62, -36, -4, 24, 56, 80, 107];
for (const x of STEPS) put(stairs('n', x, STRAND + 0.5, 4, S - SAND, { all: 'centro_shuttering', top: 'centro_render', pz: 'favela_riser' }, SAND));

/** A wide, low mound of sand. */
const dune = (x: number, z: number, w: number, d: number, h: number, yaw = 0) =>
  put({ shape: 'cylinder', at: [x, settled(z), z], yaw, size: [w, h, d], sides: 9, taper: 0.35, tex: 'praia_sand' });
for (const [x, z, w, d, h, yaw] of [[-100, 176, 12, 7, 1.1, 10], [-78, 180, 10, 6, 0.9, 70], [-50, 184, 13, 7, 1.2, 20], [-24, 179, 9, 6, 0.9, 110], [-8, 188, 12, 6, 1.1, -15],
  [14, 181, 11, 7, 1, 40], [36, 187, 12, 6, 1.2, 5], [55, 178, 10, 6, 1, 80], [82, 182, 11, 7, 1.1, 30]] as const) dune(x, z, w, d, h, yaw);

// The city's front ------------------------------------------------------------------------------------------------------

const STOREY = 3;
/**
 * A block of flats: glass behind balconies along its whole width, between painted walls. `from`: height it starts at, when
 * something else is on the ground floor.
 */
function flats(x0: number, x1: number, storeys: number, paint: string, from?: number, awning?: string) {
  const y0 = from ?? S + STOREY, top = y0 + storeys * STOREY, plain = { texScale: 3 };
  if (from === undefined) {
    put(box(x0, x1, S, y0, NORTH, FRONT, 'centro_render'));
    const pics = ['centro_shop', 'metal_shutter', 'centro_tags', 'metal_shutter'];
    for (let x = x0 + 0.5, i = storeys; x + 2.75 <= x1; x += 3, i++) put({ ...box(x, x + 2.75, S, S + 2.75, FRONT, FRONT + 0.05, { all: 'centro_render', pz: pics[i % 4] }, { texScale: 2.75, collide: false }) });
    if (awning) put({ ...box(x0 + 0.5, x1 - 0.5, S + 2.7, S + 3.3, FRONT, FRONT + 1.75, awning), shape: 'ramp', collide: false } as Block);
  }
  put(
    box(x0, x1, y0, top, NORTH, FRONT - 1.25, { all: paint, top: 'favela_concrete', pz: 'centro_glass', ...(paint !== 'cidade_azulejo' && { nz: 'centro_office' }) }, { texScale: paint === 'cidade_azulejo' ? 1.5 : 6 }),
    // The walls between the balconies.
    ...[x0, x1 - 0.5].map((x) => box(x, x + 0.5, y0, top + 1, FRONT - 1.25, FRONT, paint, plain)),
    box(x0 + 0.5, x1 - 0.5, top, top + 1, FRONT - 1.25, FRONT, paint, plain),
    // Water tank and lift house.
    box(x0 + 2, Math.min(x0 + 6, x1 - 1), top, top + 2.5, NORTH + 6, NORTH + 11, 'centro_render'),
  );
  const rail = paint === 'centro_limewash' ? 'centro_render' : 'centro_limewash';
  for (let i = 0; i < storeys; i++) put(box(x0 + 0.5, x1 - 0.5, y0 + i * STOREY - (i || from === undefined ? 0.15 : 0), y0 + i * STOREY + 0.9, FRONT - 1.25, FRONT - 0.125 * (i % 2), i % 5 === 3 ? paint : rail, plain));
}

flats(-110, -97, 9, 'centro_limewash', undefined, 'feira_red');
flats(-97, -87, 12, 'centro_render');
flats(-67, -58, 10, 'favela_blue', undefined, 'feira_green');
flats(-50, -39, 11, 'centro_render', undefined, 'praia_canvas');
flats(-36, -25, 8, 'cidade_azulejo');
flats(10, 15, 10, 'favela_coral');
flats(45, 50, 12, 'centro_render');
flats(58, 72, 9, 'centro_limewash', undefined, 'feira_green');
flats(75, 90, 11, 'favela_cream', undefined, 'feira_red');

/** Alleys through the front to the town, by their western side. They meet the back doors and gaps of the street behind, see jardins.ts. */
const ALLEYS = [-87, -70, -39, -25, 15, 42, 72], ALLEY = 3;
ALLEYS.forEach((x, i) => {
  // A lamp on the wall halfway, and something to hide behind that leaves room to pass.
  entities.push({ ...light([x + 0.3, S + 3.5, 131], 14, 14, '#ffac55', i % 3 === 1 ? 0.2 : undefined), dusk: true } as MapEntity);
  put((i % 2 ? crate : woodCrate)(x + ALLEY - 0.7, S, 124 + (i % 3) * 1.5, i * 7));
});

// The market: one room of empty shelves below ten storeys.
{
  const x: Range = [-84, -70], z: Range = [128, FRONT], h = 3.5;
  shell({ x, z, h, bay: 0, floors: [{ out: 'centro_render', in: 'favela_cream', floor: 'shopping_inlay', top: 'favela_concrete' }], holes: [[0, 's', -79, -75, 0, 2.75], [0, 's', -83, -80, 0.75, 2.5], [0, 's', -74, -71, 0.75, 2.5], [0, 'w', 136.5, 138], [0, 'e', 138, 139.5]] });
  put(box(x[0], x[1], S, S + h, NORTH, z[0], 'centro_render'));
  flats(x[0], x[1], 10, 'favela_plaster', S + h);
  for (const [a, b] of [[-82, -78.5], [-75.5, -72]]) for (const at of [132, 136]) put(box(a, b, S, S + 1.75, at, at + 0.75, 'favela_groceries', { texScale: 1.75 }));
  put(box(-83.5, -80, S, S + 1.1, 140.5, 141.25, { all: 'plywood', top: 'favela_terrazzo' }));
  find('till', 'n', 143.7, -82, S);
  find('fridge', 's', 128.25, -80, S);
  find('fridge', 's', 128.25, -78.5, S);
  find('cargo', 's', 128.25, -73, S);
  bulb(-77, S, 138.5, h, 8, 0.2);
  bulb(-77, S, 130.5, h, 6);
}

// The bar on the corner, open to both streets.
{
  const x: Range = [-22, -8], z: Range = [131, FRONT], h = 3.5;
  shell({
    x, z, h, bay: 0, floors: [{ out: 'cidade_azulejo', in: 'cidade_azulejo', floor: 'favela_terrazzo', top: 'favela_concrete' }],
    holes: [[0, 's', -20.5, -17, 0, 2.75], [0, 's', -15.5, -10, 0, 2.75], [0, 'e', 138, 142.5, 0, 2.75], [0, 'e', 133, 135, 1, 2.5], [0, 'w', 140.5, 142]],
  });
  put(box(x[0], x[1], S, S + h, NORTH, z[0], 'centro_render'));
  flats(x[0], x[1], 9, 'centro_limewash', S + h);
  put({ ...box(-21.5, -8.5, S + 2.9, S + 3.5, FRONT, FRONT + 2, 'feira_green'), shape: 'ramp', collide: false } as Block);
  put(box(-19, -12, S, S + 1.1, 134.5, 135.25, { all: 'favela_boards', top: 'favela_terrazzo' }), wallEW(-21.75, -16, 137, S, h - 0.25, [[-19.5, -17.75, 0, 2.5]], 'favela_cream', 'cidade_azulejo'));
  const table = (tx: number, tz: number, y = S) => put(
    { shape: 'cylinder', at: [tx, y, tz], size: [0.12, 0.7, 0.12], sides: 5, tex: 'favela_tin' }, { shape: 'cylinder', at: [tx, y + 0.7, tz], size: [1, 0.06, 1], sides: 8, tex: 'feira_red' },
    ...[[0.8, 0], [-0.7, 0.3]].map(([a, b]) => box(tx + a - 0.2, tx + a + 0.2, y, y + 0.45, tz + b - 0.2, tz + b + 0.2, 'favela_red_cement')),
  );
  for (const [a, b] of [[-13.5, 139], [-11, 141.5], [-18.5, 141.5], [-19, 146], [-12.5, 146]]) table(a, b);
  find('fridge', 's', 131.25, -16, S);
  find('fridge', 's', 131.25, -14.5, S);
  find('till', 's', 131.25, -11, S);
  find('safe', 's', 131.25, -20.5, S);
  bulb(-14, S, 140, h, 9);
  bulb(-18, S, 133.2, h, 6, 0.3);
}

// The hotel: a hall, two floors of rooms, and a terrace that looks over the whole beach and, behind a yard, the town.
{
  const x: Range = [18, 42], z: Range = [126, FRONT], h = 3.75, at = (n: number) => S + n * h;
  const A = well('w', 38, 127.75, h, 2), B = well('e', 38, 130.25, h, 2);
  const floor = { out: 'centro_limewash', in: 'favela_cream' };
  shell({
    x, z, h, bay: 4, sill: [0.75, 2.5], floors: [{ ...floor, floor: 'shopping_inlay' }, { ...floor, in: 'centro_render', floor: 'favela_boards' }, { ...floor, floor: 'favela_boards', top: 'favela_ceramic' }],
    holes: [[0, 's', 27, 33, 0, 3], [0, 'n', 31.5, 33.5, 0, 2.75], [0, 'w', 128, 130], [0, 'e', 131.5, 133.5], [1, 's', 28, 32, 0, 2.75], [2, 's', 28, 32, 0, 2.75]], gone: [[A], [B], [A]],
  });
  flight('w', 38, at(0), 127.75, h, 2);
  flight('e', 38, at(1), 130.25, h, 2);
  flight('w', 38, at(2), 127.75, h, 2);
  // Hall: columns, the desk and sofas.
  for (const px of [24, 36]) for (const pz of [133.5, 139]) put({ shape: 'cylinder', at: [px, S, pz], size: [0.8, h - 0.25, 0.8], sides: 8, tex: 'cidade_azulejo', texScale: 1.5 });
  put(box(22, 29, S, S + 1.1, 129.5, 130.25, { all: 'favela_boards', top: 'favela_terrazzo' }), box(20, 20.75, S, S + 0.5, 135, 138, 'favela_red_cement'), box(39.5, 40.25, S, S + 0.5, 135, 138, 'favela_red_cement'));
  find('till', 's', 126.25, 23.5, S);
  find('files', 's', 126.25, 22, S);
  find('safe', 's', 126.25, 27.5, S);
  find('locker', 'w', 41.75, 139.5, S);
  // A corridor from the stairs, with rooms towards the sea.
  for (const n of [1, 2]) {
    const y = at(n);
    put(wallEW(18.25, 41.75, 134.5, y, h - 0.25, [[21, 22.5, 0, 2.5], [29, 30.5, 0, 2.5], [37, 38.5, 0, 2.5]], 'favela_cream', n === 1 ? 'favela_blue' : 'favela_coral'));
    for (const wall of [26, 33.75]) put(wallNS(134.75, 143.75, wall, y, h - 0.25, n === 1 ? [[140.5, 142, 0, 2.5]] : [], 'favela_turquoise', 'favela_cream'));
    for (const bed of [19, 31.25, 39.25]) put(box(bed, bed + 1.75, y, y + 0.5, 137.5, 139.5, { all: 'favela_boards', top: n === 1 ? 'praia_canvas' : 'feira_red' }));
    // Balconies, and the walls between them.
    put(box(27, 33, y - 0.25, y, FRONT, FRONT + 2, 'centro_render'), box(27, 33, y, y + 0.9, FRONT + 1.75, FRONT + 2, 'centro_render'), box(27, 27.25, y, y + 0.9, FRONT, FRONT + 1.75, 'centro_render'), box(32.75, 33, y, y + 0.9, FRONT, FRONT + 1.75, 'centro_render'));
    find('drawer', 'e', 18.25, 140.25, y);
    find(n === 1 ? 'drawer' : 'safe', 'n', 143.7, 35.5, y);
    find('drawer', 'w', 41.75, 135.5, y);
    bulb(22, y, 139, h, 6, n === 2 ? 0.3 : undefined);
    bulb(30, y, 132, h, 6);
    bulb(37.5, y, 139, h, 6);
  }
  bulb(30, S, 137, h, 11);
  bulb(30, S, 128, h, 6);
  // The terrace.
  const top = at(3), rail: TexSet = { all: 'centro_limewash', top: 'centro_render' };
  put(box(18, 42, top, top + 1, 143.75, 144, rail), box(18, 42, top, top + 1, 126, 126.25, rail), box(18, 18.25, top, top + 1, 126.25, 143.75, rail), box(41.75, 42, top, top + 1, 126.25, 143.75, rail));
  put(box(33.75, 40, top, top + 1, 129, 129.25, rail), box(39.75, 40, top, top + 1, 126.25, 129, rail));
  for (const [px, pz, tex] of [[22, 140, 'praia_canvas'], [27.5, 141, 'feira_green'], [36, 140.5, 'praia_canvas']] as const) parasol(px, top, pz, tex);
  put(box(24, 28, top, top + 1.1, 131, 131.75, { all: 'praia_deck', top: 'favela_terrazzo' }));
  find('fridge', 's', 130, 26, top);
  // The yard behind, where deliveries came. Open on all sides.
  put(woodCrate(21, S, 123, 10, 1.25), woodCrate(22.4, S, 122.6, 30), crate(38.5, S, 123.5, 15), box(25.5, 27.5, S, S + 1.25, 124.7, 125.8, { all: 'favela_shutter', top: 'centro_rubble' }, { texScale: 1.25 }));
  entities.push({ ...light([30.5, S + 3.2, 125.7], 16, 14), dusk: true } as MapEntity);
}

/** A parasol on its pole. Nothing holds anybody or anything up. */
function parasol(x: number, y: number, z: number, tex: string) {
  put(
    { shape: 'cylinder', at: [x, y, z], size: [0.07, 2.2, 0.07], sides: 5, tex: 'praia_timber', collide: false },
    { shape: 'cylinder', at: [x, y + 1.9, z], yaw: x * 31, size: [2.6, 0.5, 2.6], sides: 8, taper: 0, tex, texScale: 1.5, collide: false },
  );
}

// Side streets. Those that lead to the town are open, the others shut off until the city behind them is built -----------------

/** A shipping container with its long side along x, before it is turned. */
const container = (x: number, y: number, z: number, yaw: number, tex: string) =>
  put({ shape: 'box', at: [x, y, z], yaw, size: [6, 2.5, 2.5], tex: { all: tex, top: 'praia_rust', ...(tex === 'porto_blue' && { px: 'porto_doors', nx: 'porto_doors' }) }, texScale: 2.5 });
STREETS.forEach(([a, b], i) => {
  if (a > TOWN[0]) {
    // Along the kerb, so that the town, and the airport in the east, can be seen and reached past it.
    container(a + 1.5, G, NORTH + 3, 92, i % 2 ? 'porto_red' : 'porto_gold');
    put(box(b - 2.5, b - 2, G, G + 1, 127, 130, 'concrete_stripe'));
    return;
  }
  put(box(a - 1, b + 1, G, G + 24, NORTH - 3, NORTH, { all: 'centro_office' }, { texScale: 6 }));
  const colours = ['porto_blue', 'porto_red', 'porto_gold'], mid = (a + b) / 2;
  for (let x = a + 3, n = i; x < b + 2; x += 6, n++) {
    container(Math.min(x, b - 3), G, NORTH + 1.75, 0, colours[n % 3]);
    if (n % 2 === 0) container(Math.min(x, b - 3), G + 2.5, NORTH + 1.75, 3, colours[(n + 1) % 3]);
  }
  put(box(mid - 1.5, mid + 1.5, G, G + 1.25, 129, 129.25, 'plywood'), box(a + 0.5, a + 1, G, G + 1, 133, 136, 'concrete_stripe'));
});

// Avenue ----------------------------------------------------------------------------------------------------------------

const thing = (name: string, x: number, z: number, yaw: number) => put({ shape: 'prefab', name, at: [x, G, z], yaw });
{
  for (const [x, z, yaw] of [[-88, 151, 6], [-74, 158, 170], [-66, 152.5, 40], [-40, 158.5, 185], [-27, 151, -8], [5, 158, 160], [21, 150.5, 12], [44, 158.8, 178], [63, 152, 100], [79, 157.5, 10], [-54, 138, 85], [3, 137, 95]]) thing('wreck', x, z, yaw);
  thing('bus', -12, 154, 24);
  thing('bus', 52, 155.5, 172);
  thing('kombi', 32, 157.5, 6);
  for (const [x, z, long] of [[-48, 151, 1], [-46, 157, 1], [14, 153, 1], [15, 149, 0], [72, 152, 1], [-96, 157, 1]]) put(box(x, x + (long ? 0.5 : 3), G, G + 1, z, z + (long ? 3 : 0.5), 'concrete_stripe'));
  put(crate(-34, S, 146.5, 15), crate(-33, S, 146, 40), woodCrate(68, S, 146.3, 20, 1.25), woodCrate(-61, S, 146.2, 8));
}

// Promenade -------------------------------------------------------------------------------------------------------------

/** Four-sided roof over w by d metres, its eaves at y. */
const hip = (x: number, y: number, z: number, w: number, d: number, h: number, tex: string, taper = 0.2) =>
  put({ shape: 'cylinder', at: [x, y, z], size: [w * Math.SQRT2, h, d * Math.SQRT2], sides: 4, taper, tex });
/** A kiosk: a counter on all sides but one, under a roof on posts. */
function kiosk(x: number, roof: string, paint: string, what: 'fridge' | 'till') {
  const z = 166, [w, d] = [2.5, 1.5], top = S + 2.5;
  put(box(x - 3, x + 3, S, S + 0.02, z - 2, z + 2, 'praia_deck', { texScale: 1.5, collide: false }));
  for (const px of [-w, w - 0.2]) for (const pz of [-d, d - 0.2]) put(box(x + px, x + px + 0.2, S, top, z + pz, z + pz + 0.2, 'praia_timber', { texScale: 1 }));
  const counter: TexSet = { all: paint, top: 'praia_deck' };
  put(box(x - w + 0.2, x + w - 0.2, S, S + 1.1, z + d - 0.5, z + d, counter), box(x - w, x - w + 0.5, S, S + 1.1, z - d + 0.2, z + d - 0.5, counter), box(x + 0.25, x + w - 0.2, S, S + 1.1, z - d, z - d + 0.5, counter));
  hip(x, top, z, 6.4, 4.6, 1.3, roof);
  find(what, 'w', x + w - 0.25, z, S);
  entities.push({ ...light([x, top - 0.35, z], 9, 11, '#ffcf8a', what === 'till' ? 0.25 : undefined), bare: true } as MapEntity);
  for (const [a, b] of [[-4.4, 0.6], [4.4, -0.4]]) parasol(x + a, S, z + b, roof === 'praia_thatch' ? 'praia_canvas' : 'feira_red');
}
kiosk(-80, 'praia_thatch', 'porto_blue', 'fridge');
kiosk(-46, 'praia_canvas', 'cidade_azulejo', 'till');
kiosk(-14, 'praia_thatch', 'porto_red', 'fridge');
kiosk(38, 'praia_sheet', 'porto_gold', 'till');
kiosk(76, 'praia_thatch', 'cidade_azulejo', 'fridge');

const bench = (x: number, z: number) => put(box(x - 1, x + 1, S, S + 0.45, z - 0.3, z + 0.3, { all: 'centro_render', top: 'praia_deck' }, { texScale: 1.5 }));
for (const x of [-101, -69, -30, 8, 47, 63]) bench(x, 168.6);

/** A street lamp with two arms. Dark by day, though its post stays. */
function lamppost(x: number, z: number, on: Range | null, flicker?: number) {
  put(box(x - 0.08, x + 0.08, S, S + 6, z - 0.08, z + 0.08, 'favela_tin'), box(x - 0.05, x + 0.05, S + 5.9, S + 6, z - 1.4, z + 1.4, 'favela_tin', { collide: false }));
  if (on) for (const [i, dz] of [-1.4, 1.4].entries()) if (on[i]) entities.push({ ...light([x, S + 5.7, z + dz], on[i], 18, '#ffc27a', flicker), bare: true, dusk: true } as MapEntity);
}
for (const [x, on, flicker] of [[-104, [26, 0], 0], [-72, [26, 22], 0], [-54, null, 0], [-24, [26, 22], 0.2], [0, [0, 26], 0], [18, [26, 0], 0], [50, [26, 24], 0.12], [84, [24, 22], 0]] as [number, Range | null, number][]) lamppost(x, 162.8, on, flicker || undefined);
for (const [x, z] of [[-64, 147], [-30, 147], [14, 147], [62, 147]]) entities.push({ ...light([x, S + 4.75, z], 20, 15), dusk: true } as MapEntity);

/** Palms, in beds along the kerb and a few on the sand. */
export const palms: PalmDef[] = [];
function palm(x: number, z: number, bed: boolean) {
  const i = palms.length;
  if (bed) put(box(x - 0.75, x + 0.75, S, S + 0.25, z - 0.75, z + 0.75, { all: 'centro_render', top: 'praia_sand' }));
  palms.push({ at: [x, bed ? S + 0.2 : SAND - 0.1, z], yaw: i * 77, scale: 0.82 + ((i * 5) % 7) * 0.05 });
}
for (const x of [-98, -88, -66, -58, -40, -32, -8, 6, 14, 27, 45, 58, 70, 88]) palm(x, 164.25, true);
for (const [x, z] of [[-86, 173.5], [-83.5, 175], [-18, 174], [10, 173.4], [12.5, 175.2], [43, 174], [60, 173.6]]) palm(x, z, false);

// Sand -------------------------------------------------------------------------------------------------------------------

/** A lifeguards' post: one room, with a lookout on its roof. */
function post(x: number) {
  const z0 = 173, z1 = 177, h = 3, top = SAND + h;
  put(
    wallEW(x - 2.25, x + 2.25, z0, SAND, h - 0.25, [[x - 1, x + 0.5, 0, 2.25]], 'centro_render', 'favela_cream'), wallEW(x - 2.25, x + 2.25, z1 - 0.25, SAND, h - 0.25, [[x - 1.25, x + 1.25, 1, 2.25]], 'favela_cream', 'cidade_azulejo'),
    wallNS(z0, z1, x - 2.5, SAND, h - 0.25, [], 'cidade_azulejo', 'favela_cream'), wallNS(z0, z1, x + 2.25, SAND, h - 0.25, [], 'favela_cream', 'cidade_azulejo'),
    box(x - 2.75, x + 2.75, top - 0.25, top, z0 - 0.25, z1 + 0.25, { all: 'centro_limewash', top: 'praia_deck' }, { texScale: 1.5 }),
    ...stairway('n', x + 3.5, z1 - 1.25, 1.5, h, SAND),
    box(x + 2.75, x + 4.25, top - 0.25, top, z0 - 0.25, z0 + 1.25, 'centro_render'),
    box(x - 2.75, x + 2.75, top, top + 0.9, z1, z1 + 0.25, 'centro_limewash'), box(x - 2.75, x - 2.5, top, top + 0.9, z0 - 0.25, z1, 'centro_limewash'), box(x + 2.5, x + 2.75, top, top + 0.9, z0 + 1.25, z1, 'centro_limewash'),
  );
  for (const px of [x - 2.4, x + 2.2]) for (const pz of [z0, z1 - 0.2]) put(box(px, px + 0.2, top, top + 2.25, pz, pz + 0.2, 'praia_timber', { texScale: 1 }));
  hip(x, top + 2.25, (z0 + z1) / 2, 5.6, 5, 0.9, 'praia_canvas', 0.1);
  find('locker', 'e', x - 2.25, 175.5, SAND);
  find('toolbox', 'n', z1 + 0, x + 1.2, top);
  bulb(x, SAND, 175, h, 6);
}
post(-30);
post(50);

/** A fishing boat pulled up on the sand, `long` metres, its bow towards -x before it is turned. */
function boat(x: number, z: number, yaw: number, tex: string, long = 5.5, y = settled(z)) {
  const l = long / 2, w = long * 0.17, a = (yaw * Math.PI) / 180;
  const hull = (k: number): [number, number][] => [[-l * k, 0], [-l * 0.45 * k, w * k], [l * 0.9 * k, w * 0.85 * k], [l * 0.9 * k, -w * 0.85 * k], [-l * 0.45 * k, -w * k]];
  put({ shape: 'prism', at: [x, y, z], yaw, points: hull(0.86), height: 0.45, tex: { all: 'praia_timber', top: 'praia_deck' }, texScale: 1.5 });
  // Its sides, plank by plank, and two seats.
  const rim = hull(1), part = (px: number, pz: number, turn: number, size: [number, number, number], up: number, skin: Tex) =>
    put({ shape: 'box', at: [x + px * Math.cos(a) + pz * Math.sin(a), y + up, z - px * Math.sin(a) + pz * Math.cos(a)], yaw: yaw + turn, size, tex: skin, texScale: 1.5 });
  rim.forEach(([ax, az], i) => {
    const [bx, bz] = rim[(i + 1) % rim.length];
    part((ax + bx) / 2, (az + bz) / 2, (-Math.atan2(bz - az, bx - ax) * 180) / Math.PI, [Math.hypot(bx - ax, bz - az) + 0.08, 0.6, 0.1], 0.3, { all: tex, top: 'praia_timber' });
  });
  for (const at of [-0.2, 0.4]) part(l * at, 0, 0, [0.3, 0.08, w * 1.85], 0.65, 'praia_timber');
}
for (const [x, z, yaw, tex, long] of [[-90, 185, 75, 'porto_blue', 6], [-85, 187.5, 82, 'porto_red', 5.5], [-60, 178, 15, 'porto_gold', 5.5], [-16, 184, 100, 'porto_blue', 6.5], [4, 176, -20, 'porto_red', 5.5], [22, 189, 70, 'porto_gold', 6], [27, 190.5, 84, 'porto_blue', 5.5], [62, 187, 110, 'porto_red', 6.5]] as const) boat(x, z, yaw, tex, long);

/** A trawler, its bow towards -x before it is turned. Its deck is level with a quay. `planks`: a way up from the sand. */
function trawler(x: number, z: number, yaw: number, planks = false) {
  const y = -6, deck = y + 3.25;
  const hull = (k: number): [number, number][] => [[-9 * k, 0], [-5.5, 2.6 * k], [8 * k, 2.6 * k], [8 * k, -2.6 * k], [-5.5, -2.6 * k]];
  const turned = (b: Block): Block => {
    const a = (yaw * Math.PI) / 180, [bx, by, bz] = b.at;
    return { ...b, at: [x + bx * Math.cos(a) + bz * Math.sin(a), y + by, z - bx * Math.sin(a) + bz * Math.cos(a)], yaw: (b.yaw ?? 0) + yaw };
  };
  put(...([
    { shape: 'prism', at: [0, 0, 0], points: hull(0.92), height: 1.5, tex: 'praia_algae' }, { shape: 'prism', at: [0, 1.5, 0], points: hull(1), height: 1.75, tex: { all: 'praia_rust', top: 'praia_deck' } },
    // Bulwarks, open where the planks lead up.
    box(-5.5, 1, 3.25, 4.1, 2.35, 2.6, 'praia_rust'), box(3.5, 8, 3.25, 4.1, 2.35, 2.6, 'praia_rust'), box(-5.5, 8, 3.25, 4.1, -2.6, -2.35, 'praia_rust'), box(7.75, 8, 3.25, 4.1, -2.35, 2.35, 'praia_rust'),
    // Wheelhouse and mast.
    box(4, 4.2, 3.25, 5.75, -1.6, 1.6, 'centro_limewash'), box(6.6, 6.8, 3.25, 5.75, -1.6, 1.6, 'centro_limewash'), box(4.2, 6.6, 3.25, 4.25, -1.6, -1.4, 'centro_limewash'), box(4.2, 6.6, 5.25, 5.75, -1.6, -1.4, 'centro_limewash'),
    box(3.75, 7, 5.75, 6, -1.8, 1.8, 'praia_rust'), { shape: 'cylinder', at: [-2, 3.25, 0], size: [0.3, 6, 0.3], sides: 6, tex: 'praia_timber' }, box(-3.8, -0.2, 7, 7.15, -0.08, 0.08, 'praia_timber'),
    ...(planks ? [{ shape: 'ramp', at: [2.25, 0.35, 5.2], size: [1.75, 2.9, 5.2], tex: { all: 'praia_timber', top: 'praia_deck' }, texScale: 1.5 }] : []),
  ] as Block[]).map(turned));
  put(turned({ ...woodCrate(-4, 3.25, 0.6, 20) }));
  return { deck, turned };
}
// One ran aground: something to climb, halfway into the water.
{
  const x = -58, z = 197, { deck, turned } = trawler(x, z, 62, true), chest = turned(box(-0.4, 0.4, 3.25, 4.25, -0.5, 0.5, ''));
  find('cargo', 'n', chest.at[2] + 0.5, chest.at[0], deck);
  entities.push({ ...light([x + 2.6, deck + 1.9, z - 4.8], 7, 10, '#ffcf8a', 0.35), bare: true } as MapEntity);
}

const NET: Tex = { all: 'chainlink_fence', top: '', bottom: '' }, THIN = { collide: false, texScale: 2 };
/** What the bathers left. */
function bathers(spots: number[][]) {
  const cloth = ['praia_canvas', 'feira_red', 'feira_green'];
  spots.forEach(([x, z], i) => {
    const y = sand(z), tex = cloth[(i * 2 + (i >> 2)) % 3];
    if (i % 4 !== 3) parasol(x, y - 0.1, z, tex);
    // A towel, or a lounger with its back up.
    if (i % 3 === 0) put({ shape: 'box', at: [x + 1, y, z + 0.4], yaw: i * 23, size: [0.9, 0.02, 1.8], tex: cloth[(i + 1) % 3], texScale: 1.5, collide: false });
    else {
      for (const s of [-1, 1]) put({ shape: 'box', at: [x + s, y - 0.1, z + 0.5], yaw: s * 12, size: [0.7, 0.4, 1.7], tex: { all: 'praia_timber', top: tex }, texScale: 1.5, collide: false });
    }
  });
}
bathers([[-104, 183], [-97, 187], [-71, 175], [-68, 183], [-64, 186], [-42, 176], [-40, 180], [-37, 187], [-22, 190], [-4, 181], [0, 184], [8, 188], [17, 175], [30, 179], [33, 176], [43, 182], [46, 189], [58, 182], [72, 176], [74, 184], [79, 189], [85, 176]]);
/** A net across the sand at x, from z on. */
function volleyball(x: number, z: number) {
  for (const at of [z, z + 8]) put(box(x - 0.1, x + 0.1, SAND - 0.1, SAND + 2.5, at - 0.1, at + 0.1, 'praia_timber'));
  put(box(x - 0.01, x + 0.01, SAND + 1.4, SAND + 2.4, z, z + 8, NET, THIN));
}
volleyball(39, 178);
{
  // Two goals.
  for (const x of [-26, -2]) {
    for (const z of [188, 192]) put(box(x - 0.06, x + 0.06, sand(z) - 0.2, SAND + 1.6, z - 0.06, z + 0.06, 'praia_timber'));
    put(box(x - 0.06, x + 0.06, SAND + 1.5, SAND + 1.62, 188, 192, 'praia_timber'), box(x - 0.01, x + 0.01, sand(192), SAND + 1.5, 188, 192, NET, THIN));
  }
  put(woodCrate(-72, SAND, 172, 25, 1.25), crate(31, SAND, 171.5, 10), crate(32.1, SAND, 171.7, 35), crate(31.5, SAND + 1, 171.6, 20), woodCrate(83, SAND, 173, 40));
}

// Pier ------------------------------------------------------------------------------------------------------------------

const PIER: Range = [66, 70], HEAD: Rect = [63.5, 72.5, 214, 222];
{
  const deck: Tex = { all: 'praia_timber', top: 'praia_deck', bottom: 'praia_deck' }, plank = { texScale: 1.5 };
  put(box(PIER[0], PIER[1], S - 0.25, S, STRAND, HEAD[2], deck, plank), box(HEAD[0], HEAD[1], S - 0.25, S, HEAD[2], HEAD[3], deck, plank));
  const pile = (x: number, z: number) => put({ shape: 'cylinder', at: [x, BASE, z], size: [0.4, S - 0.25 - BASE, 0.4], sides: 6, tex: 'praia_timber', texScale: 1 });
  for (let z = 174; z < HEAD[2]; z += 5) for (const x of [PIER[0] + 0.3, PIER[1] - 0.3]) pile(x, z);
  for (const x of [64, 68, 72]) for (const z of [214.5, 221.5]) pile(x, z);
  // Railings, broken in places.
  const rail = (x0: number, x1: number, z0: number, z1: number) => {
    for (const y of [0.4, 0.88]) put(box(x0, x1, S + y, S + y + 0.12, z0, z1, 'praia_timber', { texScale: 1 }));
    const long = Math.max(x1 - x0, z1 - z0), n = Math.max(1, Math.round(long / 3)), lies = x1 - x0 > z1 - z0;
    for (let i = 0; i <= n; i++) {
      const at = (i / n) * (long - 0.12);
      put(lies ? box(x0 + at, x0 + at + 0.12, S, S + 1.05, z0, z1, 'praia_timber') : box(x0, x1, S, S + 1.05, z0 + at, z0 + at + 0.12, 'praia_timber'));
    }
  };
  for (const [z0, z1] of [[180, 189], [192, 214]]) rail(PIER[0], PIER[0] + 0.12, z0, z1);
  for (const [z0, z1] of [[178, 199], [203, 214]]) rail(PIER[1] - 0.12, PIER[1], z0, z1);
  rail(HEAD[0], PIER[0], HEAD[2], HEAD[2] + 0.12);
  rail(PIER[1], HEAD[1], HEAD[2], HEAD[2] + 0.12);
  rail(HEAD[0], HEAD[0] + 0.12, HEAD[2], HEAD[3]);
  rail(HEAD[0], HEAD[1], HEAD[3] - 0.12, HEAD[3]);
  put(crate(65, S, 215.2, 12), crate(64.9, S, 216.4, -5), woodCrate(71.3, S, 220.8, 15));
  find('toolbox', 'n', HEAD[3] - 0.15, 66, S);
  // The east edge stays open so the rescue boat can pull alongside the pier.
  for (const x of [65, 70.8]) for (const z of [218, 221.4]) put(box(x, x + 0.2, S, S + 2.75, z, z + 0.2, 'praia_timber', { texScale: 1 }));
  hip(68, S + 2.75, 219.8, 7.4, 5, 1.2, 'praia_sheet');
  entities.push(
    { ...light([68, S + 2.4, 219.8], 16, 15, '#ffcf8a'), bare: true, beacon: 110 } as MapEntity, { ...light([69.8, S + 2.6, 196], 12, 12, '#ffc27a', 0.2), dusk: true } as MapEntity,
    { type: 'extraction', at: [71, S, 218.5], size: [3, 3, 6], name: 'Pier', boat: [74.25, sea.y, 218.5] },
  );
}

// The headlands ------------------------------------------------------------------------------------------------------------

/** A granite boulder. Whatever stands in the water has weed on it up to a little above the surface. */
function boulder(x: number, z: number, y: number, w: number, h: number, d: number, yaw: number, taper = 0.6) {
  const sides = 7 + (Math.round(Math.abs(x + z)) % 3), line = sea.y + 0.4 - y;
  const at = { shape: 'cylinder', yaw, sides } as const;
  if (line <= 0 || line >= h) return put({ ...at, at: [x, y, z], size: [w, h, d], taper, tex: line > 0 ? 'praia_algae' : 'praia_granite', texScale: 3 });
  const k = 1 - (1 - taper) * (line / h);
  put({ ...at, at: [x, y, z], size: [w, line, d], taper: k, tex: 'praia_algae' }, { ...at, at: [x, y + line, z], size: [w * k, h - line, d * k], taper: taper / k, tex: 'praia_granite', texScale: 3 });
}
/** Bare rock where this stretch ends. `side`: -1 in the west. `loose`: with boulders on the sand and in the water before it. The avenue goes on through a tunnel that fell in. */
function headland(x: number, side: 1 | -1, loose = true) {
  const out = (from: number, to: number): Range => (side > 0 ? [x + from, x + to] : [x - to, x - from]);
  const rock = (from: number, to: number, y0: number, y1: number, z0: number, z1: number) => put(box(...out(from, to), y0, y1, z0, z1, 'praia_granite', { texScale: 3 }));
  rock(0, 26, BASE, 15, NORTH - 6, KERB);
  rock(0, 26, G + 6, 19, KERB, PROMENADE);
  rock(0, 26, BASE, 13, PROMENADE, 172);
  rock(12, 26, BASE, G + 6, KERB, PROMENADE);
  // The mouth of the tunnel.
  const face = (z0: number, z1: number, y0: number, y1: number) => put(box(...out(-0.5, 0.25), y0, y1, z0, z1, 'centro_shuttering'));
  face(KERB - 0.75, KERB + 0.25, G, G + 7);
  face(PROMENADE - 0.25, PROMENADE + 0.75, G, G + 7);
  face(KERB + 0.25, PROMENADE - 0.25, G + 5.5, G + 7);
  put(box(...out(11.9, 12), G, G + 6, KERB, PROMENADE, 'ceiling'));
  heap(x + side * 9, G, 152, 7, 6, 3.2, 80);
  heap(x + side * 10, G, 158, 7, 5, 4, 100);
  // The sand goes on behind the boulders.
  put(box(...out(0, 26), BASE, SAND, 172, SLOPE, 'praia_sand'), box(...out(0, 26), BASE, -5.25, SLOPE, 200, 'praia_granite'));
  for (const [dx, z, y, w, h, d, yaw, taper] of [
    [12, 134, 8, 30, 18, 34, 10, 0.5], [16, 156, 12, 34, 17, 30, 40, 0.45], [13, 172, BASE, 26, 25, 26, 25, 0.5], [12, 188, BASE, 24, 17, 22, 60, 0.55], [12, 203, BASE, 24, 12, 20, 15, 0.6], [8, 217, BASE, 20, 8, 18, 45, 0.6],
    [0, 173, SAND - 0.5, 6, 3.4, 5, 20, 0.6], [-1.5, 180, SAND - 0.5, 4, 1.9, 4.5, 70, 0.6], [0, 195, -7, 8, 5, 7, 35, 0.6], [-5, 201, -7, 6, 3.4, 5, 5, 0.55], [-3, 210, -7.5, 8, 4.6, 7, 80, 0.6], [-11, 214, -7.5, 6, 3.6, 5, 30, 0.6],
  ] as const) if (loose || dx > 0) boulder(x + side * dx, z, y, w, h, d, yaw * side, taper);
}
// The fort stands before the western one, the lighthouse before the other.
headland(WEST, -1, false);
headland(EAST, 1, false);
for (const [x, z, w, h, d, yaw] of [[-38, 204, 5, 2.9, 4, 20], [-35, 208.5, 6, 3.8, 5, 60], [18, 206, 5, 2.6, 4.5, 0], [44, 212, 7, 4, 6, 40]] as const) boulder(x, z, -6.75, w, h, d, yaw);

put({ shape: 'prefab', name: 'jeep', at: [WEST + 6, G, 151.5], yaw: 172 });
entities.push({ ...light([WEST - 2, G + 5.2, 155], 14, 14, '#dfe8d0', 0.3), bare: true } as MapEntity);
// Use the height just uphill of the centre so a standing body clears the sloped sand.
entities.push({ type: 'extraction', at: [-220, sand(200.5), 201], size: [8, 2, 10], name: 'West beach', boat: [-220, sea.y, 208] });

/** What the other stretches are built with. */
export type Beach = typeof beach;
const beach = {
  ...city, G, BASE, SAND, NORTH, FRONT, STRAND, sea, sand, settled, flats, dune, kiosk, bench, lamppost, palm, post, boat, bathers, volleyball, boulder, thing, trawler, container, sleepers,
};
west(beach);
east(beach);

// Solid air: over the roofs of the front, over the rocks, and where the water gets too deep ---------------------------------------

/** Where the rescue boats lie. Solid air while there is no boat. */
const BERTHS: [string, Rect][] = [['West beach', [-221.4, -218.6, DEEP, 211.4]], ['Pier', [HEAD[1], 75.6, 215, 221.9]]];
const deep = (...at: Rect) => minus(at, BERTHS.map(([, berth]) => berth)).map(([x0, x1, z0, z1]) => box(x0, x1, BASE, 60, z0, z1, ''));
for (const b of [
  ...BERTHS.map(([gate, [x0, x1, z0, z1]]) => box(x0, x1, BASE, 60, z0, z1, '', { gate })),
  box(WEST - 26, WEST, G + 6, 60, NORTH - 6, 240, ''), box(EAST, EAST + 26, G + 6, 60, NORTH - 6, 240, ''),
  box(WEST - 26, WEST, BASE, G + 6, STRAND, 240, ''), box(EAST, EAST + 26, BASE, G + 6, STRAND, 240, ''),
  // Lower over the hotel's terrace and the top of the building site, which are open to everybody.
  box(WEST, -244, S + 12.5, 60, NORTH, FRONT, ''), box(-244, -214, S + 14, 60, NORTH, FRONT, ''), box(-214, 18, S + 12.5, 60, NORTH, FRONT, ''), box(42, EAST, S + 12.5, 60, NORTH, FRONT, ''),
  ...deep(WEST, PIER[0] - 0.25, DEEP, HEAD[2]), box(PIER[1] + 0.25, SANDS, BASE, 60, DEEP, HEAD[2], ''),
  box(WEST, HEAD[0], BASE, 60, HEAD[2], 226, ''), ...deep(HEAD[1], SANDS, HEAD[2], 226), box(HEAD[0], HEAD[1], BASE, 60, HEAD[3], 226, ''),
  box(SANDS, HARBOUR.x[1], BASE, 60, HARBOUR.end, 226, ''), box(HARBOUR.x[1], EAST, BASE, 60, HARBOUR.rock, 226, ''),
]) put({ ...b, blocksShots: false, surface: 'concrete', note: 'edge of the beach' });

// Who is here ------------------------------------------------------------------------------------------------------------

// The building site, bar and warehouse each lead out to a circuit of the avenue and promenade.
entities.push(
  { type: 'nest', at: [-229.5, S, 139], emergeAt: [-225, G, 149], routes: [[-207, G, 149], [-181, G, 155], [-194, S, 166], [-224, S, 168], [-245, G, 154]] },
  { type: 'nest', at: [134, S, 141], emergeAt: [130, G, 149], routes: [[110, G, 151], [121, S, 168], [154, S, 171], [174, G, 157], [145, G, 152]] },
  { type: 'nest', at: [-20.5, S, 135.5], emergeAt: [-13, G, 149], routes: [[-25, G, 154], [-56, G, 156], [-74, S, 168], [-46, S, 169], [-13, S, 169]] },
);

// Sleepers shelter among the market shelves and behind the bar. The hotel is empty at the start.
sleepers([-78, S, 145], [[-81.5, S, 134.75], 90], [[-81.5, S, 138.5], 90]);
sleepers([-76, S, 146.5], [[-73.5, S, 139], 180], [[-77, S, 131], 180], [[-73.5, S, 134.5], 270]);
sleepers([-18, G, 149], [[-20.5, S, 133.5], 90], [[-19.5, S, 139], 180]);
sleepers([-10, G, 149], [[-10.5, S, 136], 0], [[-15.5, S, 141], 90]);
foe('scavenger', -76, S, 134, 180);

supply('rifle_ammo', 50, S - 1 + 3, 174.5);
supply('medkit', -31, SAND, 174.5);
supply('pistol_ammo', -74, S, 142);
supply('plate', 24, S + 7.5, 132);
supply('pistol_ammo', -11, S, 133.5);
supply('rifle_ammo', 30, S + 11.25, 138);

entities.push(
  // Out of the middle street, with the sea at its end.
  { type: 'player_start', at: [1, G, 126], yaw: 180 },
  { type: 'player_start', at: [-54, G, 126], yaw: 180 },
  { type: 'player_start', at: [84, S, 146.5], yaw: 90 },
);

/** By the sea the air is clear. The mist takes the colour of the painted water, so that the horizon has no seam. */
export const praiaFog: MapDef['fog'] = { color: '#14141b', near: 25, far: 190 };
export const praiaDayFog: MapDef['fog'] = { color: '#6b969c', near: 45, far: 285 };

export { blocks as praiaBlocks, entities as praiaEntities };
