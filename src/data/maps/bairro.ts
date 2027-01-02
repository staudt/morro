import type { Block, MapDef, MapEntity, TexSet, V3 } from '../../world/mapFormat';
import { cityKit, minus, type Range, type Rect } from './city';
import { box, crate, facades, flight as stairway, light, panel, stairs, wallEW, wallNS, woodCrate, type House, type Tex } from './kit';

/**
 * Bairro: the town between the favela and the beach, 180 x 49 m of the final map. x east, y up, z south.
 * The richer streets south of it are in jardins.ts, the beach in praia.ts.
 *
 *            x -94          -58  -50               -8   10             50   58        86
 *   z  49  ──── the favela's wall ───── stairs ──── ramp ──── stairs ──────────────────────
 *            ring road                             CHECKPOINT
 *   z  60    tyre shop, scrapyard │ market hall, corner shop │ police station, │ petrol station,
 *                                 │                          │ guest house     │ second tyre shop
 *   z  75    alleys               │ church, square, metro ▼  │ police yard     │
 *   z  88    bakery, bar          │                          │ gold shop       │ pharmacy
 *   z  90    main street with its market, z 90 to 98
 *
 * The ramp is the only open way out of the favela. The Militia watches it from behind barriers, from a tower and from the roof
 * of the police station. Until the favela is built it ends at a barricade.
 */
export const TOWN = { x: [-94, 86] as Range, north: 49, main: [90, 98] as Range, south: 120 };
const [WEST, EAST] = TOWN.x, NORTH = TOWN.north, [MAIN, SHORE] = TOWN.main;
/** The streets, the blocks between them, and how deep both reach. */
const G = -3, BLOCKS = 60, DEEP = G - 5;
/** Ways out of the favela, west to east, as on the old map. The avenue is the middle one. */
const WAYS: Range[] = [[-23, -17.5], [-5, 7], [19.5, 25]];
/** The blocks. Between them run the streets that lead to the beach. */
export const PLOTS: Range[] = [[WEST, -58], [-50, -8], [10, 50], [58, EAST]];

const city = cityKit(G);
const { S, blocks, entities, put, foe, supply, lamp, fire, find, skyline, tower, shell, flight, well, bulb, heap, sign } = city;
const prefab = (name: string, x: number, y: number, z: number, yaw = 0) => put({ shape: 'prefab', name, at: [x, y, z], yaw });
const WIRE: Tex = { all: 'chainlink_fence', top: '', bottom: '' }, BARS = { blocksShots: false, texScale: 2 };
/** A lamp that hangs on something built here. */
const glow = (x: number, y: number, z: number, power: number, radius: number, color = '#ffcf8a', flicker?: number) =>
  entities.push({ ...light([x, y, z], power, radius, color, flicker), bare: true } as MapEntity);

/** A roomful of sleepers that can make for the same street once it gets dark. */
export function addSleepers(out: MapEntity[], emergeAt: V3, spots: readonly [x: number, y: number, z: number, yaw: number][]) {
  for (const [x, y, z, yaw] of spots) out.push({ type: 'enemy_spawn', enemy: 'possessed', at: [x, y, z], yaw, dormant: true, emergeAt });
}

// Ground -------------------------------------------------------------------------------------------------------------

/** Where stairs go down to the metro. */
const SHAFTS: Rect[] = [[-28.5, -25.5, 79, 84], [-17, -12, 77, 80]];
const slab = ([x0, x1, z0, z1]: Rect, y: number, top: string, texScale = 2, texTurn = false) =>
  put({ ...box(x0, x1, G - 1, y, z0, z1, { all: 'favela_concrete', top }, { ground: true, texScale }), texTurn });

for (const [a, b] of [[WEST, -8], [10, EAST]]) {
  // The ring road, with a line along its middle. Dirt washed down from the hill lies along the wall.
  slab([a, b, NORTH, 51], G, 'centro_dirt');
  slab([a, b, 51, 54], G, 'aero_runway');
  slab([a, b, 54, 56], G, 'road_double', 2, true);
  slab([a, b, 56, BLOCKS], G, 'aero_runway');
  slab([a, b, MAIN, SHORE], G, 'centro_setts');
}
slab([-8, 10, NORTH, TOWN.south], G, 'aero_runway');
for (const [a, b] of [[-58, -50], [50, 58]]) for (const [p, q] of [[BLOCKS, MAIN], [SHORE, TOWN.south]]) slab([a, b, p, q], G, 'centro_asphalt');
PLOTS.forEach(([a, b], i) => {
  for (const rect of i === 1 ? minus([a, b, BLOCKS, MAIN], SHAFTS) : [[a, b, BLOCKS, MAIN] as Rect]) slab(rect, S, 'centro_walk', 1.5);
});
/** Another floor on top of the pavement. */
const cover = (x0: number, x1: number, z0: number, z1: number, tex: string, texScale = 2) => put(box(x0, x1, S, S + 0.02, z0, z1, tex, { collide: false, texScale }));
/** Worn paint on the road. */
const paint = (x0: number, x1: number, z0: number, z1: number) => put(box(x0, x1, G, G + 0.015, z0, z1, 'favela_ceiling', { collide: false }));
for (const [a, b] of [[-58, -50], [-8, 10], [50, 58]]) for (let x = a + 0.75; x < b - 0.5; x += 1.25) for (const z of [87, 99]) paint(x, x + 0.6, z, z + 2.5);
for (const z of [80, 84, 104, 108, 112, 116]) paint(0.92, 1.08, z, z + 2);

// The favela's edge ----------------------------------------------------------------------------------------------------

{
  const stone: TexSet = { all: 'favela_stone', top: 'favela_cement' }, cuts = [WEST, ...WAYS.flat(), EAST], [a, b] = WAYS[1];
  for (let i = 0; i + 1 < cuts.length; i++) if (i !== 3) put(box(cuts[i], cuts[i + 1], G - 1, 0, 46, NORTH, stone, { texScale: 3 }));
  // The avenue comes down between walls.
  const run = 13, steps = 5;
  put(box(a, b, G - 1, 0, 34, NORTH, { all: 'favela_stone', top: 'centro_asphalt' }));
  put({ shape: 'ramp', at: [(a + b) / 2, G, NORTH + run / 2], size: [b - a, -G, run], tex: { all: 'favela_brick', top: 'centro_asphalt' } });
  for (let i = 0; i < steps; i++) {
    const z = NORTH + (i * run) / steps, top = (G * i) / steps + 0.9;
    for (const x of [a - 0.25, b]) put(box(x, x + 0.25, G, top, z, z + run / steps, { all: 'favela_stone', top: 'favela_concrete' }, { texScale: 3 }));
  }
  // Two stairs the Militia closed with sheets of steel and whatever was heavy.
  for (const [p, q] of [WAYS[0], WAYS[2]]) {
    put(stairs('n', (p + q) / 2, NORTH - G / 2, q - p, -G, undefined, G), box(p, q, 0, 3.5, 47.5, NORTH - 0.5, { all: 'praia_rust' }), box(p + 1, q - 1, 0, 2.25, NORTH - 0.5, NORTH - 0.4, 'plywood', { collide: false }));
    for (const x of [p + 1, q - 1.25]) put(box(x, x + 0.25, 0, 3.5, NORTH - 0.5, NORTH - 0.3, 'cidade_steel'));
  }

  // Houses, row above row. What can be seen of the hill until it is built.
  const coats = ['favela_brick', 'favela_block', 'favela_ochre', 'favela_brick', 'favela_turquoise', 'favela_cream', 'favela_brick', 'favela_coral', 'favela_blue', 'favela_block', 'favela_plaster'];
  const fronts = ['favela_window', 'favela_window_lit', 'favela_laundry', 'favela_ac', 'favela_window', 'favela_window_lit', 'favela_curtains'];
  const widths = [5, 6, 4.5, 5.5, 4, 6.5, 5];
  let n = 0;
  const row = (line: number, from: number, to: number, y: number, h: number, depth: number, floors: number[]) => {
    const list: House[] = [];
    for (let x = from; x < to - 0.01;) {
      const left = to - x, w = left < 8 ? left : widths[n % widths.length];
      list.push({
        w, h: h + (n * 5 % 4) * 0.75, tex: coats[(n * 7) % coats.length], out: 0,
        deco: floors.map((up, i) => [((n + i) % 3 - 1) * (w / 2 - 1.5) * 0.8, up, 2, fronts[(n * 3 + i * 2) % fronts.length]]),
      });
      x += w;
      n++;
    }
    put(...facades('s', line, from, list, depth, y));
  };
  row(NORTH, WEST, -23, 0, 5.5, 3, [0.5, 3.25]);
  row(NORTH, -17.5, a, 0, 5.5, 3, [0.5, 3.25]);
  row(NORTH, b, 19.5, 0, 5.5, 3, [0.5, 3.25]);
  row(NORTH, 25, EAST, 0, 5.5, 3, [0.5, 3.25]);
  row(42, WEST, a - 0.01, 0, 9.5, 5, [7]);
  row(42, b + 0.01, EAST, 0, 9.5, 5, [7]);
  row(34, WEST, EAST, 0, 13.5, 5, [10.75]);
  row(27, WEST, EAST, 0, 17, 5, [14.5]);
  row(20, WEST, EAST, 0, 21, 5, [18.5]);
  // Both sides of the avenue, between the first row and the second.
  put(box(a - 2, a, 0, 6.5, 42, 46, 'favela_brick'), box(b, b + 2, 0, 6, 42, 46, 'favela_block'), panel('e', a, 44, 2, 2, 'favela_window_lit'), panel('w', b, 44, 2.5, 2, 'favela_laundry'));
  // The barricade at its end: a bus across, and steel behind it.
  put(box(a, b, 0, 5, 35, 35.5, 'praia_rust'));
  prefab('bus', 1, 0, 37.5, 3);
  prefab('wreck', -2, 0, 41.5, 30);
  prefab('wreck', 4.5, -1.1, 53.5, 100);
  put(crate(5.5, 0, 40, 10), crate(5.4, 1, 40, 30), box(-4.5, -1.5, 0, 1, 45, 45.5, 'concrete_stripe'));
  fire(2.5, 0.1, 42, 0.8);
}

