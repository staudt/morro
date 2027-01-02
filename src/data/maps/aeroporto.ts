import { Rng } from '../../core/rng';
import type { Block, MapDef, MapEntity, PalmDef, TexSet, V3 } from '../../world/mapFormat';
import { cargoTerminal, hangars, terminal, tower } from './aeroportoHalls';
import { HOLD } from './aircraft';
import { addSleepers, TOWN } from './bairro';
import { cityKit, minus, type Range, type Rect } from './city';
import { box, crate, facades, light, woodCrate, type House, type Tex } from './kit';

/**
 * Aeroporto: the airport in the east, the Militia's main base. x 89 to 221, z -232 to 120. x east, y up, z south.
 *
 *            x 92    106  110        136          166  176      202    ~214
 *   z -232                                         | north end: the freighter, the way out
 *   z -130                    (container yard,     | an airliner that came down short
 *                              not built yet)      |
 *   z -100   ---- wall of containers, sealed gate --
 *   z  -89   road |     | terminal   | two         | grass | runway | grass, fence, bank with trees
 *            that |     |            | airliners   |       |        |
 *   z  -21   ends |     | gate, tower| apron       |       |        |
 *   z   19   at a |     | hangar     |             |       |        |
 *   z   49   slide|     | barracks   |             |       |        |
 *   z   92        |     | air cargo          | gate|       | south end
 *   z  112   service lane, behind it the backs of the beach front with two streets
 *
 * West of the road rises the hill that the favela will stand on. The ring road and the main street of the town lead here as well. The halls are in aeroportoHalls.ts, the aircraft in aircraft.ts.
 */
const G = -3, EAST = 222;
const [TOWN_EAST, MAIN, SHORE] = [TOWN.x[1], ...TOWN.main];
/** The road in front, the lane behind the beach, the apron, the runway. */
const ROAD: Range = [92, 106], LANE: Range = [112, 120], APRON: Range = [136, 166], RUNWAY: Rect = [176, 202, -224, 104];
/** Where the road and the apron end in the north. */
const NORTH = -100;
/** Taxiways between apron and runway, by their northern edge. */
const LINKS = [-88, 18, 70], LINK = 10;

const city = cityKit(G);
const { S, blocks, entities, put, foe, supply, find, fire, heap } = city;
const prefab = (name: string, x: number, z: number, yaw = 0, y = G) => put({ shape: 'prefab', name, at: [x, y, z], yaw });
const WIRE: Tex = { all: 'chainlink_fence', top: '', bottom: '' }, STEEL = 'cidade_steel';
const glow = (x: number, y: number, z: number, power: number, radius: number, color = '#ffcf8a', flicker?: number) =>
  entities.push({ ...light([x, y, z], power, radius, color, flicker), bare: true } as MapEntity);

// Ground -------------------------------------------------------------------------------------------------------------