// The checkpoint ---------------------------------------------------------------------------------------------------------

{
  // Two rows of barriers that make whoever comes down walk a bend, and sandbags to shoot from.
  for (const [x, z] of [[-5, 63.5], [-2, 63.5], [4.5, 63.5], [1, 66.5], [-7.75, 66.5]] as const) put(box(x, x + 3, G, G + 1, z, z + 0.5, 'concrete_stripe'));
  prefab('sandbags', -3.2, G, 69, 0);
  prefab('sandbags', 6, G, 69.2, 0);
  prefab('sandbags', 7.6, G, 70.6, 90);
  put(box(4.4, 4.55, G, G + 1.1, 65.2, 65.35, 'cidade_steel'), box(4.4, 8.6, G + 1, G + 1.12, 65.2, 65.32, 'hazard_stripe', { texScale: 0.5, blocksShots: false, collide: false }));
  prefab('caveirao', 7.2, G, 77, 84);
  // The watchtower: a platform of steel, sandbags and a tin roof.
  const up = G + 3, steel = 'cidade_steel';
  for (const x of [-0.5, 2.25]) for (const z of [73, 75.75]) put(box(x, x + 0.25, G, up + 2.5, z, z + 0.25, steel));
  put(
    box(-0.75, 2.75, up - 0.25, up, 72.75, 76.25, { all: steel, top: 'cidade_plate' }, { texScale: 1 }), ...stairway('n', 1, 77.75, 1.5, 3, G),
    box(-0.75, 2.75, up, up + 1, 72.75, 73, 'centro_gravel'), box(-0.75, -0.5, up, up + 1, 73, 76.25, 'centro_gravel'), box(2.5, 2.75, up, up + 1, 73, 76.25, 'centro_gravel'),
    box(-1.25, 3.25, up + 2.5, up + 2.65, 72.25, 76.75, 'praia_sheet'),
  );
  glow(1, up + 2.2, 74.5, 8, 9);
  // Floodlights towards the ramp.
  for (const x of [-6.8, 8.9]) {
    put(box(x - 0.1, x + 0.1, G, G + 5, 67.9, 68.1, steel), box(x - 0.5, x + 0.5, G + 5, G + 5.5, 67.75, 67.95, { all: 'favela_tin', nz: 'ceiling_light_panel' }));
    entities.push({ ...light([x, G + 5.2, 67.2], 34, 24, '#e6ecd8'), bare: true, dusk: true, beacon: 80 } as MapEntity);
  }
  put(woodCrate(-5.5, G, 72, 15), woodCrate(-5.6, G + 1, 72, 35), crate(-4.3, G, 72.4, 5), box(-7.5, -6, G, G + 0.8, 76, 76.75, 'favela_boards'));
  find('cargo', 'e', -7.8, 73.8, G);
  // Walls of gravel in wire close the ring road on both sides, but for a gap.
  for (const [x, z0, z1] of [[-15, NORTH, 53.5], [-15, 56, 59.5], [16, NORTH, 52], [16, 54.5, 59.5]]) put(box(x, x + 1.25, G, G + 1.5, z0, z1, 'centro_gravel', { texScale: 1.5 }));
}

// Tyre shop and scrapyard ------------------------------------------------------------------------------------------------

/** What every tyre shop has: a car on a lift at (x, z), its doors north and south. */
function lift(x: number, z: number, paintwork = 'porto_blue') {
  put(...[-1.5, 1.3].map((dx) => box(x + dx, x + dx + 0.2, S, S + 3, z - 0.2, z + 0.2, paintwork)), box(x - 1.3, x + 1.3, S + 1.95, S + 2.05, z - 0.8, z - 0.6, paintwork), box(x - 1.3, x + 1.3, S + 1.95, S + 2.05, z + 0.6, z + 0.8, paintwork));
  prefab('wreck', x, S + 1.95, z, 90);
}
{
  const x: Range = [-92, -78], z: Range = [62, 74], h = 4.5;
  shell({
    x, z, h, bay: 0, floors: [{ out: 'favela_ochre', in: 'favela_cement', floor: 'centro_asphalt', top: 'favela_concrete' }],
    holes: [[0, 'n', -91, -87, 0, 3.25], [0, 'n', -85.5, -81.5, 0, 3.25], [0, 'e', 70.5, 72.5], [0, 's', -84, -82], [0, 's', -81, -79.25, 1, 2.5]],
  });
  sign('n', 62, -86.25, S + 1.5, 1.4, 'vila_pneus');
  sign('n', 62, -79.5, S + 2, 2, 'vila_pneus');
  put({ ...box(-91.5, -81, S + 3.5, S + 4, 60, 62, 'praia_sheet', { collide: false }), yaw: 180, shape: 'ramp' } as Block);
  lift(-83.5, 67.5);
  // The office in the corner.
  put(wallEW(-91.75, -87.5, 69.5, S, h - 0.25, [[-90, -88.5, 0, 2.5]], 'favela_plaster', 'favela_cream'), wallNS(69.75, 73.75, -87.75, S, h - 0.25, [[71, 72.5, 1, 2.25]], 'favela_cream', 'favela_plaster'));
  put(box(-91, -89.5, S, S + 0.8, 72.5, 73.25, 'favela_boards'));
  for (const [px, pz] of [[-91, 63.5], [-91, 64.5], [-91, 65.5], [-79, 63.2], [-80, 63.1], [-86.9, 73], [-86, 73.1], [-93.2, 61.2], [-86.25, 61.3], [-80.3, 60.9], [-78.8, 60.8]]) prefab('tyres', px, S, pz, px * 40);
  prefab('tyres', -91, S + 1, 64.5, 60);
  put(box(-90.5, -87.5, S + 1.9, S + 2, 68.9, 69.5, 'favela_boards'), crate(-88.6, S, 65.5, 20, 0.75));
  find('toolbox', 'w', -78.25, 65, S);
  find('toolbox', 'w', -78.25, 66.25, S);
  find('till', 'e', -91.75, 71, S);
  find('drawer', 'n', 73.75, -88.75, S);
  bulb(-83.5, S, 71, h, 9, 0.25);
  bulb(-89.5, S, 66, h, 8);
  bulb(-89.5, S, 72, h, 5);

  // The scrapyard behind its fence of tin. Cars on top of cars, and a container that leads to the roof next door.
  const tin = (x0: number, x1: number, z0: number, z1: number) => put(box(x0, x1, S, S + 2.5, z0, z1, 'favela_tin', { texScale: 2.5 }));
  cover(-78, -60, 61, 76, 'centro_dirt');
  tin(-78, -71, 61, 61.15); tin(-67, -60, 61, 61.15); tin(-60.15, -60, 61.15, 69.5); tin(-60.15, -60, 72, 76); tin(-78, -74, 75.85, 76); tin(-71.5, -60, 75.85, 76);
  put({ shape: 'box', at: [-76.7, S, 65.5], yaw: 90, size: [6, 2.5, 2.5], tex: { all: 'porto_red', top: 'praia_rust' }, texScale: 2.5 }, woodCrate(-74.7, S, 64, 5, 1.25), crate(-76.5, S + 2.5, 67.5, 10));
  for (const [px, pz, yaw, n] of [[-64, 64, 8, 3], [-62.5, 67, 95, 1], [-67, 73.8, 2, 2], [-62.3, 73.5, 84, 2], [-72, 69.4, 40, 1]] as const) for (let i = 0; i < n; i++) prefab('wreck', px + i * 0.15, S + i * 1.48, pz, yaw + i * 7);
  for (const [px, pz, y] of [[-69.5, 68.7, 0], [-68.2, 68.9, 0], [-68.9, 68.8, 1.25]]) put({ shape: 'box', at: [px, S + y, pz], yaw: px * 9, size: [1.25, 1.25, 1.25], tex: 'centro_rust', texScale: 1.25 });
  for (const [px, pz] of [[-76.8, 70], [-75.8, 70.4], [-73.3, 62.2], [-66, 62]]) prefab('tyres', px, S, pz, px * 31);
  find('cargo', 'e', -77.9, 73.5, S);
  find('toolbox', 's', 61.2, -64.5 + 1.2, S);
  find('trunk', 'w', -60.2, 69, S);
  lamp(-70.5, S + 4.75, 75.4, 18, 0.2);
  // Behind the tin fence, past the gap to the ring road.
  entities.push({
    type: 'nest', at: [-72.5, S, 65.5], emergeAt: [-69, G, 58.75],
    routes: [[-88, G, 57], [-55, G, 59], [-54, G, 78], [-62, G, 94], [-89, G, 93]],
  });
}