const laid: Rect[] = [];
/** Covers whatever part of a rectangle has no ground yet, so the most special comes first. */
function lay(rect: Rect, top: string, { y = G, texScale = 2, texTurn = false } = {}) {
  for (const [x0, x1, z0, z1] of minus(rect, laid)) put({ ...box(x0, x1, G - 1, y, z0, z1, { all: 'favela_concrete', top }, { ground: true, texScale }), texTurn });
  laid.push(rect);
}
// Markings are strips 2 m wide. What lies between them is the same asphalt.
{
  const [x0, x1, z0, z1] = RUNWAY, mid = (x0 + x1) / 2;
  for (const [a, b] of [[z0 + 2, z0 + 14], [z1 - 14, z1 - 2]]) lay([x0 + 2, x1 - 2, a, b], 'aero_threshold');
  lay([mid - 1, mid + 1, z0, z1], 'aero_center');
  for (const x of [x0, x1 - 2]) lay([x, x + 2, z0, z1], 'road_edge');
  // Where the wheels touch down, from both ends.
  for (const [a, b] of [[z0 + 30, z0 + 80], [z1 - 84, z1 - 26]]) for (const x of [mid - 5, mid + 3]) lay([x, x + 2, a, b], 'aero_rubber');
  lay(RUNWAY, 'aero_runway');
}
for (const z of LINKS) {
  lay([170, 172, z, z + LINK], 'aero_hold', { texTurn: true });
  lay([162, RUNWAY[0], z + 4, z + 6], 'aero_taxi', { texTurn: true });
  lay([APRON[1], RUNWAY[0], z, z + LINK], 'aero_runway');
}
// The service lane and the road, with two ways in for vehicles.
lay([TOWN_EAST + 3, 158, ...LANE], 'aero_runway');
lay([158, 166, 104, LANE[1]], 'aero_runway');
for (const [z0, z1] of [[MAIN, SHORE], [TOWN.north, 60]]) lay([TOWN_EAST, ROAD[0], z0, z1], 'aero_runway');
for (const [x, tex] of [[ROAD[0], 'road_edge'], [ROAD[0] + 6, 'road_double'], [ROAD[1] - 2, 'road_edge']] as const) lay([x, x + 2, NORTH, LANE[0]], tex);
lay([...ROAD, NORTH, LANE[0]], 'aero_runway');
for (const [z0, z1] of [[-19, -9], [40, 48]]) lay([ROAD[1], APRON[0], z0, z1], 'aero_runway');
// Pavements and the floors that buildings stand on are a kerb higher.
for (const r of [[110, 137, -89, -21], [112, 125, -7, 9], [108, 137, 19, 39], [108, 137, 49, 69], [112, 153, 91, 112]] as Rect[]) lay(r, 'cidade_pavers', { y: S });
for (const r of [[ROAD[1], 110, NORTH, 91], [ROAD[1], 112, 91, LANE[0]], [TOWN_EAST + 3, ROAD[0], 60, MAIN], [TOWN_EAST + 3, ROAD[0], SHORE, LANE[0]], [TOWN_EAST, TOWN_EAST + 3, SHORE, SHORE + 1]] as Rect[]) lay(r, 'cidade_hex', { y: S, texScale: 1.6 });
// The apron: the red line keeps aircraft off the buildings, the yellow one leads past them.
lay([160, 162, NORTH, 104], 'aero_taxi');
lay([156, APRON[1], NORTH, 104], 'aero_runway');
lay([136, 140, NORTH, 91], 'aero_limit', { texScale: 4 });
lay([APRON[0], 156, NORTH, 104], 'aero_apron', { texScale: 4 });
lay([110, APRON[0], -21, 19], 'aero_apron', { texScale: 4 });
lay([106, APRON[0], 69, 91], 'centro_gravel');
lay([ROAD[1], APRON[0], NORTH - 8, -89], 'centro_gravel');
lay([86, EAST, NORTH - 8, LANE[1]], 'aero_infield');
lay([158, EAST, -236, NORTH - 8], 'aero_infield');

/** Worn paint. */
const paint = (x0: number, x1: number, z0: number, z1: number, tex = 'favela_ceiling') => put(box(x0, x1, G, G + 0.015, z0, z1, tex, { collide: false }));
/** Runway numbers, 9 m tall, each made of strokes: across and along, in quarters of its size. Read on the way in from `from`. */
const DIGITS: Record<string, Rect[]> = {
  0: [[0, 1, 0, 6], [3, 4, 0, 6], [1, 3, 0, 1], [1, 3, 5, 6]], 1: [[1.5, 2.5, 0, 6]], 2: [[0, 4, 0, 1], [3, 4, 1, 3], [0, 4, 2.5, 3.5], [0, 1, 3.5, 5], [0, 4, 5, 6]], 9: [[0, 1, 0, 3.5], [3, 4, 0, 6], [1, 3, 0, 1], [1, 3, 2.5, 3.5]],
};
function number(text: string, z: number, from: 1 | -1) {
  [...text].forEach((c, i) => {
    for (const [a, b, p, q] of DIGITS[c]) {
      const x = (v: number) => 189 + from * (-5.5 + i * 7 + v), at = (v: number) => z + from * v * 1.5;
      paint(Math.min(x(a), x(b)), Math.max(x(a), x(b)), Math.min(at(p), at(q)), Math.max(at(p), at(q)));
    }
  });
}
number('01', 77, 1);
number('19', -197, -1);

// The edges ------------------------------------------------------------------------------------------------------------

/** Plants beyond the fence. The sim's own chance is for the raid, this one is the same every time. */
export const hedges: PalmDef[] = [];
const rng = new Rng(1972);
const plant = (kind: PalmDef['kind'], x: number, y: number, z: number, scale: number) => hedges.push({ kind, at: [x, y, z], yaw: rng.range(0, 360), scale });

/**
 * Along a line from one point to the next, whatever is outside on the left-hand side of somebody walking it: the airport's edge, clockwise.
 * 'fence': wire, behind it a bank overgrown with bushes and trees. 'wall': the same with a concrete wall. 'port': the yard full of containers that comes later.
 */
type Edge = 'fence' | 'wall' | 'port';
const BANK = { from: 0.9, run: 6, high: 2.75, top: 6 }, COLOURS = ['porto_blue', 'porto_red', 'porto_gold', 'porto_red', 'porto_blue'];
let stack = 0;
function edge(points: [x: number, z: number, kind?: Edge][]) {
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az, kind = 'fence'] = points[i], [bx, bz] = points[i + 1];
    const long = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / long, uz = (bz - az) / long, yaw = (-Math.atan2(uz, ux) * 180) / Math.PI;
    /** `along` the line and `out` of it. */
    const at = (along: number, out: number): [number, number] => [ax + ux * along + uz * out, az + uz * along - ux * out];
    const part = (along: number, out: number, y: number, size: [number, number, number], tex: Tex, extra: Partial<Block> = {}) => {
      const [x, z] = at(along, out);
      put({ shape: 'box', at: [x, y, z], yaw, size, tex, ...extra } as Block);
    };
    const mid = long / 2;
    if (kind === 'fence') {
      part(mid, 0, G, [long, 4, 0.06], WIRE, { blocksShots: false });
      const n = Math.ceil(long / 4);
      for (let k = 0; k < n; k++) part((long * k) / n, 0, G, [0.12, 4.5, 0.12], STEEL, { texScale: 1 });
    } else part(mid, 0, G, [long + 0.3, kind === 'port' ? 4.5 : 3, 0.35], { all: 'cidade_precast', top: 'centro_render' }, { texScale: 3 });
    // Barbed wire on top.
    const top = G + (kind === 'port' ? 4.5 : kind === 'wall' ? 3 : 4);
    part(mid, 0, top, [long, 0.5, 0.04], WIRE, { blocksShots: false, collide: false, texScale: 0.5 });
    if (kind === 'port') {
      for (let along = 3.2; along < long + 1; along += 6.5, stack++) {
        for (let level = 0; level < 2 + ((stack * 5) % 3); level++) part(along + (level % 2) * 0.25, 2.2, G + level * 2.5, [6, 2.5, 2.5], { all: COLOURS[(stack + level * 2) % 5], top: 'praia_rust' }, { texScale: 2.5 });
      }
    } else {
      const soil: TexSet = { all: 'mata_earth', top: 'mata_moss' }, { from, run, high, top: flat } = BANK;
      part(mid, from + run / 2, G, [long + 2.5, high, run], soil, { shape: 'ramp' } as Partial<Block>);
      part(mid, from + run + flat / 2, G - 1, [long + 5, high + 1, flat], soil);
      const ground = (out: number) => G + high * Math.min(1, (out - from) / run) - 0.15;
      // Three rows of bushes, higher towards the back, and trees over them.
      for (const [out, gap, low, tall] of [[1.9, 1.9, 1, 1.5], [4.3, 2.3, 1.5, 2.1], [7.4, 2.9, 1.9, 2.7]]) {
        for (let along = rng.range(0, gap); along < long; along += gap * rng.range(0.8, 1.2)) {
          const [x, z] = at(along, out + rng.range(-0.6, 0.6));
          plant(out > 7 && rng.chance(0.2) ? 'bamboo' : 'thicket', x, ground(out), z, out > 7 ? rng.range(low, tall) * 0.9 : rng.range(low, tall));
        }
      }
      for (let along = rng.range(1, 6); along < long; along += rng.range(5, 9)) {
        const out = rng.range(6.5, 11), [x, z] = at(along, out);
        plant(rng.chance(0.4) ? 'mossy' : rng.chance(0.5) ? 'bent' : rng.chance(0.6) ? 'embauba' : 'palm', x, ground(out), z, rng.range(0.75, 1.15));
      }
    }
    part(mid, 0.5, G, [long + 1, 63, 0.5], '', { blocksShots: false, surface: 'concrete', note: 'edge of the airport' });
  }
}
edge([
  [88.5, -99, 'port'], [107, -101, 'port'], [113, -105, 'port'], [121, -105, 'port'], [132, -105, 'port'], [139, -101.5, 'port'], [151, -106, 'port'], [162, -103, 'port'], [169, -109, 'port'],
  [165.5, -126, 'port'], [171, -144, 'port'], [167, -163, 'wall'], [171, -181], [166, -199], [168, -215], [177, -229], [190, -225], [202, -231.5], [211, -222], [215, -203], [209, -186], [213, -163], [209, -144, 'wall'], [217, -121],
  [219, -94], [212, -70], [214, -44], [209, -31], [209, -17], [213, 0], [208, 22], [215, 44], [211, 66], [217, 86], [218, 106], [219, 121],
]);
// The gate to the container yard, welded shut, and the crane that shows over it.
{
  const z = -104.75;
  for (const [a, b] of [[122, 126.4], [126.6, 131]]) put(box(a, b, G, G + 4.25, z, z + 0.15, { all: 'aero_hangar' }), box(a, b, G + 1, G + 1.5, z + 0.15, z + 0.18, 'hazard_stripe', { texScale: 0.5, collide: false }));
  put(box(125.5, 127.5, G + 2, G + 2.2, z + 0.15, z + 0.3, 'praia_rust'), box(123, 130, G, G + 1, z + 1.6, z + 2.1, 'concrete_stripe'));
  for (const x of [112, 142]) for (const at of [-121, -114]) put(box(x - 0.4, x + 0.4, G, G + 14, at - 0.4, at + 0.4, 'porto_gold'));
  put(box(104, 150, G + 14, G + 15.2, -121.5, -120.5, 'porto_gold'), box(104, 150, G + 14, G + 15.2, -114.5, -113.5, 'porto_gold'), box(119, 123, G + 15.2, G + 17.4, -121.6, -113.4, 'praia_rust'), box(120.95, 121.05, G + 9, G + 15, -117.55, -117.45, STEEL));
  put({ shape: 'box', at: [121, G + 6.5, -117.5], yaw: 14, size: [6, 2.5, 2.5], tex: { all: 'porto_blue', px: 'porto_doors', nx: 'porto_doors', top: 'praia_rust' }, texScale: 2.5 });
  entities.push({ ...light([121, G + 17.9, -117.5], 6, 8, '#ff3a2a'), bare: true, beacon: 110 } as MapEntity);
  // Sheds behind the stacks, so that nobody in the tower looks over the edge of the world.
  for (const [x0, x1, z0, z1, h, tex] of [[88, 111, -128, -110, 9, 'aero_hangar'], [113, 141, -142, -126, 10, 'aero_panel'], [143, 164, -138, -117, 8, 'aero_hangar']] as const) put(box(x0, x1, G, G + h, z0, z1, { all: tex, top: 'favela_tin' }));
}