// Bakery, bar and the alley behind them -----------------------------------------------------------------------------------

{
  const x: Range = [-92, -80], z: Range = [77, 88], h = 3.5, U = S + h, A = well('e', -88, 78, h);
  const floor = { out: 'favela_cream', in: 'favela_plaster' };
  shell({
    x, z, h, floors: [{ ...floor, in: 'favela_kitchen', floor: 'favela_star_tile' }, { ...floor, floor: 'favela_boards', top: 'favela_red_cement' }], gone: [[A]],
    holes: [[0, 's', -87, -84, 0, 2.75], [0, 's', -91, -88, 0.75, 2.5], [0, 's', -83, -80.75, 0.75, 2.5], [0, 'n', -83.5, -82], [0, 'e', 83, 84.5]],
  });
  flight('e', -88, S, 78, h);
  sign('s', 88, -85.5, S + 3.25, 1.75, 'vila_padaria');
  put({ ...box(-91.5, -80.5, S + 2.75, S + 3.25, 88, 89.5, 'feira_red', { collide: false }), shape: 'ramp' } as Block);
  put(wallEW(-91.75, -80.25, 81, S, h - 0.25, [[-84, -82.25, 0, 2.5]], 'favela_ceramic', 'favela_kitchen'));
  // Ovens behind, the counter in front.
  put(box(-85.5, -84, S, S + 2, 77.25, 78.5, { all: 'brick_dark' }), box(-91, -85.5, S, S + 1.1, 83.25, 84, { all: 'favela_boards', top: 'favela_terrazzo' }), box(-91, -88.5, S, S + 1.75, 81.25, 81.75, 'favela_groceries', { texScale: 1.75 }));
  find('till', 's', 81.25, -87.5, S);
  find('fridge', 's', 81.25, -86.25, S);
  find('fridge', 'w', -80.25, 79.5, S);
  put(wallNS(79.5, 87.75, -86, U, h - 0.25, [[80, 81.5, 0, 2.5]], 'favela_turquoise', 'favela_cream'));
  put(box(-91.5, -89.75, U, U + 0.5, 84.5, 86.5, { all: 'favela_boards', top: 'praia_canvas' }), box(-84, -82, U, U + 0.75, 83, 84, 'favela_boards'), box(-85, -84.25, U, U + 0.5, 85, 87, 'favela_red_cement'));
  find('drawer', 'e', -91.75, 82, U);
  find('drawer', 'w', -80.25, 86.5, U);
  bulb(-85.5, S, 85.5, h, 9);
  bulb(-83, S, 79.5, h, 5, 0.3);
  bulb(-83, U, 82, h, 6);
  bulb(-89, U, 85, h, 5);

  // An alley keeps it clear of the bakery's side door and windows.
  tower([-78, -74, 77, 88], 3, 'centro_sobrado', 's');
}
{
  const x: Range = [-71, -60], z: Range = [77, 88], h = 3.5, top = S + h, rail: TexSet = { all: 'favela_block', top: 'favela_concrete' };
  shell({
    x, z, h, bay: 0, floors: [{ out: 'favela_turquoise', in: 'favela_cream', floor: 'favela_red_cement', top: 'favela_patio' }],
    holes: [[0, 's', -70, -66.5, 0, 2.75], [0, 's', -65, -61, 0, 2.75], [0, 'e', 82, 85, 0.75, 2.5], [0, 'n', -63, -61.5]],
  });
  sign('s', 88, -65.75, S + 3, 1.5, 'vila_bar');
  put({ ...box(-70.5, -60.5, S + 2.75, S + 3.25, 88, 89.75, 'feira_green', { collide: false }), shape: 'ramp' } as Block);
  put(box(-70, -65, S, S + 1.1, 80, 80.6, { all: 'favela_boards', top: 'favela_terrazzo' }), box(-70.75, -67, S + 1.5, S + 2.5, 77.25, 77.5, 'favela_groceries', { texScale: 1 }));
  // A pool table.
  put(box(-64.5, -62, S + 0.55, S + 0.85, 82, 83.5, { all: 'favela_boards', top: 'aero_epoxy' }), ...[-64.4, -62.3].flatMap((px) => [82.1, 83.2].map((pz) => box(px, px + 0.2, S, S + 0.55, pz, pz + 0.2, 'favela_boards'))));
  table(-68.5, S, 84.5); table(-67, S, 86.3); table(-69.5, S, 89.2); table(-63, S, 89);
  find('fridge', 's', 77.25, -66, S);
  find('till', 'e', -70.75, 78.5, S);
  find('fridge', 's', 77.25, -64.75, S);
  bulb(-66, S, 83, h, 10);
  // Steps up the side, to a terrace over the bar.
  put(...stairway('n', -71.75, 82, 1.5, h, S), box(-72.5, -71, top - 0.25, top, 78.5, 80.25, 'centro_render'), box(-72.5, -72.25, top, top + 1, 78.5, 80.25, rail), box(-72.25, -71, top, top + 1, 78.5, 78.75, rail));
  put(box(-71, -60, top, top + 1, 87.75, 88, rail), box(-60.25, -60, top, top + 1, 77, 87.75, rail), box(-71, -65, top, top + 1, 77, 77.25, rail), box(-71, -70.75, top, top + 1, 80.25, 87.75, rail));
  put(box(-64, -61, top + 2.25, top + 2.4, 77.5, 81, 'favela_tin'), ...[-63.9, -61.2].flatMap((px) => [77.6, 80.8].map((pz) => box(px, px + 0.15, top, top + 2.25, pz, pz + 0.15, 'favela_boards'))));
  table(-67.5, top, 84); table(-63, top, 85);
  find('fridge', 'w', -60.4, 79, top);
  glow(-62.5, top + 2, 79.2, 7, 10, '#ffcf8a', 0.15);
  put(crate(-79, S, 75.4, 12), woodCrate(-90.5, S, 75.5, 20), crate(-65, S, 76.5, 8, 0.75));
  lamp(-85, S + 3.2, 76.6, 14, 0.25);
}
/** A table of a bar, with two stools. */
function table(x: number, y: number, z: number) {
  put(
    { shape: 'cylinder', at: [x, y, z], size: [0.12, 0.7, 0.12], sides: 5, tex: 'favela_tin' }, { shape: 'cylinder', at: [x, y + 0.7, z], size: [1, 0.06, 1], sides: 8, tex: 'feira_red' },
    ...[[0.8, 0], [-0.7, 0.3]].map(([a, b]) => box(x + a - 0.2, x + a + 0.2, y, y + 0.45, z + b - 0.2, z + b + 0.2, 'favela_red_cement')),
  );
}

// The market hall ---------------------------------------------------------------------------------------------------------

/** A stall under a canvas. `side` is where the customer stands. */
function stall(x: number, y: number, z: number, cloth: string, goods: string, side: 1 | -1) {
  put(
    box(x - 1.5, x + 1.5, y, y + 0.95, z - 0.4, z + 0.4, { all: goods, top: 'favela_boards' }, { texScale: 0.95 }),
    ...[-1.55, 1.45].map((dx) => box(x + dx, x + dx + 0.1, y, y + 2.3, z - side * 0.5 - 0.05, z - side * 0.5 + 0.05, 'praia_timber', { texScale: 1 })),
    { shape: 'ramp', at: [x, y + 2, z + side * 0.25], yaw: side > 0 ? 0 : 180, size: [3.5, 0.5, 2], tex: cloth, collide: false },
  );
}
{
  const x: Range = [-48, -28], z: Range = [62, 74], h = 6, top = S + h;
  shell({
    x, z, h, bay: 5, sill: [4, 5.25], floors: [{ out: 'brick_red', in: 'favela_cream', floor: 'favela_ceramic', top: 'favela_tin' }],
    holes: [[0, 'n', -45, -41, 0, 3.75], [0, 'n', -35, -31, 0, 3.75], [0, 's', -40, -36, 0, 3.75], [0, 'w', 66, 70, 0, 3.75], [0, 'e', 66.5, 69.5, 0, 3.25]],
  });
  put({ shape: 'ramp', at: [-38, top, 71.25], size: [21, 2.5, 6.5], tex: { all: 'brick_red', top: 'favela_roof' } }, { shape: 'ramp', at: [-38, top, 64.75], yaw: 180, size: [21, 2.5, 6.5], tex: { all: 'brick_red', top: 'favela_roof' } });
  sign('n', 62, -38, S + 2.75, 2.5, 'vila_mercado');
  sign('s', 74, -42.5, S + 2, 2, 'vila_mercado');
  for (const px of [-43, -33]) for (const pz of [66.25, 69.75]) put(box(px - 0.2, px + 0.2, S, top - 0.25, pz - 0.2, pz + 0.2, 'cidade_steel', { texScale: 1 }));
  for (const [px, pz, cloth, goods, side] of [[-45.5, 64.5, 'feira_green', 'favela_groceries', 1], [-38, 65, 'feira_red', 'favela_crates', 1], [-30.5, 64.7, 'feira_green', 'favela_boards', 1], [-45.3, 71.4, 'feira_red', 'favela_crates', -1], [-33.5, 71.2, 'feira_green', 'favela_groceries', -1]] as const) stall(px, S, pz, cloth, goods, side);
  // The fishmonger's slab, and crates in the aisles.
  put(box(-39.5, -36.5, S, S + 1, 69, 70, { all: 'tile_white', top: 'favela_terrazzo' }), crate(-41, S, 67.5, 20), crate(-30, S, 72.5, 5), crate(-29.8, S + 1, 72.6, 25), woodCrate(-47, S, 73, 10));
  find('fridge', 'n', 73.75, -42, S);
  find('till', 'e', -47.75, 65, S);
  find('cargo', 'w', -28.25, 71, S);
  find('till', 's', 62.25, -38, S);
  find('fridge', 's', 62.25, -29.5, S);
  bulb(-38, S, 67.5, h, 14);
  bulb(-45, S, 68, h, 10, 0.2);
  bulb(-31, S, 68, h, 10);
}

// The corner shop, across from the ramp ---------------------------------------------------------------------------------------

{
  const x: Range = [-24, -10], z: Range = [62, 73], h = 3.5, U = S + h, top = U + h, A = well('n', -23, 68, h), B = well('n', -11, 68, h), rail: TexSet = { all: 'favela_coral', top: 'favela_concrete' };
  const floor = { out: 'favela_coral', in: 'favela_cream' };
  shell({
    x, z, h, floors: [{ ...floor, floor: 'favela_terrazzo' }, { ...floor, in: 'favela_turquoise', floor: 'favela_boards', top: 'favela_cement' }], gone: [[A], [B]],
    holes: [[0, 'n', -18.5, -15.5, 0, 2.75], [0, 'n', -14.25, -11.5, 0.75, 2.5], [0, 'e', 70, 71.5], [0, 's', -21, -19.5], [1, 'n', -19, -15, 0.75, 2.75]],
  });
  flight('n', -23, S, 68, h);
  flight('n', -11, U, 68, h);
  sign('n', 62, -12.5, S + 3.5, 1.75, 'vila_mercado');
  put({ ...box(-23.5, -10.5, S + 2.75, S + 3.25, 60.25, 62, 'feira_green', { collide: false }), yaw: 180, shape: 'ramp' } as Block);
  for (const pz of [65.5, 68.5]) put(box(-19.5, -14, S, S + 1.75, pz, pz + 0.7, 'favela_groceries', { texScale: 1.75 }));
  put(box(-14, -11.25, S, S + 1.1, 63.75, 64.4, { all: 'plywood', top: 'favela_terrazzo' }));
  find('till', 'w', -10.25, 65.3, S);
  find('fridge', 'n', 72.75, -17, S);
  find('fridge', 'n', 72.75, -15.75, S);
  put(wallEW(-21.5, -12.25, 68, U, h - 0.25, [[-20.5, -19, 0, 2.5], [-15, -13.5, 0, 2.5]], 'favela_turquoise', 'favela_cream'));
  put(box(-20, -18.25, U, U + 0.5, 70.5, 72.5, { all: 'favela_boards', top: 'feira_red' }), box(-17.5, -15.5, U, U + 0.8, 65, 66, 'favela_boards'));
  find('drawer', 'n', 72.75, -14.5, U);
  find('drawer', 's', 62.25, -13, U);
  bulb(-16.5, S, 67.4, h, 9);
  bulb(-17, U, 64.5, h, 6, 0.3);
  bulb(-16, U, 71, h, 6);
  // The roof, with a wall to lie behind and the best view of the ramp there is.
  put(box(-24, -10, top, top + 1, 62, 62.25, rail), box(-24, -23.75, top, top + 1, 62.25, 73, rail), box(-10.25, -10, top, top + 1, 62.25, 73, rail), box(-23.75, -10.25, top, top + 1, 72.75, 73, rail));
  put({ shape: 'box', at: [-20.5, top, 70.5], size: [2.25, 0.25, 2.25], tex: 'favela_concrete' }, { shape: 'cylinder', at: [-20.5, top + 0.25, 70.5], size: [2, 1.75, 2], sides: 10, tex: 'favela_blue' });
  find('trunk', 'e', -23.75, 67, top);
}

// The church, and a tower to look down from ---------------------------------------------------------------------------------------

{
  const x: Range = [-48, -36.5], z: Range = [77, 88], h = 7, top = S + h, white = 'centro_limewash';
  shell({
    x, z, h, bay: 0, floors: [{ out: white, in: 'centro_render', floor: 'favela_patio', top: 'favela_concrete' }],
    holes: [[0, 'e', 80.75, 82.25], [0, 'e', 84.25, 87, 0, 3.25], [0, 'w', 78, 79.5], ...[-46, -42.5, -39].map((at): [number, 's', number, number, number, number] => [0, 's', at, at + 1, 1.75, 4.5]), ...[-44, -40.5].map((at): [number, 'n', number, number, number, number] => [0, 'n', at, at + 1, 1.75, 4.5])],
  });
  put({ shape: 'ramp', at: [-42.25, top, 85.5], size: [12, 3, 6], tex: { all: white, top: 'favela_roof' } }, { shape: 'ramp', at: [-42.25, top, 79.5], yaw: 180, size: [12, 3, 6], tex: { all: white, top: 'favela_roof' } });
  // Pews on both sides of the aisle, and the altar at its end.
  for (let px = -44; px < -38; px += 1.5) for (const [p, q] of [[79.75, 81.75], [83.5, 87]]) put(box(px, px + 0.45, S, S + 0.45, p, q, 'favela_boards', { texScale: 1 }), box(px - 0.1, px, S, S + 0.95, p, q, 'favela_boards', { texScale: 1 }));
  put(box(-47.75, -45.75, S, S + 0.25, 80.5, 87.75, 'favela_patio'), box(-47.72, -47.7, S + 2, S + 4, 81.6, 83.6, 'favela_mosaic', { collide: false }));
  find('altar', 'e', -47.75, 82.75, S + 0.25);
  find('drawer', 'n', 87.75, -46.75, S + 0.25);
  glow(-46.6, S + 1.9, 84.5, 9, 11, '#ffb04a', 0.3);
  glow(-41.5, S + 5.5, 82.5, 9, 13);

  const t: Rect = [-36.5, -30, 77, 83.5], step = 3.5, at = (n: number) => S + n * step, A = well('n', -31, 80.25, step), B = well('s', -33, 80.25, step);
  for (let n = 0; n < 3; n++) {
    const y = at(n), tall = step - 0.25, slit: [number, number, number, number][] = n ? [[-35.5, -34.75, 1, 2.25]] : [];
    put(
      wallEW(t[0], t[1], t[2], y, tall, slit, white, 'centro_render'), wallEW(t[0], t[1], t[3] - 0.25, y, tall, slit, 'centro_render', white),
      wallNS(t[2] + 0.25, t[3] - 0.25, t[0], y, tall, n ? [] : [[80.75, 82.25, 0, 2.5]], white, 'centro_render'), wallNS(t[2] + 0.25, t[3] - 0.25, t[1] - 0.25, y, tall, n ? [[80, 80.75, 1, 2.25]] : [], 'centro_render', white),
    );
    for (const [p, q, r, s] of minus(t, [n === 1 ? B : A])) put(box(p, q, y + tall, y + step, r, s, { all: white, top: 'favela_cement', bottom: 'favela_ceiling' }));
    put(...stairway(n === 1 ? 's' : 'n', n === 1 ? -33 : -31, 80.25, 1.5, step, y));
    bulb(-35, y, 79.5, step, 5, n === 1 ? 0.3 : undefined);
  }
  put(box(t[0], t[1], S, S + 0.02, t[2], t[3], 'favela_patio', { collide: false }));
  // The belfry, open on all sides.
  const up = at(3), posts = [[t[0], t[2]], [t[1] - 0.75, t[2]], [t[0], t[3] - 0.75], [t[1] - 0.75, t[3] - 0.75]];
  for (const [px, pz] of posts) put(box(px, px + 0.75, up, up + 2.75, pz, pz + 0.75, white));
  put(box(t[0] + 0.75, t[1] - 0.75, up, up + 1, t[2], t[2] + 0.25, white), box(t[0] + 0.75, t[1] - 0.75, up, up + 1, t[3] - 0.25, t[3], white), box(t[0], t[0] + 0.25, up, up + 1, t[2] + 0.75, t[3] - 0.75, white), box(t[1] - 0.25, t[1], up, up + 1, t[2] + 0.75, t[3] - 0.75, white));
  put(box(t[0] - 0.25, t[1] + 0.25, up + 2.75, up + 3.1, t[2] - 0.25, t[3] + 0.25, 'centro_render'), { shape: 'cylinder', at: [(t[0] + t[1]) / 2, up + 3.1, (t[2] + t[3]) / 2], yaw: 0, size: [6.5 * Math.SQRT2, 3.5, 6.5 * Math.SQRT2], sides: 4, taper: 0.04, tex: 'favela_roof' });
  put({ shape: 'cylinder', at: [-34.9, up + 1.7, 80.25], size: [1.1, 0.95, 1.1], sides: 8, taper: 0.55, tex: 'porto_gold', collide: false });
  find('trunk', 'e', t[0] + 0.25, 82, up);
}