// The hill the favela will stand on: a stone wall in steps, houses above it.
{
  const stone: TexSet = { all: 'favela_stone', top: 'favela_cement' };
  const line: [z0: number, z1: number, face: number, high: number][] = [[-100, -84, 90.5, 3], [-84, -71, 89, 4], [-71, -52, 90.75, 3], [-52, -40, 88.5, 5], [-40, -21, 90.5, 3], [-21, -6, 89, 4], [-6, 12, 91, 3], [12, 26, 89.25, 4], [26, TOWN.north, 91, 3]];
  const coats = ['favela_brick', 'favela_block', 'favela_cream', 'favela_brick', 'favela_turquoise', 'favela_ochre', 'favela_brick', 'favela_coral', 'favela_plaster', 'favela_blue'], fronts = ['favela_window', 'favela_window_lit', 'favela_laundry', 'favela_ac', 'favela_window', 'favela_curtains'];
  let n = 3;
  const row = (face: number, from: number, to: number, y: number, h: number, depth: number, up: number) => {
    const list: House[] = [];
    for (let z = from; z < to - 0.01;) {
      const left = to - z, w = left < 8 ? left : [5, 6, 4.5, 5.5, 6.5][n % 5];
      list.push({ w, h: h + ((n * 5) % 4) * 0.75, tex: coats[(n * 7) % coats.length], deco: [[((n % 3) - 1) * 0.8, up, 2, fronts[(n * 5) % fronts.length]]] });
      z += w;
      n++;
    }
    put(...facades('e', face, from, list, depth, y));
  };
  for (const [z0, z1, face, high] of line) {
    put(box(82, face, G - 1, G + high, z0, z1, stone, { texScale: 3 }));
    // Buttresses, and what the rain washed down.
    put(box(face, face + 0.6, G, G + high - 1, z0 + 0.5, z0 + 1.5, stone, { texScale: 3 }));
    row(face - 0.75, z0, z1, G + high, 5.5, 3, 1.5);
  }
  for (const [x, z, w] of [[90.5, -60, 5], [91, -14, 4], [91, 33, 6]]) heap(x, G, z, w, 3, 1.1, 90);
  row(82, NORTH, 20, 0, 9.5, 4, 7);
  row(75, NORTH, 14, 0, 14, 4, 11.5);
  put(...[box(84, 88.5, G, 60, NORTH - 4, TOWN.north, '')].map((b): Block => ({ ...b, blocksShots: false, surface: 'concrete', note: 'edge of the airport' })));
}
// The ring road ends at a slide until it goes on around the hill.
heap(96, G, -94, 9, 8, 3, 15);
heap(103, G, -95.5, 7, 6, 2, -20);
prefab('bus', 98, -87, 12);
put(box(94, 97, G, G + 1, -80, -79.5, 'concrete_stripe'), box(99, 102, G, G + 1, -80.6, -80.1, 'concrete_stripe'));
// Where the lane meets the last of the beach front.
put(box(88.75, 89, G, G + 3, LANE[0], LANE[1], 'cidade_precast', { texScale: 3 }));

// Between the road and the apron ---------------------------------------------------------------------------------------------