// The square, and the metro below it ---------------------------------------------------------------------------------------------

{
  cover(-30, -8, 74, 79, 'centro_wave', 4);
  // The bandstand.
  const [cx, cz] = [-19.5, 85];
  put({ shape: 'cylinder', at: [cx, S, cz], size: [6.5, 0.4, 6.5], sides: 8, tex: { all: 'centro_render', top: 'favela_star_tile' } }, { shape: 'cylinder', at: [cx, S + 3, cz], size: [7.4, 1.5, 7.4], sides: 8, taper: 0.15, tex: 'praia_sheet' });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    put({ shape: 'cylinder', at: [cx + Math.cos(a) * 2.9, S + 0.4, cz + Math.sin(a) * 2.9], size: [0.18, 2.6, 0.18], sides: 6, tex: 'centro_limewash' });
  }
  glow(cx, S + 2.8, cz, 9, 11, '#ffcf8a', 0.15);
  for (const [bx, bz, yaw] of [[-14, 83, 90], [-24, 88.6, 0], [-23.8, 75.5, 0], [-9.3, 82, 90]]) put({ shape: 'box', at: [bx, S, bz], yaw, size: [2, 0.45, 0.6], tex: { all: 'centro_render', top: 'praia_deck' }, texScale: 1.5 });
  // The newsstand.
  put(box(-12.5, -9.5, S, S + 1, 86, 88, 'favela_shutter', { texScale: 1 }), box(-12.75, -9.25, S + 2.25, S + 2.5, 85.5, 88.5, 'favela_tin'), ...[-12.5, -9.7].flatMap((x) => [86, 87.8].map((z) => box(x, x + 0.2, S + 1, S + 2.25, z, z + 0.2, 'favela_tin'))));
  find('till', 'w', -12.5, 87, S);
  lamp(-29.5, S + 4.5, 86.5, 20);
  lamp(-10, S + 4.5, 75, 20, 0.12);
}
{
  const [x0, x1, z0, z1] = [-30, -10, 76.5, 89.5], edge = 86.5, top = G - 1, tile = 'tile_subway', wall = { texScale: 2 };
  const tunnelWest = -54, tunnelEast = 14;
  put(
    box(x0, x1, DEEP - 1, DEEP, z0, edge, { all: 'concrete', top: 'tile_subway_floor' }),
    box(x0 - 0.5, x0, DEEP - 2, top, z0 - 0.5, edge, tile, wall), box(x1, x1 + 0.5, DEEP - 2, top, z0 - 0.5, edge, tile, wall),
    box(x0, x1, DEEP - 2, top, z0 - 0.5, z0, tile, wall),
    // The track runs east and west beyond the platform. Keep its bed below the arriving car.
    box(tunnelWest, tunnelEast, DEEP - 2, DEEP - 0.4, edge, z1, 'favela_concrete'),
    box(tunnelWest, tunnelEast, DEEP - 2, top, z1, z1 + 0.5, tile, wall),
    box(tunnelWest, x0, DEEP - 2, top, edge - 0.25, edge, 'favela_concrete'),
    box(x1, tunnelEast, DEEP - 2, top, edge - 0.25, edge, 'favela_concrete'),
    box(tunnelWest - 0.5, tunnelWest, DEEP - 2, top, edge, z1 + 0.5, tile, wall),
    box(tunnelEast, tunnelEast + 0.5, DEEP - 2, top, edge, z1 + 0.5, tile, wall),
    box(x0, x1, DEEP, DEEP + 0.02, edge - 0.6, edge - 0.2, 'cidade_warning', { texScale: 0.4, collide: false }),
  );
  // Close the ceiling below the street, leaving only the two stair shafts open.
  for (const [a, b, p, q] of minus([x0, x1, z0, edge], SHAFTS)) {
    put(box(a, b, top - 0.3, top - 0.05, p, q, { all: 'concrete', bottom: 'ceiling' }));
  }
  put(box(tunnelWest, tunnelEast, top - 0.3, top - 0.05, edge, z1 + 0.5, { all: 'concrete', bottom: 'ceiling' }));
  // Bodies stay on the platform. A break in the visible rail marks the boarding door.
  for (const [a, b] of [[x0, -21], [-21, -19], [-19, x1]]) {
    put(box(a, b, DEEP, DEEP + 2.5, edge - 0.12, edge - 0.08, '', { blocksShots: false, gate: a === -21 ? 'Metro' : undefined }));
  }
  for (const [a, b] of [[x0, -21], [-19, x1]]) {
    put(box(a, b, DEEP + 1, DEEP + 1.06, edge - 0.14, edge - 0.06, 'favela_tin', { blocksShots: false }));
    for (let x = a + 0.25; x < b; x += 2) put(box(x, x + 0.05, DEEP, DEEP + 1, edge - 0.14, edge - 0.06, 'favela_tin', { blocksShots: false }));
  }
  const [a, b] = SHAFTS, step: TexSet = { all: 'concrete', top: 'favela_cement', pz: 'favela_riser' };
  put(stairs('n', (a[0] + a[1]) / 2, (a[2] + a[3]) / 2, a[1] - a[0], G - DEEP, step, DEEP), stairs('e', (b[0] + b[1]) / 2, (b[2] + b[3]) / 2, b[3] - b[2], G - DEEP, step, DEEP));
  // Above ground a wall around each stair, open where the steps begin, and a light that is seen across the square.
  put(
    box(a[0] - 0.25, a[0], S, S + 1, a[2], a[3] + 0.25, tile, wall), box(a[1], a[1] + 0.25, S, S + 1, a[2], a[3] + 0.25, tile, wall), box(a[0], a[1], S, S + 1, a[3], a[3] + 0.25, tile, wall),
    box(b[0] - 0.25, b[1], S, S + 1, b[2] - 0.25, b[2], tile, wall), box(b[0] - 0.25, b[1], S, S + 1, b[3], b[3] + 0.25, tile, wall), box(b[0] - 0.25, b[0], S, S + 1, b[2], b[3], tile, wall),
  );
  for (const [x, z] of [[-24.9, 78.7], [-11.6, 80.6]]) {
    put(box(x - 0.1, x + 0.1, S, S + 3, z - 0.1, z + 0.1, 'favela_tin'), box(x - 0.6, x + 0.6, S + 3, S + 4.2, z - 0.1, z + 0.1, 'ceiling'));
    sign('n', z - 0.1, x, S + 3, 1.2, 'centro_metro');
    sign('s', z + 0.1, x, S + 3, 1.2, 'centro_metro');
    entities.push({ ...light([x, S + 4.6, z], 12, 12, '#7fa8ff'), bare: true, beacon: 90 } as MapEntity);
  }
  // Columns and a ticket office on the platform. The train arrives along the open track.
  for (const x of [-23.5, -13]) put(box(x - 0.4, x + 0.4, DEEP, top, 84.2, 85, tile, wall));
  put(box(-14, -10, DEEP, DEEP + 1.1, 82, 82.5, { all: tile, top: 'favela_terrazzo' }));
  find('till', 'w', x1, 80.5, DEEP);
  find('locker', 's', z0, -21, DEEP);
  find('drawer', 'e', x0, 85, DEEP);
  for (const x of [-22, -12.5]) put({ shape: 'box', at: [x, top - 0.06, 81.5], size: [2, 0.06, 2], tex: { all: 'favela_tin', bottom: 'ceiling_light_panel' }, collide: false });
  glow(-22, top - 0.5, 81.5, 13, 14, '#d8e6e0', 0.2);
  glow(-12.5, top - 0.5, 84, 10, 12, '#d8e6e0');
  glow(-20, DEEP + 2, 88, 6, 9, '#ffcf8a', 0.3);
  entities.push({ type: 'extraction', at: [-20, DEEP, 85.5], size: [9, 3.5, 1.75], name: 'Metro', signal: 'platform', train: [-20, DEEP, 88] });
}

// The police station, held by the Militia ------------------------------------------------------------------------------------------