/** Wire from z0 to z1 at x, or from x0 to x1 at z. */
function wire(x0: number, x1: number, z0: number, z1: number, h = 3) {
  const alongX = x1 - x0 > z1 - z0, [a, b] = alongX ? [x0, x1] : [z0, z1], n = Math.max(1, Math.round((b - a) / 3));
  put(box(x0, x1 + (alongX ? 0 : 0.06), G, G + h, z0, z1 + (alongX ? 0.06 : 0), WIRE, { blocksShots: false }));
  for (let i = 0; i <= n; i++) {
    const p = a + ((b - a) * i) / n;
    put(alongX ? box(p - 0.05, p + 0.05, G, G + h + 0.1, z0 - 0.02, z0 + 0.08, STEEL) : box(x0 - 0.02, x0 + 0.08, G, G + h + 0.1, p - 0.05, p + 0.05, STEEL));
  }
}
// The guarded gate next to the terminal, a hole somebody cut by the tower, the gate between the hangars, the one to the beach.
wire(110, 110, -21, -18); wire(110, 110, -10, 10.5); wire(110, 110, 12.5, 19);
wire(108, 108, 39, 41); wire(108, 108, 47, 49); wire(108, 108, 69, 91);
wire(153, 158, 104, 104); wire(166, 176, 104, 104); wire(176, 218, 110, 110);
put(...[[110.3, -6.6], [110.5, 12.2]].map(([x, z]): Block => ({ shape: 'box', at: [x, G, z], yaw: 70, size: [1.4, 0.05, 1.8], tex: 'chainlink_fence', collide: false })));
{
  // The gatehouse, its barrier up for good, and the squad's position behind it.
  const [x0, x1, z0, z1] = [110.5, 113.5, -20.75, -18.25] as Rect;
  put(box(x0, x1, G, S + 1, z0, z1, 'cidade_precast'), box(x0, x1, S + 2, S + 2.75, z0, z1, 'aero_panel'), ...[[x0, z0], [x1 - 0.2, z0], [x0, z1 - 0.2], [x1 - 0.2, z1 - 0.2]].map(([x, z]) => box(x, x + 0.2, S + 1, S + 2, z, z + 0.2, STEEL)), box(x0 - 0.5, x1 + 0.5, S + 2.75, S + 2.95, z0 - 0.25, z1 + 0.5, 'aero_check', { texScale: 4 }));
  put(box(109.8, 110.1, G, G + 1.1, -17.6, -17.3, 'hazard_stripe', { texScale: 1 }), box(109.9, 110, G + 1, G + 4.5, -17.5, -17.4, 'hazard_stripe', { texScale: 1, collide: false }));
  prefab('sandbags', 117, -16.5, 90); prefab('sandbags', 117.3, -11.5, 84); prefab('sandbags', 106.9, -20.4, 0, S);
  prefab('caveirao', 124, -17, 8);
  put(box(100, 100.5, G, G + 1, -19, -16, 'concrete_stripe'), box(103, 103.5, G, G + 1, -14, -11, 'concrete_stripe'), box(96, 96.5, G, G + 1, -12.5, -9.5, 'concrete_stripe'));
  put(woodCrate(119, G, -19.6, 12, 1.25), woodCrate(120.4, G, -19.5, 30), crate(119.1, G + 1.25, -19.6, 40, 0.75));
  glow(112, S + 2.5, -17.6, 12, 12);
}

/** Asleep indoors by day, with a walkable point outside that they make for at dusk. */
const sleepers = (emergeAt: V3, spots: [x: number, y: number, z: number, yaw: number][]) => addSleepers(entities, emergeAt, spots);
const kit = { ...city, G, prefab, glow, sleepers };
export type Field = typeof kit;
terminal(kit);
tower(kit);
hangars(kit);
cargoTerminal(kit);

// Fuel, behind a low wall that would hold it, and the yard where carts and steps are left ------------------------------------------------

{
  for (const [x, z] of [[115, -94.8], [125, -94.8]]) put({ shape: 'cylinder', at: [x, G, z], size: [8, 7, 8], sides: 16, tex: { all: 'aero_fuel', top: 'praia_rust' } }, box(x + 3.2, x + 3.5, G, G + 7.2, z + 2.6, z + 2.9, STEEL, { collide: false }));
  put(box(109, 131, G, G + 0.9, -99.6, -99.3, 'centro_shuttering'), box(130.7, 131, G, G + 0.9, -99.3, -93, 'centro_shuttering'), box(119.7, 120.3, G + 0.5, G + 0.75, -95, -94.75, 'praia_rust'));
  find('toolbox', 's', -99.3, 120, G);
  prefab('fuelTruck', 134, -93.5, 82);
  // Parked behind the barracks: a lorry, steps, carts and drums.
  prefab('fuelTruck', 114, 73.5, 4);
  prefab('steps', 125, 73.5, 184);
  prefab('tug', 131, 79, 30); prefab('cart', 128, 80.4, 24); prefab('cart', 124.8, 81.6, 16);
  prefab('kombi', 113, 84.5, 92); prefab('wreck', 118, 85, 80); prefab('wreck', 122.6, 86, 265);
  for (let i = 0; i < 7; i++) put({ shape: 'cylinder', at: [132 + (i % 3) * 0.75, G + (i > 5 ? 0.95 : 0), 86 + Math.floor((i % 6) / 3) * 0.75], size: [0.65, 0.95, 0.65], sides: 9, tex: i % 2 ? 'centro_rust' : 'aero_fuel' });
  find('cargo', 'e', 108.3, 78, G);
  find('toolbox', 's', 69.2, 120, G);
}

// Apron and runway -------------------------------------------------------------------------------------------------------------------------

prefab('airliner', 154, -65);
prefab('airliner_red', 154, -30);
// Steps at the back door of one, carts below the other, chocks and cones.
prefab('steps', 154 + 6.62, -30 + 1.75 + 3.25, 90);
prefab('tug', 146, -71.5, 15); prefab('cart', 149.2, -72.3, 12); prefab('cart', 152.3, -72.9, 8);
prefab('tug', 142, -38, 95); prefab('fuelTruck', 158.5, -50, 6);
prefab('teco', 150, 37, -40); prefab('tug', 143.6, 33.6, 130);
prefab('jeep', 143, 55, 70); prefab('caveirao', 142, 64, 176);
for (const [x, z] of [[140.2, -65], [140.2, -30], [152, -52.4], [153.6, -52.2], [147, 31], [146.5, 41]]) put({ shape: 'cylinder', at: [x, G, z], size: [0.4, 0.7, 0.4], sides: 7, taper: 0.15, tex: 'favela_coral', collide: false });
put(box(139, 142, G, G + 1, -6, -5.5, 'concrete_stripe'), box(145, 148, G, G + 1, -4, -3.5, 'concrete_stripe'), box(150, 150.5, G, G + 1, 8, 11, 'concrete_stripe'), woodCrate(140, G, 12, 15, 1.25), woodCrate(141.4, G, 12.4, 40, 1.25), woodCrate(140.6, G + 1.25, 12.2, 5, 1.25), crate(143, G, 14, 20));
/** Cargo nets and pallets, chest high. */
const pallet = (x: number, z: number, yaw: number, h = 1.3) => put({ shape: 'box', at: [x, G, z], yaw, size: [2.4, 0.15, 2.4], tex: 'favela_boards' }, { shape: 'box', at: [x, G + 0.15, z], yaw: yaw + 3, size: [2.1, h, 2.1], tex: h > 1.5 ? 'plywood' : 'praia_canvas', texScale: 2 });
for (const [x, z, yaw, h] of [[146, 78, 10, 1.3], [149, 79, 25, 2], [145, 83, 4, 1], [152.5, 86, 50, 1.3], [155, 96, 8, 2], [156, 92.5, 30, 1]]) pallet(x, z, yaw, h);

const container = (x: number, z: number, yaw: number, tex: string, y = 0) =>
  put({ shape: 'box', at: [x, G + y, z], yaw, size: [6, 2.5, 2.5], tex: { all: tex, top: 'praia_rust', ...(tex === 'porto_blue' && { px: 'porto_doors', nx: 'porto_doors' }) }, texScale: 2.5 });
{
  // The Militia let nothing land: vehicles and steel across the runway, which are also the only cover on it.
  container(181, 50, 12, 'porto_red'); container(194, 46, 80, 'porto_blue'); prefab('wreck', 187.5, 53, 40);
  prefab('bus', 185, 3, 74); container(196.5, -4, 20, 'porto_gold'); prefab('sandbags', 191, 8, 8);
  prefab('kombi', 181.5, -38, 120); container(192, -43, 100, 'porto_red'); container(192.3, -43, 98, 'porto_blue', 2.5); prefab('wreck', 198, -52, 15);
  prefab('bus', 192, -82, 20); prefab('wreck', 180, -88, 75);
  for (const [x, z, long] of [[183, 82, 0], [193, 80, 0], [179, 30, 1], [198, 24, 0], [188, -20, 0], [184, -64, 1], [197, -70, 0]]) put(box(x, x + (long ? 0.5 : 3), G, G + 1, z, z + (long ? 3 : 0.5), 'concrete_stripe'));

  // An airliner that tried all the same. Its cabin can be walked through.
  prefab('wreckage', 187, -131, 58); prefab('wreckedTail', 194.5, -147.5, 110);
  put({ shape: 'prism', at: [194, G, -128], yaw: -25, points: [[-3, -1], [3, -1], [4.5, 9], [3, 9]], height: 0.45, tex: 'centro_rust' }, { shape: 'cylinder', at: [180, G - 0.2, -121], yaw: 30, size: [3, 1.7, 1.7], sides: 12, lying: true, taper: 0.8, tex: 'centro_rust' });
  for (const [x, z, size] of [[182, -138, 0.9], [190, -120, 0.7], [198, -137, 1.1], [184.5, -116, 0.6], [179.5, -129, 0.8], [200, -122, 0.7]]) put({ shape: 'box', at: [x, G, z], yaw: x * 17, size: [size * 1.6, size * 0.5, size], tex: 'centro_rust', texScale: 1 });
  heap(190.5, G, -137.5, 5, 4, 0.9, 58);
  fire(180.2, G + 1.45, -121, 0.7);
  fire(196.5, G + 0.5, -124, 1);
  // Its steps are the earth it ploughed up.
  put({ shape: 'ramp', at: [182.6, G, -123.9], yaw: 238, size: [3, 1.05, 3], tex: 'mata_earth' }, { shape: 'ramp', at: [191.2, G, -137.7], yaw: 58, size: [3, 1.05, 3], tex: 'mata_earth' });
}