{
  const x: Range = [14, 32], z: Range = [62, 76], h = 3.5, U = S + h, top = U + h, A = well('n', 30.75, 68.5, h), B = well('s', 28.5, 68.5, h);
  const grey: TexSet = { all: 'cidade_precast', top: 'centro_render' };
  shell({
    x, z, h, sill: [1, 2.25], gone: [[A], [B]],
    floors: [{ out: 'cidade_precast', in: 'favela_plaster', floor: 'tile_subway_floor' }, { out: 'cidade_precast', in: 'centro_render', floor: 'cidade_carpet', top: 'favela_cement' }],
    holes: [[0, 'w', 67, 70, 0, 2.75], [0, 's', 28.5, 30, 0, 2.5], [0, 's', 16, 17.5, 0, 2.5]],
  });
  flight('n', 30.75, S, 68.5, h);
  flight('s', 28.5, U, 68.5, h);
  sign('w', 14, 68.5, S + 3.5, 2.5, 'centro_policia');
  sign('n', 62, 23, S + 3.5, 2.5, 'centro_policia');
  put(box(13.9, 32.1, S + 3.3, S + 3.5, 61.9, 62, 'favela_blue', { collide: false }), box(13.9, 14, S + 3.3, S + 3.5, 62, 76, 'favela_blue', { collide: false }));
  // Reception, two cells, and the armoury behind wire.
  put(wallNS(62.25, 75.75, 20, S, h - 0.25, [[68, 70, 0, 2.5]], 'favela_plaster', 'favela_block'), wallNS(62.25, 75.75, 27.25, S, h - 0.25, [[68, 70, 0, 2.5]], 'favela_block', 'favela_plaster'));
  put(box(16.5, 17.25, S, S + 1.1, 66, 71, { all: 'cidade_walnut', top: 'favela_terrazzo' }), box(14.5, 15, S, S + 0.5, 63, 65.5, 'favela_blue'));
  const wire = (x0: number, x1: number, z0: number, z1: number) => put(box(x0, x1, S, S + h - 0.25, z0, z1, WIRE, BARS));
  wire(20.25, 21, 66.5, 66.56); wire(22.5, 25.25, 66.5, 66.56); wire(26.75, 27.25, 66.5, 66.56); wire(23.7, 23.76, 62.25, 66.5);
  wire(20.25, 23, 71.25, 71.31); wire(24.75, 27.25, 71.25, 71.31);
  put(box(20.5, 22.25, S, S + 0.45, 62.3, 63.1, 'favela_boards'), box(24.5, 26.25, S, S + 0.45, 62.3, 63.1, 'favela_boards'), woodCrate(26.5, S, 72.3, 10, 0.75), box(20.25, 20.75, S, S + 2, 72, 73.5, 'cidade_steel'));
  find('locker', 'n', 75.75, 21.5, S);
  find('locker', 'n', 75.75, 22.75, S);
  find('locker', 'n', 75.75, 24, S);
  find('cargo', 'n', 75.75, 25.75, S);
  find('files', 's', 62.25, 18.5, S);
  bulb(17, S, 68.5, h, 8);
  bulb(23.5, S, 69, h, 6, 0.35);
  bulb(23.5, S, 73.5, h, 6);
  // Upstairs: the commander's office, evidence and bunks.
  put(wallNS(62.25, 75.75, 26.5, U, h - 0.25, [[63.5, 65, 0, 2.5], [72, 73.5, 0, 2.5]], 'centro_render', 'favela_plaster'), wallEW(14.25, 26.5, 69, U, h - 0.25, [[23.5, 25, 0, 2.5]], 'centro_render', 'centro_render'), wallNS(69.25, 75.75, 20, U, h - 0.25, [[72, 73.5, 0, 2.5]], 'favela_blue', 'centro_render'));
  put(box(16, 18, U, U + 0.8, 72, 73, { all: 'cidade_walnut' }), box(17, 19, U, U + 0.75, 65, 66, 'favela_boards'), box(21, 23, U, U + 0.75, 65, 66, 'favela_boards'));
  for (const bz of [70.5, 73.5]) put(box(24.25, 26.25, U, U + 0.5, bz - 0.5, bz + 0.4, { all: 'cidade_steel', top: 'centro_gravel' }));
  find('safe', 'e', 14.25, 74.5, U);
  find('files', 'e', 14.25, 71, U);
  find('files', 's', 62.25, 16, U);
  find('files', 's', 62.25, 20, U);
  find('locker', 'n', 75.75, 21, U);
  find('locker', 'n', 75.75, 31, U);
  bulb(17, U, 74, h, 6);
  bulb(20, U, 65.5, h, 7, 0.2);
  bulb(29, U, 73.5, h, 6);
  // The roof, with sandbags towards the favela.
  put(box(14, 32, top, top + 0.9, 62, 62.25, grey), box(14, 14.25, top, top + 0.9, 62.25, 76, grey), box(31.75, 32, top, top + 0.9, 62.25, 76, grey), box(14.25, 31.75, top, top + 0.9, 75.75, 76, grey));
  prefab('sandbags', 16.5, top, 63, 0);
  prefab('sandbags', 22, top, 63, 0);
  put(...[18, 22.75].flatMap((px) => [66, 70].map((pz) => box(px, px + 0.15, top, top + 2.4, pz, pz + 0.15, 'cidade_steel'))), box(17.5, 23.4, top + 2.4, top + 2.5, 65.5, 70.6, 'praia_sheet'), box(19, 21, top, top + 0.8, 67.5, 68.5, 'favela_boards'));
  put(box(15.4, 15.6, top, top + 9, 74, 74.2, 'porto_red', { texScale: 1 }), ...[5, 7].map((y) => box(14.6, 16.4, top + y, top + y + 0.1, 74.05, 74.15, 'cidade_steel', { collide: false })));
  find('trunk', 'n', 75.75, 19, top);
  glow(20.5, top + 2.1, 68, 8, 11);
  entities.push({ ...light([15.5, top + 9.2, 74.1], 6, 8, '#ff3a2a'), bare: true, beacon: 110 } as MapEntity);

  // The yard: a wall with wire on top, its gate on the main street.
  const wall = (x0: number, x1: number, z0: number, z1: number) => put(box(x0, x1, S, S + 2.5, z0, z1, 'centro_render', { texScale: 3 }), box(x0, x1, S + 2.5, S + 3.1, z0 + (x1 - x0 > 1 ? 0.1 : 0), x1 - x0 > 1 ? z0 + 0.12 : z1, WIRE, { ...BARS, texScale: 0.6, collide: false }));
  cover(12, 34, 76, 88, 'centro_gravel');
  wall(12, 19, 87.75, 88); wall(25, 34, 87.75, 88); wall(12, 12.25, 76, 87.75); wall(33.75, 34, 76, 81.5); wall(33.75, 34, 83.5, 87.75); wall(12.25, 14, 76, 76.25); wall(32, 33.75, 76, 76.25);
  prefab('caveirao', 17, S, 80, 172);
  prefab('jeep', 29.5, S, 79, 15);
  prefab('sandbags', 20, S, 85.6, 12);
  prefab('sandbags', 25, S, 84.4, -20);
  put(woodCrate(13.3, S, 84.5, 5, 1.25), woodCrate(13.4, S, 86.2, 12, 1.25), woodCrate(13.3, S + 1.25, 85.3, 20, 1.25), ...[0, 1, 2].map((i): Block => ({ shape: 'cylinder', at: [32.5, S, 85 + i * 0.75], size: [0.65, 0.95, 0.65], sides: 9, tex: i % 2 ? 'centro_rust' : 'favela_blue' })));
  put(...[27, 31.6].flatMap((px) => [83.5, 86.9].map((pz) => box(px, px + 0.15, S, S + 2.4, pz, pz + 0.15, 'cidade_steel'))), box(26.5, 32, S + 2.4, S + 2.5, 83, 87.5, 'plywood'));
  find('cargo', 'n', 87.7, 28.5, S);
  find('cargo', 'n', 87.7, 30, S);
  find('locker', 'e', 12.25, 78, S);
  glow(29.3, S + 2.1, 85.2, 9, 11, '#ffcf8a', 0.2);
  lamp(22.5, S + 4.75, 76.3, 24, undefined, '#e6ecd8');
  // The west wall and the crate stack screen dispatches from the main street and side gate.
  entities.push({ type: 'station', at: [14.5, S, 85.5], yard: [22.5, S, 82], bank: [20.5, S, 99], checkpoint: [2, G, 68] });
}

// Guest house and the shop that buys gold ---------------------------------------------------------------------------------------------

{
  const x: Range = [36, 49], z: Range = [62, 74], h = 3.5, U = S + h, A = well('w', 42, 73, h);
  const floor = { out: 'favela_turquoise', in: 'favela_cream' };
  shell({
    x, z, h, floors: [{ ...floor, floor: 'favela_patio' }, { ...floor, floor: 'favela_boards', top: 'favela_red_cement' }], gone: [[A]],
    holes: [[0, 'n', 41.5, 43.5, 0, 2.5], [0, 's', 46, 47.5], [0, 'w', 66, 67.5], [1, 'n', 41.5, 43.5, 0, 2.5]],
  });
  flight('w', 42, S, 73, h);
  put(wallEW(36.25, 48.75, 71, S, h - 0.25, [[45, 47, 0, 2.5]], 'favela_cream', 'favela_coral'), wallNS(62.25, 71, 40, S, h - 0.25, [[68, 69.5, 0, 2.5]], 'favela_coral', 'favela_cream'), wallNS(62.25, 71, 45, S, h - 0.25, [[64, 65.5, 0, 2.5]], 'favela_cream', 'favela_coral'));
  put(box(41, 43.5, S, S + 1.1, 68.5, 69.1, { all: 'favela_boards', top: 'favela_terrazzo' }), box(37, 38.75, S, S + 0.5, 63, 65, { all: 'favela_boards', top: 'feira_green' }), box(46.75, 48.5, S, S + 0.5, 67, 69, { all: 'favela_boards', top: 'praia_canvas' }));
  put(wallEW(36.25, 48.75, 69, U, h - 0.25, [[37.5, 39, 0, 2.5], [42, 43.5, 0, 2.5], [46.5, 48, 0, 2.5]], 'favela_turquoise', 'favela_cream'), wallNS(62.25, 69, 40.5, U, h - 0.25, [], 'favela_turquoise', 'favela_coral'), wallNS(62.25, 69, 45, U, h - 0.25, [[66.5, 68, 0, 2.5]], 'favela_coral', 'favela_turquoise'));
  // The balcony, and beds in every room.
  put(box(41, 44, U - 0.25, U, 60.5, 62, 'centro_render'), box(41, 44, U, U + 0.9, 60.5, 60.75, 'centro_render'), box(41, 41.25, U, U + 0.9, 60.75, 62, 'centro_render'), box(43.75, 44, U, U + 0.9, 60.75, 62, 'centro_render'));
  for (const [bx, cloth] of [[36.5, 'praia_canvas'], [43, 'feira_red'], [46.5, 'feira_green']] as const) put(box(bx, bx + 1.5, U, U + 0.5, 64, 66, { all: 'favela_boards', top: cloth }));
  find('till', 'w', 45, 70, S);
  find('drawer', 'e', 36.25, 70, S);
  find('drawer', 'w', 48.75, 63.5, S);
  find('drawer', 'w', 40.5, 63, U);
  find('locker', 'w', 48.75, 63.5, U);
  find('drawer', 'e', 40.75, 67.8, U);
  bulb(42.5, S, 66, h, 8);
  bulb(47, S, 65, h, 5, 0.3);
  bulb(39, U, 71, h, 6);
  bulb(43, U, 65.5, h, 5);
}
{
  const x: Range = [36, 49], z: Range = [79, 88], h = 3.5;
  shell({ x, z, h, bay: 0, floors: [{ out: 'favela_coral', in: 'favela_plaster', floor: 'floor_tile', top: 'favela_concrete' }], holes: [[0, 's', 41, 43, 0, 2.75], [0, 's', 45, 48, 0.75, 2.5], [0, 's', 37, 39.5, 0.75, 2.5], [0, 'n', 46, 47.5], [0, 'w', 80, 81.5, 1, 2.5]] });
  put(box(x[0], x[1], S + h, S + h + 6, z[0], z[1], { all: 'centro_sobrado', top: 'favela_concrete' }, { texScale: 6 }), box(x[0] - 0.25, x[1] + 0.25, S + h + 6, S + h + 6.3, z[0] - 0.25, z[1] + 0.25, 'favela_roof'));
  sign('s', 88, 42, S + 2.85, 1.5, 'vila_ouro');
  // Bars over the counter stop bodies, not bullets.
  put(box(36.25, 44, S, S + 1.1, 83.5, 84, { all: 'cidade_walnut', top: 'favela_terrazzo' }), box(36.25, 44, S + 1.1, S + 3.25, 83.7, 83.76, WIRE, BARS), wallNS(79.25, 84, 44, S, h - 0.25, [[81.25, 82.75, 0, 2.5]], 'favela_plaster', 'favela_plaster'));
  find('safe', 's', 79.25, 38, S);
  find('vault', 's', 79.25, 40, S);
  find('till', 'n', 83.5, 42.5, S);
  bulb(41, S, 86, h, 8);
  bulb(40.5, S, 81.5, h, 6, 0.3);
  put(woodCrate(38, S, 76.3, 15), crate(39.1, S, 76, 40), box(44, 45.5, S, S + 1.25, 77.2, 78, 'favela_shutter', { texScale: 1.25 }));
  lamp(35, S + 4, 74, 14, 0.3);
}

// The petrol station, the second tyre shop and the pharmacy -----------------------------------------------------------------------------

{
  cover(58, EAST, 60, 78, 'aero_apron', 4);
  for (const px of [62.5, 72.5]) for (const pz of [64.5, 72.5]) put(box(px - 0.25, px + 0.25, S, S + 4.75, pz - 0.25, pz + 0.25, 'favela_cream'));
  put(box(60.5, 74.5, S + 4.75, S + 5.5, 62.5, 74.5, { all: 'favela_red_cement', bottom: 'ceiling', top: 'favela_tin' }));
  for (const pz of [66.25, 70.75]) {
    put(box(64, 71, S, S + 0.25, pz - 0.6, pz + 0.6, 'favela_concrete'));
    for (const px of [65.5, 69.5]) put(box(px - 0.45, px + 0.45, S + 0.25, S + 1.9, pz - 0.3, pz + 0.3, { all: 'favela_red_cement', pz: 'favela_meter', nz: 'favela_meter' }, { texScale: 0.9 }));
  }
  put(box(59.75, 60.25, S, S + 5, 61, 61.5, 'favela_tin'), box(59, 61, S + 5, S + 7, 61.1, 61.4, 'ceiling'));
  sign('n', 61.1, 60, S + 5, 2, 'centro_posto');
  sign('s', 61.4, 60, S + 5, 2, 'centro_posto');
  prefab('wreck', 67.5, S, 68.5, 4);
  prefab('kombi', 61.5, S, 76.5, 80);
  glow(67.5, S + 4.4, 68.5, 26, 16, '#dfe8d0', 0.2);

  // Its shop.
  shell({ x: [60, 74], z: [80, 88], h: 3.5, bay: 0, floors: [{ out: 'favela_cream', in: 'favela_kitchen', floor: 'favela_ceramic', top: 'favela_tin' }], holes: [[0, 'n', 66, 68.5, 0, 2.5], [0, 'n', 61, 65, 0.75, 2.5], [0, 'n', 69.5, 73, 0.75, 2.5], [0, 's', 70, 71.5]] });
  for (const px of [62, 66.25]) put(box(px, px + 3, S, S + 1.5, 84, 84.6, 'favela_groceries', { texScale: 1.5 }));
  put(box(70.5, 71.1, S, S + 1.1, 81.5, 84, { all: 'plywood', top: 'favela_terrazzo' }));
  find('till', 'w', 73.75, 82.5, S);
  find('fridge', 'n', 87.75, 62, S);
  find('fridge', 'n', 87.75, 63.25, S);
  find('fridge', 'n', 87.75, 64.5, S);
  bulb(67, S, 82.3, 3.5, 9);
  put(crate(64, S, 79.3, 10, 0.75), box(72, 74, S, S + 1, 78.9, 79.7, 'favela_boards'));
}
{
  const x: Range = [77, EAST], z: Range = [62, 77], h = 4.5;
  shell({
    x, z, h, bay: 0, floors: [{ out: 'favela_blue', in: 'favela_cement', floor: 'aero_epoxy', top: 'favela_tin' }],
    holes: [[0, 'w', 63.5, 67.5, 0, 3.5], [0, 'w', 69, 73, 0, 3.5], [0, 's', 79, 80.5], [0, 'n', 80, 83, 1, 2.75]],
  });
  sign('w', 77, 68.25, S + 1.75, 1.25, 'vila_pneus');
  sign('w', 77, 75, S + 2, 2, 'vila_pneus');
  lift(81.5, 65.8, 'porto_red');
  // Racks of tyres, and steps to the store above them.
  const up = S + 2.25;
  put(box(82.5, 85.75, up - 0.25, up, 71, 76.75, { all: 'cidade_steel', top: 'cidade_plate' }, { texScale: 1 }), ...stairway('e', 81.375, 76, 1.25, 2.25, S));
  for (const [px, pz, y] of [[84.8, 71.8, up], [84.8, 72.9, up], [83.6, 71.7, up], [84.9, 63, S], [84.9, 64.1, S], [84.9, 65.2, S], [78, 68.3, S], [76.3, 68.2, S], [84.9, 72, S], [84.9, 73.1, S]]) prefab('tyres', px, y, pz, px * 33 + pz * 20);
  find('toolbox', 'w', EAST - 0.25, 68, S);
  find('toolbox', 'w', EAST - 0.25, 69.25, S);
  find('cargo', 'w', EAST - 0.25, 75, up);
  find('till', 'n', 76.75, 78, S);
  bulb(81, S, 71, h, 10, 0.15);
  bulb(81, S, 64, h, 8);
  // The rear of the workshop, under the mezzanine and away from both open bays.
  entities.push({
    type: 'nest', at: [83, S, 74], emergeAt: [76, S, 70.5],
    routes: [[70, G, 53], [54, G, 65], [54, G, 81.5], [66, G, 94], [83, G, 91]],
  });
}
{
  const x: Range = [77, EAST], z: Range = [80, 88], h = 3.5;
  shell({ x, z, h, bay: 0, floors: [{ out: 'centro_limewash', in: 'tile_white', floor: 'favela_ceramic', top: 'favela_concrete' }], holes: [[0, 's', 79, 81.5, 0, 2.75], [0, 's', 82.5, 85, 0.75, 2.5], [0, 'n', 83, 84.5], [0, 'w', 82, 85, 0.75, 2.5]] });
  put(box(x[0], x[1], S + h, S + h + 9, z[0], z[1], { all: 'centro_sobrado', top: 'favela_concrete' }, { texScale: 6 }));
  sign('s', 88, 80.25, S + 2.85, 1.5, 'vila_farmacia');
  put(box(78.5, 82, S, S + 1.1, 82.5, 83.1, { all: 'tile_white', top: 'favela_terrazzo' }), box(83.5, 84.2, S, S + 1.75, 84, 87, 'favela_groceries', { texScale: 1.75 }));
  find('drawer', 's', 80.25, 78.5, S);
  find('fridge', 's', 80.25, 80, S);
  find('locker', 's', 80.25, 81.5, S);
  bulb(81, S, 85.5, h, 9);
}