// The freighter at the north end: the way out.
export const FREIGHTER = { x: 189, z: -206 };
{
  const { x, z } = FREIGHTER, floor = G + HOLD.y;
  prefab('freighter', x, z, -90);
  put(crate(x - 0.9, floor, z - 3, 8, 0.9), woodCrate(x + 0.9, floor, z - 3.2, -6, 0.9), crate(x - 0.85, floor + 0.9, z - 3.1, 20, 0.7));
  find('cargo', 's', z - 2.2, x + 0.9, floor);
  glow(x, floor + 2.5, z + 1, 10, 10, '#ff8a5a');
  glow(x, floor + 2.5, z + 6, 12, 12, '#dfe8d0');
  // What was still to be loaded, and the squad that waits for it.
  for (const [px, pz, yaw, h] of [[181, -183, 12, 1.3], [197, -185, 30, 2], [178.5, -189, 50, 1], [199.5, -190, 5, 1.3]]) pallet(px, pz, yaw, h);
  prefab('sandbags', 184, -178, 10); prefab('sandbags', 194.5, -177, -14); prefab('fuelTruck', 200, -199, 82); prefab('jeep', 177.5, -196, 70);
  find('cargo', 'n', -186.4, 197, G);
  find('locker', 's', -215, 181, G);
  put(box(180, 183, G, G + 1.1, -216, -215.1, 'centro_gravel', { texScale: 1.5 }));
  entities.push({ type: 'extraction', at: [x, G, -192.5], size: [6, 4.5, 19], name: 'Cargo plane' });
  // Two open containers in the grass, their closed ends towards the plane. What answers a call at the plane comes out of these: the other nests are too far.
  for (const [cx, near, tex, out] of [[172.8, -166, 'porto_blue', -1], [206, -158, 'porto_red', 1]] as const) {
    const far = near + 6, sides = { all: tex, top: 'praia_rust' };
    put(
      box(cx - 1.25, cx + 1.25, G, G + 0.1, near, far, 'plywood'), box(cx - 1.25, cx + 1.25, G + 2.5, G + 2.6, near, far, sides, { texScale: 2.5 }), box(cx - 1.25, cx + 1.25, G + 0.1, G + 2.5, near, near + 0.1, sides, { texScale: 2.5 }),
      box(cx - 1.25, cx - 1.15, G + 0.1, G + 2.5, near + 0.1, far, sides, { texScale: 2.5 }), box(cx + 1.15, cx + 1.25, G + 0.1, G + 2.5, near + 0.1, far, sides, { texScale: 2.5 }),
    );
    // One leaf of its door hangs open.
    put({ shape: 'box', at: [cx + out * 1.35, G + 0.1, far + 0.6], yaw: out * 12, size: [0.08, 2.35, 1.2], tex: 'porto_doors', texScale: 2.5 });
    entities.push({ type: 'nest', at: [cx, G + 0.1, near + 1.2], emergeAt: [cx, G, far + 3], routes: [[189, G, -150], [189, G, -184], [178, G, -115], [199, G, -100], [189, G, -60]] });
  }
}