// Streets -----------------------------------------------------------------------------------------------------------------------------

{
  const road = (name: string, x: number, z: number, yaw: number) => prefab(name, x, G, z, yaw);
  for (const [x, z, yaw] of [[-82, 53, 6], [-64, 57.5, 185], [-46, 52.5, 12], [-34, 58, 172], [32, 57.3, 8], [46, 53, 195], [70, 56.8, 178], [-54, 66, 88], [-52.5, 83, 70], [53, 71, 92], [55.5, 85, 268], [-6, 84, 95], [6, 92, 20], [-70, 96, 4], [18, 92.5, 185], [44, 96.2, 10], [76, 92, 172], [-5, 110, 84]]) road('wreck', x, z, yaw);
  road('bus', 34, 93.8, 9);
  road('bus', -66, 54, 186);
  road('kombi', -84, 92, 4);
  // The street market, left as it stood.
  for (const [x, cloth, goods] of [[-45, 'feira_red', 'favela_groceries'], [-40.5, 'feira_green', 'favela_crates'], [-35, 'feira_red', 'favela_boards'], [-26, 'feira_green', 'favela_groceries'], [-20.5, 'feira_red', 'favela_crates'], [-14, 'feira_green', 'favela_boards']] as const) {
    stall(x, G, 92.3, cloth, goods, 1);
    stall(x + 1.5, G, 96.6, cloth === 'feira_red' ? 'feira_green' : 'feira_red', goods, -1);
  }
  put(crate(-30.5, G, 92.5, 10), crate(-30, G, 96, 35), crate(-31, G, 96.5, 5), woodCrate(-10.5, G, 96.8, 20));
  for (const [x, z, long] of [[-50, 56, 1], [30, 50.5, 0], [60, 52, 1], [-55, 74, 0], [51, 79, 0], [-60, 91.5, 1], [26, 95, 1], [56, 93, 1], [-2, 86, 0], [3, 100, 0]]) put(box(x, x + (long ? 0.5 : 3), G, G + 1, z, z + (long ? 3 : 0.5), 'concrete_stripe'));
  heap(-73, G, 51.3, 5, 3.4, 1.2, 10);
  heap(39, G, 51, 6, 3.4, 1.3, -8);
  for (const [x, z] of [[-52, 51], [78, 51.2], [-88, 51.5]]) put({ shape: 'box', at: [x, G, z], yaw: x, size: [2.25, 1.25, 1.1], tex: { all: 'favela_shutter', top: 'centro_rubble' }, texScale: 1.25 });
  find('toolbox', 's', NORTH, -57, G);
  find('drawer', 's', NORTH, 62, G);
  for (const [x, z, power, flicker] of [[-74, 60.3, 20, 0], [-49, 61, 20, 0.15], [-26, 60.5, 22, 0], [35, 60.5, 20, 0], [57, 76, 18, 0.2], [80, 60.5, 18, 0], [-90, 89.5, 20, 0], [-59, 89.5, 20, 0], [-36, 89.5, 22, 0], [11, 89.5, 24, 0], [35, 89.5, 20, 0.15], [66, 89.5, 22, 0]]) entities.push({ ...light([x, S + 4.75, z], power, 16, '#ffac55', flicker || undefined), dusk: true } as MapEntity);
}

// Where the town ends until its neighbours are built: fronts nobody gets into, and containers across the streets -----------------------------

skyline('e', WEST, 48, [[12, 5, 'centro_sobrado'], [15, 7, 'centro_office'], [15, 4, 'centro_sobrado'], [9, 8, 'centro_office'], [21, 6, 'centro_office']]);
// In the east the ring road and the main street go on to the airport.
skyline('w', EAST, 60, [[18, 4, 'centro_sobrado'], [12, 7, 'centro_office']]);
skyline('w', EAST, 99, [[21, 8, 'centro_office']]);
for (const [x, z, tex] of [[WEST + 1.25, 53, 'porto_blue'], [WEST + 1.25, 94, 'porto_gold']] as const) {
  for (const [dz, y] of [[0, 0], [0.4, 2.5]]) put({ shape: 'box', at: [x, G + y, z + dz], yaw: 90 + y, size: [6, 2.5, 2.5], tex: { all: tex, top: 'praia_rust' }, texScale: 2.5 });
}
for (const b of [
  box(WEST - 4, WEST, G - 1, 60, 40, TOWN.south, ''), box(EAST, EAST + 3, G - 1, 60, 40, NORTH, ''),
  box(EAST, EAST + 3, G - 1, 60, BLOCKS, MAIN, ''), box(EAST, EAST + 3, G - 1, 60, SHORE + 1, TOWN.south, ''),
  box(WEST, WAYS[1][0], 0, 60, 40, NORTH - 0.5, ''), box(WAYS[1][1], EAST, 0, 60, 40, NORTH - 0.5, ''), box(WAYS[1][0], WAYS[1][1], 0, 60, 34, 36, ''),
]) put({ ...b, blocksShots: false, surface: 'concrete', note: 'edge of the town' });

// Who is here ------------------------------------------------------------------------------------------------------------------------------

// The Militia: one squad at the foot of the ramp, others in the police station, on its roof and in the tower.
foe('militia', 1.5, G, 69.5, 0);
foe('militia', -1, G, 70.8, 0);
foe('militia', 3.5, G, 71, 0);
foe('militia', 1, G + 3, 74.5, 0);
foe('militia', 18.5, S, 67, 90);
foe('militia', 23.5, S, 69, 90);
foe('militia', 17, S + 7, 64.5, 0);
foe('militia', 21.5, S + 7, 64.5, 0);

// Sleepers gather in a few buildings near the yards. The church, guest house and pharmacy are clear of them.
addSleepers(entities, [-89, G, 58], [[-89, S, 67.5, 180], [-86, S, 64.5, 90], [-81, S, 69, 0], [-86, S, 67, 270]]);
addSleepers(entities, [-86, G, 90.5], [[-85.5, S, 86.3, 0], [-88.5, S, 86, 270], [-82, S, 85.8, 180]]);
addSleepers(entities, [-68, G, 90.5], [[-67, S, 82, 0], [-66, S, 85, 180], [-63, S, 85, 270]]);
addSleepers(entities, [-54, G, 69.5], [[-36, S, 68, 90], [-39, S, 66.5, 0], [-32, S, 68.5, 270], [-46, S, 68, 180]]);
addSleepers(entities, [-7.5, G, 70.5], [[-12.5, S, 67.5, 0], [-15, S, 67, 180]]);
addSleepers(entities, [76, S, 70.5], [[80, S, 74, 90], [79, S, 70.8, 180], [82, S, 69.8, 0]]);
addSleepers(entities, [71, G, 90.5], [[65, S, 86, 0]]);

// The ones already awake keep under cover.
entities.push({ type: 'enemy_spawn', enemy: 'bruiser', at: [-81.6, S, 64.5], yaw: 0, still: true });
entities.push({ type: 'enemy_spawn', enemy: 'sprinter', at: [-42, S, 67], yaw: 180, still: true });
entities.push({ type: 'enemy_spawn', enemy: 'sprinter', at: [81.5, S, 72.5], yaw: 90, still: true });
foe('electrician', -21.8, DEEP, 83, 90);
entities.push({ type: 'enemy_spawn', enemy: 'possessed', at: [-16.5, DEEP, 84.5], yaw: 0, still: true });
foe('scavenger', -17, S + 3.5, 70, 180);
foe('scavenger', -33, S + 10.5, 78, 270);
foe('scavenger', 82, S, 84.5, 180);

supply('pistol_ammo', -89.2, S, 70.7);
supply('plate', -76.7, S + 2.5, 64.5);
supply('medkit', -83, S + 3.5, 86.5);
supply('rifle_ammo', -35, S + 10.5, 81);
supply('rifle_ammo', -16, S + 7, 64);
supply('pistol_ammo', -30, S, 69);
supply('plate', -25, DEEP, 85);
supply('plate', 24, S, 74.5);
supply('rifle_ammo', 21.5, S, 74.3);
supply('medkit', 28, S + 3.5, 74.5);
supply('pistol_ammo', 38, S, 81.5);
supply('medkit', 84.8, S, 81.3);
supply('pistol_ammo', 83.5, S + 2.25, 74);

/**
 * Smoke and dust between the houses: the far ends of the streets fade, where by the sea everything is clear. It reaches over the richer
 * streets to the back of the beach front.
 */
export const bairroAir: NonNullable<MapDef['airs']>[number] = {
  x: [WEST - 20, EAST + 20], z: [20, 138], fade: 18, fog: { color: '#1b1d24', near: 15, far: 135 }, ambient: 1.1, haze: 0.35,
};

export { blocks as bairroBlocks, entities as bairroEntities };