// Lights: masts over the apron, lamps on the road, and along the runway what still burns.
for (const [x, z, flicker] of [[138.5, -45, 0], [138.5, 15, 0], [138.5, 44, 0.15], [156, 90, 0]]) {
  put(box(x - 0.15, x + 0.15, G, G + 11, z - 0.15, z + 0.15, 'porto_gold'), box(x - 0.15, x + 0.15, G + 10.4, G + 11, z - 1.4, z + 1.4, { all: 'favela_tin', px: 'ceiling_light_panel' }));
  entities.push({ ...light([x + 0.8, G + 10.4, z], 60, 34, '#e6ecd8', flicker || undefined), bare: true, dusk: true, beacon: 120 } as MapEntity);
}
for (const [z, flicker] of [[-70, 0], [-44, 0.2], [-4, 0], [28, 0], [66, 0.12], [88, 0], [108, 0]]) {
  const x = ROAD[1] + 0.6;
  put(box(x - 0.08, x + 0.08, S, S + 6, z - 0.08, z + 0.08, 'favela_tin'), box(x - 2, x, S + 5.9, S + 6, z - 0.05, z + 0.05, 'favela_tin', { collide: false }));
  entities.push({ ...light([x - 1.9, S + 5.7, z], 26, 18, '#ffc27a', flicker || undefined), bare: true, dusk: true } as MapEntity);
}
for (let z = -216, i = 0; z <= 100; z += 24, i++) for (const x of [RUNWAY[0] - 1, RUNWAY[1] + 1]) {
  put({ shape: 'cylinder', at: [x, G, z], size: [0.3, 0.35, 0.3], sides: 6, tex: 'porto_gold', collide: false });
  if ((i + (x > 190 ? 1 : 0)) % 3 !== 2) entities.push({ ...light([x, G + 0.6, z], 4, 7, i === 0 ? '#ff4a35' : i === 13 ? '#6aff8a' : '#ffe9b0', i % 4 === 1 ? 0.4 : undefined), bare: true, dusk: true } as MapEntity);
}
// Windsock, and the checkered hut of the landing system.
put(box(206.95, 207.05, G, G + 6, 33.95, 34.05, 'favela_tin'), { shape: 'cylinder', at: [205.6, G + 5.1, 34], yaw: 180, size: [2.6, 0.9, 0.9], sides: 8, lying: true, taper: 0.5, rise: -0.3, tex: 'favela_coral', collide: false });
put(box(204.5, 208.5, G, G + 3, -60, -56.5, 'aero_check', { texScale: 4 }), box(206.4, 206.6, G + 3, G + 7.5, -58.4, -58.2, 'porto_red'), ...[4.5, 5.6, 6.7].map((y) => box(204.8, 208.2, G + y, G + y + 0.08, -58.35, -58.25, STEEL, { collide: false })));
find('toolbox', 's', -56.5, 206.5, G);

// Grass that nobody has mown. It is low, because it hides nobody.
for (let i = 0; i < 330; i++) {
  const x = rng.range(167, 215), z = rng.range(-222, 108);
  if ((x > RUNWAY[0] - 1.5 && x < RUNWAY[1] + 1.5) || (x < RUNWAY[0] && LINKS.some((l) => z > l - 1 && z < l + LINK + 1)) || x > 207 || (x < 173 && z < NORTH)) continue;
  plant('grass', x, G - 0.05, z, rng.range(0.8, 1.5));
}

// Who is here ------------------------------------------------------------------------------------------------------------------------------

// The Militia: a squad at the gate, one in the barracks, one that guards the freighter. Those in the terminal and the tower are placed with them.
foe('militia', 119, G, -14, 90);
foe('militia', 118.6, G, -12, 90);
foe('militia', 121.5, G, -15, 90);
foe('militia', 115, G, -13, 90);
foe('militia', 184, G, -180, 180);
foe('militia', 194, G, -179, 180);
foe('militia', 190, G, -183, 180);
foe('militia', 187, G, -186, 180);
// The dead stay around their aeroplane, or sleep in it.
foe('possessed', 180, G, -142, 160);
foe('possessed', 198, G, -131, 200);
foe('possessed', 176.5, G, -115, 90);

supply('rifle_ammo', 189, G + HOLD.y, -204);
supply('plate', 187, G + 1.1, -131);
supply('pistol_ammo', 154, G + 4.125, -65);
supply('medkit', 149.5, G + 4.125, -30);
supply('rifle_ammo', 121, G, -12);

// At the far south end of the runway, and in the grass beside the lane from the beach.
entities.push({ type: 'player_start', at: [206, G, 100], yaw: 40 });

/** Open ground, so the air is nearly as clear as by the sea: the far end of the runway is a shape in the haze. */
export const aeroportoAir: NonNullable<MapDef['airs']>[number] = {
  x: [92, EAST + 30], z: [-260, 124], fade: 16, fog: { color: '#171920', near: 30, far: 200 }, ambient: 1.05, haze: 0.25,
};

export { blocks as aeroportoBlocks, entities as aeroportoEntities };
