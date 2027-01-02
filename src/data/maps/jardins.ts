import type { MapEntity, PalmDef, TexSet } from '../../world/mapFormat';
import { addSleepers, PLOTS, TOWN } from './bairro';
import { cityKit, minus, type Range, type Rect } from './city';
import { box, crate, light, wallEW, wallNS, woodCrate, type Tex } from './kit';

/**
 * Jardins: the street where the money lived, one block behind the beach. 180 x 22 m, z 98 to 120, from west to east:
 *
 *   -94  a villa in a walled garden, its pool empty
 *   -50  a block of flats with three open floors, and an art gallery next door, joined by a plank
 *    10  a bank with its vault, and a private clinic
 *    58  a tennis club
 *
 * The Militia guards the bank. Palms, hedges and stone paving tell it from the town across the street (bairro.ts).
 */
const G = -3, [, FRONT] = TOWN.main, BACK = TOWN.south;
const city = cityKit(G);
const { S, blocks, entities, put, foe, supply, find, shell, flight, well, bulb, sign } = city;
const WIRE: Tex = { all: 'chainlink_fence', top: '', bottom: '' }, HEDGE: Tex = 'mata_moss';
const prefab = (name: string, x: number, y: number, z: number, yaw = 0) => put({ shape: 'prefab', name, at: [x, y, z], yaw });

// Ground -------------------------------------------------------------------------------------------------------------

/** The villa's pool, and its floor. */
const POOL: Rect = [-72, -62, 107, 114], DEEP = S - 1.375;
PLOTS.forEach(([a, b], i) => {
  for (const [x0, x1, z0, z1] of minus([a, b, FRONT, BACK], i ? [] : [POOL])) put(box(x0, x1, -5, S, z0, z1, { all: 'cidade_azulejo', top: 'cidade_calcada' }, { ground: true }));
});
const cover = (x0: number, x1: number, z0: number, z1: number, tex: string, texScale = 2) => put(box(x0, x1, S, S + 0.02, z0, z1, tex, { collide: false, texScale }));
const hedge = (x0: number, x1: number, z0: number, z1: number, h = 1.1) => put(box(x0, x1, S, S + h, z0, z1, HEDGE));
const lounger = (x: number, y: number, z: number, yaw: number) => put({ shape: 'box', at: [x, y, z], yaw, size: [0.7, 0.4, 1.8], tex: { all: 'praia_timber', top: 'praia_canvas' }, texScale: 1.5 });
const parasol = (x: number, y: number, z: number, tex: string) => put(
  { shape: 'cylinder', at: [x, y, z], size: [0.07, 2.3, 0.07], sides: 5, tex: 'praia_timber', collide: false },
  { shape: 'cylinder', at: [x, y + 2, z], yaw: x * 31, size: [2.8, 0.5, 2.8], sides: 8, taper: 0, tex, texScale: 1.5, collide: false },
);
/** A low wall around a roof or a terrace. */
const parapet = ([x0, x1, z0, z1]: Rect, y: number, tex: TexSet) => put(
  box(x0, x1, y, y + 1, z0, z0 + 0.25, tex), box(x0, x1, y, y + 1, z1 - 0.25, z1, tex), box(x0, x0 + 0.25, y, y + 1, z0 + 0.25, z1 - 0.25, tex), box(x1 - 0.25, x1, y, y + 1, z0 + 0.25, z1 - 0.25, tex),
);

// The villa --------------------------------------------------------------------------------------------------------------

{
  const white: TexSet = { all: 'centro_limewash', top: 'favela_roof' };
  // The garden wall, with a gate to the street, one to the side and a place where a car came through.
  for (const [p, q] of [[-94, -81], [-77.5, -70], [-66, -58.25]]) put(box(p, q, S, S + 2.5, FRONT + 1.75, FRONT + 2, white));
  for (const [p, q] of [[FRONT + 1.75, 108], [110.5, BACK]]) put(box(-58.5, -58.25, S, S + 2.5, p, q, white));
  for (const px of [-70.25, -66]) put(box(px - 0.1, px + 0.35, S, S + 3, FRONT + 1.65, FRONT + 2.1, 'cidade_stone'));
  prefab('wreck', -79.2, S, 100.6, 75);
  for (const r of minus([-94, -58.5, 100, BACK], [[-76, -58.5, 105.5, 115.5]])) cover(...r, 'estadio_turf');
  cover(-70, -66, 100, 105.5, 'cidade_stone');
  for (const r of minus([-76, -58.5, 105.5, 115.5], [POOL])) cover(...r, 'praia_deck', 1.5);

  const x: Range = [-92, -76], z: Range = [104, 118], h = 3.5, at = (n: number) => S + n * h, A = well('w', -82, 116.75, h, 2), B = well('e', -82, 114.25, h, 2);
  shell({
    x, z, h, bay: 4, sill: [0.5, 2.5], gone: [[A], [B]],
    floors: [{ out: 'cidade_stone', in: 'cidade_walnut', floor: 'cidade_marble' }, { out: 'centro_limewash', in: 'favela_cream', floor: 'cidade_parquet', top: 'cidade_stone' }],
    holes: [[0, 'n', -86, -83.5, 0, 2.75], [0, 'e', 108.75, 113, 0, 2.75], [1, 'e', 109, 112, 0, 2.75]],
  });
  flight('w', -82, at(0), 116.75, h, 2);
  flight('e', -82, at(1), 114.25, h, 2);
  // Hall, study, kitchen and a room that opens to the pool.
  put(wallEW(-91.75, -76.25, 108, at(0), h - 0.25, [[-85.5, -83.5, 0, 2.75]], 'cidade_walnut', 'favela_cream'), wallNS(104.25, 108, -87.5, at(0), h - 0.25, [[105.25, 106.75, 0, 2.5]], 'cidade_walnut', 'cidade_walnut'), wallNS(108.25, 117.75, -87, at(0), h - 0.25, [[110, 112, 0, 2.5]], 'favela_kitchen', 'favela_cream'));
  put(box(-90.5, -88.5, at(0), at(0) + 1, 113, 114, { all: 'cidade_walnut', top: 'cidade_marble' }), box(-83, -80, at(0), at(0) + 0.5, 109, 110, 'favela_red_cement'), box(-84, -83.1, at(0), at(0) + 0.5, 110.5, 112.5, 'favela_red_cement'), box(-82, -80.3, at(0), at(0) + 0.4, 111, 112, 'cidade_walnut'));
  find('files', 'e', -91.75, 105.5, at(0));
  find('safe', 's', 104.25, -90, at(0));
  find('fridge', 'n', 117.75, -90.5, at(0));
  find('fridge', 'n', 117.75, -89.25, at(0));
  find('drawer', 'w', -76.25, 106, at(0));
  put(wallEW(-91.75, -76.25, 109.25, at(1), h - 0.25, [[-90, -88.5, 0, 2.5], [-81, -79.5, 0, 2.5]], 'favela_turquoise', 'favela_cream'), wallNS(104.25, 109.25, -84, at(1), h - 0.25, [], 'favela_turquoise', 'favela_coral'), wallNS(109.5, 113, -87, at(1), h - 0.25, [], 'favela_cream', 'favela_cream'));
  put(box(-91, -88.75, at(1), at(1) + 0.55, 105, 107, { all: 'cidade_walnut', top: 'cidade_carpet' }), box(-79, -77, at(1), at(1) + 0.55, 105, 107, { all: 'cidade_walnut', top: 'feira_red' }));
  find('drawer', 'w', -84, 105.5, at(1));
  find('safe', 'w', -84, 107.5, at(1));
  find('drawer', 'e', -83.75, 106, at(1));
  find('locker', 'e', -91.75, 115, at(1));
  put(box(-76, -73.5, at(1) - 0.25, at(1), 108, 113, 'cidade_stone'), box(-73.75, -73.5, at(1), at(1) + 0.9, 108, 113, 'cidade_stone'), box(-76, -73.75, at(1), at(1) + 0.9, 108, 108.25, 'cidade_stone'), box(-76, -73.75, at(1), at(1) + 0.9, 112.75, 113, 'cidade_stone'));
  bulb(-84, at(0), 106, h, 8);
  bulb(-80, at(0), 112, h, 10);
  bulb(-89.5, at(0), 111, h, 6, 0.3);
  bulb(-89, at(1), 108, h, 6);
  bulb(-80, at(1), 111.5, h, 8);
  parapet([x[0], x[1], z[0], z[1]], at(2), { all: 'cidade_stone', top: 'centro_render' });
  lounger(-88, at(2), 107.5, 10); lounger(-86.5, at(2), 107.6, -5); parasol(-87.2, at(2), 106, 'praia_canvas');
  put(box(-91, -88, at(2), at(2) + 1.1, 113, 113.75, { all: 'cidade_walnut', top: 'favela_terrazzo' }));
  find('fridge', 'n', 117.75, -89, at(2));

  // The pool: deep at one end, a slope to walk out of at the other.
  put(box(POOL[0], POOL[1], -5, DEEP, POOL[2], POOL[3], { all: 'cidade_azulejo' }, { texScale: 1.5 }), { shape: 'ramp', at: [-64, DEEP, 110.5], yaw: -90, size: [7, S - DEEP, 4], tex: 'cidade_azulejo', texScale: 1.5 });
  for (const [px, pz, yaw] of [[-71, 116.6, 90], [-68, 116.5, 85], [-64, 116.7, 95], [-60.2, 108, 0]]) lounger(px, S, pz, yaw);
  parasol(-69.5, S, 117.4, 'feira_green'); parasol(-60.3, S, 110.3, 'praia_canvas');
  put(box(-63.5, -59.5, S, S + 1.1, 105.9, 106.5, { all: 'praia_deck', top: 'favela_terrazzo' }), box(-69.5, -69, DEEP, DEEP + 0.45, 108, 108.5, 'favela_red_cement'));
  find('trunk', 'w', -58.6, 117, S);
  hedge(-75.5, -72.5, 102.5, 103.5); hedge(-65, -59.5, 103, 104); hedge(-94, -93, 102, 118, 1.5); hedge(-75.5, -73, 118, 119, 1.3);
  entities.push({ ...light([-67, S + 2.4, 118.8], 14, 15, '#bfe3ff'), bare: true, dusk: true } as MapEntity, { ...light([-68, S + 3.4, 99.3], 12, 12), bare: true, dusk: true } as MapEntity);
}

// The flats ---------------------------------------------------------------------------------------------------------------------

{
  const x: Range = [-48, -30], z: Range = [102, 118], h = 3.5, at = (n: number) => S + n * h, A = well('w', -37, 116.75, h, 2), B = well('e', -37, 114.25, h, 2);
  const floor = { out: 'cidade_pastilha', in: 'favela_cream' };
  shell({
    x, z, h, bay: 4, sill: [0.75, 2.5], gone: [[A], [B], []],
    floors: [{ ...floor, in: 'cidade_walnut', floor: 'cidade_marble' }, { ...floor, floor: 'cidade_parquet' }, { ...floor, in: 'centro_limewash', floor: 'cidade_carpet', top: 'favela_concrete' }],
    holes: [[0, 'n', -41, -37, 0, 3], [0, 'e', 108, 110, 0, 2.5], [0, 'w', 112, 113.5, 0, 2.5], [0, 's', -44, -42.5, 0, 2.5], [1, 'n', -41.5, -36.5, 0, 2.75], [2, 'n', -41.5, -36.5, 0, 2.75], [2, 'e', 108, 109.5, 0, 2.5]],
  });
  // The floors above are shut.
  put(box(x[0], x[1], at(3), at(3) + 18, z[0], z[1], { all: 'cidade_precast', nz: 'centro_glass', pz: 'centro_glass', top: 'favela_concrete' }, { texScale: 6 }));
  for (let i = 1; i < 6; i++) put(box(x[0] - 0.2, x[1] + 0.2, at(3) + i * 3 - 0.2, at(3) + i * 3, z[0] - 0.9, z[0], 'cidade_pastilha'));
  flight('w', -37, at(0), 116.75, h, 2);
  flight('e', -37, at(1), 114.25, h, 2);
  // Lobby: the porter's desk, columns and a plant that outlived everybody.
  for (const px of [-44, -34]) put({ shape: 'cylinder', at: [px, at(0), 106.5], size: [0.8, h - 0.25, 0.8], sides: 8, tex: 'cidade_marble' });
  put(box(-46.5, -43, at(0), at(0) + 1.1, 109.5, 110.2, { all: 'cidade_walnut', top: 'cidade_marble' }), box(-32.5, -31, at(0), at(0) + 0.5, 103.5, 106, 'favela_blue'), box(-31, -30.3, at(0), at(0) + 1.2, 111, 111.7, HEDGE));
  find('files', 'e', -47.75, 111, at(0));
  find('locker', 'n', 117.75, -46, at(0));
  for (const n of [1, 2]) {
    const y = at(n), tint = n === 1 ? 'favela_turquoise' : 'favela_coral';
    put(wallEW(-47.75, -30.25, 110.5, y, h - 0.25, [[-45, -43.5, 0, 2.5], [-38.75, -37.25, 0, 2.5], ...(n === 1 ? [[-33, -31.5, 0, 2.5] as [number, number, number, number]] : [])], tint, 'favela_cream'));
    put(wallNS(102.25, 110.5, -42.5, y, h - 0.25, n === 1 ? [] : [[104, 106, 0, 2.5]], tint, 'favela_cream'), wallNS(102.25, 110.5, -35.5, y, h - 0.25, n === 1 ? [] : [[107.5, 109.5, 0, 2.5]], 'favela_cream', tint));
    put(box(-47.5, -45.5, y, y + 0.55, 104, 106, { all: 'cidade_walnut', top: n === 1 ? 'praia_canvas' : 'cidade_carpet' }), box(-41.5, -39, y, y + 0.5, 107.5, 108.5, 'favela_red_cement'), box(-33.5, -31.5, y, y + 0.75, 104, 105, { all: 'cidade_walnut' }));
    // Balconies towards the street.
    put(box(-42.5, -35.5, y - 0.25, y, 100.5, 102, 'centro_render'), box(-42.5, -35.5, y, y + 0.9, 100.5, 100.75, 'cidade_pastilha'), box(-42.5, -42.25, y, y + 0.9, 100.75, 102, 'cidade_pastilha'), box(-35.75, -35.5, y, y + 0.9, 100.75, 102, 'cidade_pastilha'));
    find('drawer', 'e', -47.75, 108, y);
    find(n === 1 ? 'drawer' : 'safe', 'w', -42.5, 109.3, y);
    find(n === 1 ? 'fridge' : 'files', 'w', -30.25, 106.5, y);
    bulb(-45, y, 106.5, h, 6, n === 2 ? 0.3 : undefined);
    bulb(-39, y, 105, h, 7);
    bulb(-32.5, y, 108, h, 5);
    bulb(-43, y, 113, h, 6);
  }
  bulb(-39, at(0), 106, h, 11);
  bulb(-43, at(0), 113.5, h, 6, 0.25);
  // A plank to the gallery's roof, for whoever lived up here last.
  put(box(-30, -25.5, at(2) - 0.1, at(2), 108.25, 109.25, 'plywood'));
  hedge(-47.5, -42.5, 100.25, 101.25, 0.9); hedge(-35.5, -30.5, 100.25, 101.25, 0.9);
}

// The gallery: one tall white room with a skylight somebody broke ------------------------------------------------------------------------

{
  const x: Range = [-26, -10], z: Range = [102, 117], h = 6, top = S + h, white = 'centro_render', light1: Rect = [-20, -16, 108, 112];
  shell({
    x, z, h, bay: 0, gone: [[light1]], floors: [{ out: 'cidade_precast', in: white, floor: 'cidade_marble', top: 'centro_gravel' }],
    holes: [[0, 'n', -20, -16, 0, 3.5], [0, 'n', -25, -21.5, 0.5, 4], [0, 'n', -14.5, -11, 0.5, 4], [0, 'e', 110, 112.5, 0, 3], [0, 's', -24.5, -23]],
  });
  for (const [p, q, r, s] of [[-20.25, -15.75, 107.75, 108], [-20.25, -15.75, 112, 112.25], [-20.25, -20, 108, 112], [-16, -15.75, 108, 112]]) put(box(p, q, top, top + 0.5, r, s, 'cidade_steel'));
  // Walls that stand free, with pictures on them.
  for (const [px, pz, ns] of [[-22.5, 107, 1], [-13.5, 107.5, 1], [-18, 114.25, 0]] as const) {
    put(ns ? box(px - 0.15, px + 0.15, S, S + 3, pz - 2, pz + 2, white) : box(px - 2.5, px + 2.5, S, S + 3, pz - 0.15, pz + 0.15, white));
    for (const side of [-1, 1]) put({ ...(ns ? box(px + side * 0.17 - 0.02, px + side * 0.17 + 0.02, S + 1, S + 2.4, pz - 0.7, pz + 0.7, 'favela_pictures') : box(px - 0.7, px + 0.7, S + 1, S + 2.4, pz + side * 0.17 - 0.02, pz + side * 0.17 + 0.02, 'favela_pictures')), collide: false, texScale: 1.4 });
  }
  // Statues, one of them on the floor.
  for (const [px, pz, tex] of [[-18, 105.5, 'cidade_marble'], [-24.5, 113, 'porto_gold'], [-11.5, 104, 'cidade_steel']] as const) put(box(px - 0.4, px + 0.4, S, S + 0.9, pz - 0.4, pz + 0.4, 'cidade_stone'), { shape: 'cylinder', at: [px, S + 0.9, pz], size: [0.6, 1.5, 0.6], sides: 6, taper: 0.4, tex, texScale: 1 }, { shape: 'cylinder', at: [px, S + 2.4, pz], yaw: 20, size: [0.45, 0.45, 0.45], sides: 7, tex, texScale: 1 });
  put({ shape: 'box', at: [-18.6, S, 110.5], yaw: 30, size: [1.9, 0.5, 0.5], tex: 'cidade_marble' });
  put(woodCrate(-11.3, S, 115.8, 10, 1.25), woodCrate(-12.8, S, 116, 30, 1));
  find('cargo', 'n', 116.75, -15.5, S);
  find('cargo', 'n', 116.75, -21, S);
  find('till', 'w', -10.25, 106.5, S);
  find('safe', 'e', -25.75, 115, S);
  bulb(-23.5, S, 105, h, 12);
  bulb(-12.5, S, 109.8, h, 12, 0.15);
  entities.push({ ...light([-18, S + 5, 110], 12, 12, '#c8d4ff'), bare: true } as MapEntity);
}

// The bank -----------------------------------------------------------------------------------------------------------------------------

{
  const x: Range = [12, 30], z: Range = [102, 118], h = 4.5, stone = 'cidade_stone';
  shell({
    x, z, h, bay: 0, floors: [{ out: stone, in: 'cidade_walnut', floor: 'cidade_marble', top: 'favela_concrete' }],
    holes: [[0, 'n', 19, 23, 0, 3.25], [0, 'n', 13.5, 16.5, 1, 3], [0, 'n', 25.5, 28.5, 1, 3], [0, 'w', 105, 108, 1, 3], [0, 'w', 114.5, 116, 0, 2.5], [0, 'e', 106, 107.5, 0, 2.5]],
  });
  put(box(x[0], x[1], S + h, S + h + 12, z[0], z[1], { all: stone, nz: 'centro_glass', pz: 'centro_glass', top: 'favela_concrete' }, { texScale: 6 }), box(x[0] - 0.3, x[1] + 0.3, S + h - 0.1, S + h + 0.4, z[0] - 0.3, z[1] + 0.3, 'centro_limewash'));
  for (const px of [17.5, 24.5]) put({ shape: 'cylinder', at: [px, S, 100.9], size: [0.9, h, 0.9], sides: 10, tex: stone });
  put(box(16.5, 25.5, S + h, S + h + 0.4, 100.2, 102, 'centro_limewash'));
  sign('n', 102, 14, S + 3.2, 1.25, 'centro_banco');
  sign('n', 102, 28, S + 3.2, 1.25, 'centro_banco');
  // The hall with its counters, offices on one side, the vault at the back with its door blown off.
  put(box(14, 19, S, S + 1.1, 109, 109.7, { all: 'cidade_walnut', top: 'cidade_marble' }), box(20.5, 24, S, S + 1.1, 109, 109.7, { all: 'cidade_walnut', top: 'cidade_marble' }));
  put(wallNS(102.25, 112, 25, S, h - 0.25, [[104, 105.5, 0, 2.5]], 'cidade_walnut', 'favela_cream'));
  put({ ...wallEW(12.25, 29.75, 112, S, h - 0.25, [[22, 24.5, 0, 2.75], [14, 15.5, 0, 2.5]], 'cidade_walnut', 'lab_panel'), texScale: 2 }, { ...wallNS(112.25, 117.75, 18, S, h - 0.25, [], 'favela_cream', 'lab_panel'), texScale: 2 });
  put({ shape: 'box', at: [20.6, S, 111.3], yaw: 24, size: [2.25, 2.25, 0.3], tex: { all: 'favela_tin', pz: 'door_safe', nz: 'door_safe' }, texScale: 2.25 }, box(22, 25, S, S + 0.8, 114.75, 115.5, 'cidade_steel'));
  for (const [dir, line, along] of [['n', 117.75, 20], ['n', 117.75, 21.5], ['n', 117.75, 24], ['w', 29.75, 114.5], ['w', 29.75, 116]] as const) find('vault', dir, line, along, S);
  find('safe', 'n', 117.75, 26.5, S);
  find('till', 's', 109.7, 15.5, S);
  find('till', 's', 109.7, 22, S);
  find('files', 'w', 29.75, 103.5, S);
  find('files', 'w', 29.75, 110, S);
  find('locker', 'e', 12.25, 117, S);
  bulb(21, S, 105, h, 11);
  bulb(17, S, 110.8, h, 6, 0.3);
  bulb(27.5, S, 107, h, 6);
  bulb(24, S, 116.5, h, 9);
  bulb(15, S, 115, h, 5);
  // What the Militia put in front of it.
  prefab('sandbags', 16.5, S, 99, 0);
  prefab('sandbags', 26, S, 99, 0);
  put(crate(28.8, S, 100.8, 15), box(10.3, 10.8, S, S + 1, 101.5, 104.5, 'concrete_stripe'));
}

// The clinic ------------------------------------------------------------------------------------------------------------------------------

{
  const x: Range = [34, 48], z: Range = [102, 116], h = 3.5, U = S + h, A = well('n', 46.75, 110, h), B = well('s', 44.5, 110, h);
  const floor = { out: 'centro_render', in: 'tile_white', floor: 'floor_tile' };
  shell({
    x, z, h, bay: 3.5, sill: [1, 2.5], gone: [[A], [B]], floors: [floor, { ...floor, top: 'centro_gravel' }],
    holes: [[0, 'n', 39.5, 42.5, 0, 2.75], [0, 'w', 112, 113.5, 0, 2.5], [0, 's', 44, 45.5, 0, 2.5]],
  });
  flight('n', 46.75, S, 110, h);
  flight('s', 44.5, U, 110, h);
  put(box(38.5, 43.5, S + 2.9, S + 3.15, 100.25, 102, 'cidade_steel'));
  sign('n', 102, 41, S + 3.3, 1.75, 'vila_farmacia');
  put(box(40, 43, S, S + 1.1, 107, 107.6, { all: 'tile_white', top: 'favela_terrazzo' }), box(34.5, 35, S, S + 0.5, 103, 106, 'favela_blue'));
  put(wallEW(34.25, 43.5, 109, S, h - 0.25, [[41.5, 43, 0, 2.5]], 'tile_white', 'tile_subway'), wallNS(109.25, 115.75, 39, S, h - 0.25, [[111, 112.5, 0, 2.5]], 'tile_subway', 'tile_white'));
  put(wallNS(102.25, 115.75, 43, U, h - 0.25, [[103, 104.5, 0, 2.5], [113, 114.5, 0, 2.5]], 'tile_white', 'tile_subway'), wallEW(34.25, 43, 108.5, U, h - 0.25, [[37, 38.5, 0, 2.5]], 'tile_white', 'tile_white'));
  // Beds and what hangs beside them.
  for (const [px, y, pz] of [[36, S, 114.3], [36, S, 111.3], [36, U, 104], [39, U, 104], [36, U, 113], [39.5, U, 113]]) put(box(px - 0.5, px + 0.5, y + 0.45, y + 0.65, pz - 1, pz + 1, { all: 'favela_tin', top: 'favela_ceiling' }), ...[-0.9, 0.8].map((dz) => box(px - 0.45, px + 0.45, y, y + 0.45, pz + dz, pz + dz + 0.1, 'cidade_steel')));
  find('fridge', 'n', 115.75, 40.5, S);
  find('locker', 'n', 115.75, 42, S);
  find('drawer', 'e', 34.25, 112.8, S);
  find('till', 's', 107.6, 41, S);
  find('fridge', 'e', 34.25, 106.5, U);
  find('locker', 'w', 43, 106.5, U);
  find('files', 'w', 43, 110.5, U);
  find('drawer', 's', 108.75, 41, U);
  bulb(41, S, 104.5, h, 9);
  bulb(41, S, 113, h, 6, 0.35);
  bulb(36.5, S, 111, h, 5);
  bulb(38, U, 105, h, 7);
  bulb(38.5, U, 112, h, 7, 0.2);
  parapet([x[0], x[1], z[0], z[1]], U + h, { all: 'centro_render', top: 'centro_limewash' });
  put(box(37, 40, U + h, U + h + 1.2, 105, 107, { all: 'aero_louvre', top: 'favela_tin' }, { texScale: 1 }), box(37, 39, U + h, U + h + 1.2, 110.5, 112, { all: 'aero_louvre', top: 'favela_tin' }, { texScale: 1 }));
  find('locker', 's', 112, 38, U + h);
  // The ambulance entrance, between the clinic and the bank.
  prefab('kombi', 32.8, S, 109, 92);
  hedge(34.5, 38, 100.5, 101.5, 0.9);
}

// The tennis club ----------------------------------------------------------------------------------------------------------------------------

{
  const c: Rect = [60, 77, 102, 117], mid = (c[0] + c[1]) / 2, cz = (c[2] + c[3]) / 2, bars = { blocksShots: false, texScale: 2 };
  cover(...c, 'aero_epoxy');
  const line = (p: number, q: number, r: number, s: number) => put(box(p, q, S, S + 0.03, r, s, 'favela_ceiling', { collide: false }));
  for (const z of [cz - 4, cz + 4]) line(c[0] + 2, c[1] - 2, z - 0.05, z + 0.05);
  for (const x of [c[0] + 2, mid - 4, mid + 4, c[1] - 2]) line(x - 0.05, x + 0.05, cz - 4, cz + 4);
  line(mid - 4, mid + 4, cz - 0.05, cz + 0.05);
  put(box(mid - 0.02, mid + 0.02, S, S + 0.95, cz - 5, cz + 1.5, WIRE, bars), box(mid - 0.06, mid + 0.06, S, S + 1.05, cz - 5.1, cz - 5, 'cidade_steel'), box(mid - 0.06, mid + 0.06, S, S + 1.05, cz + 5, cz + 5.1, 'cidade_steel'));
  // The fence stops bodies, not bullets. It is open at two corners, and torn in the west.
  const fence = (x0: number, x1: number, z0: number, z1: number) => put(box(x0, x1, S, S + 3, z0, z1, WIRE, bars));
  fence(c[0], 72, c[2], c[2] + 0.06); fence(74.5, c[1], c[2], c[2] + 0.06); fence(c[0], c[0] + 0.06, c[2], 107.5); fence(c[0], c[0] + 0.06, 110, c[3]); fence(c[0] + 2.5, c[1], c[3], c[3] + 0.06); fence(c[1], c[1] + 0.06, c[2], 104); fence(c[1], c[1] + 0.06, 106, c[3]);
  for (const x of [c[0], 66, 72, c[1]]) for (const z of [c[2], c[3]]) put(box(x - 0.05, x + 0.1, S, S + 3.1, z - 0.05, z + 0.1, 'cidade_steel'));
  // The umpire's chair and what the players hid behind.
  put(box(mid - 0.4, mid + 0.4, S, S + 1.8, cz + 5.4, cz + 6.2, 'praia_timber'), woodCrate(64, S, 113.6, 20, 1.25), box(71, 73, S, S + 1, 104.5, 105, 'praia_deck'), box(62.5, 64.5, S, S + 1, 105.5, 106, 'praia_deck'));

  const x: Range = [79, 86], z: Range = [102, 118], h = 3.5;
  shell({ x, z, h, bay: 0, floors: [{ out: 'cidade_precast', in: 'cidade_walnut', floor: 'cidade_hex', top: 'praia_deck' }], holes: [[0, 'w', 104, 106, 0, 2.75], [0, 'w', 108, 112, 0.75, 2.75], [0, 'n', 81, 84, 0.75, 2.75], [0, 's', 80, 81.5]] });
  put(wallEW(79.25, 85.75, 113, S, h - 0.25, [[81.5, 83, 0, 2.5]], 'cidade_walnut', 'favela_bath'));
  put(box(82.5, 83.1, S, S + 1.1, 105, 110, { all: 'cidade_walnut', top: 'favela_terrazzo' }));
  find('fridge', 'w', 85.75, 106, S);
  find('till', 'w', 85.75, 108.5, S);
  find('locker', 'w', 85.75, 114.5, S);
  find('locker', 'w', 85.75, 115.75, S);
  find('locker', 'n', 117.75, 84, S);
  bulb(81.5, S, 107.5, h, 8);
  bulb(82, S, 115.5, h, 6, 0.3);
  put(box(79, 79.25, S + h, S + h + 1, 102, 118, 'cidade_precast'), crate(78.1, S, 113.5, 5), crate(78.05, S + 1, 113.55, 20));
  entities.push({ ...light([mid, S + 6, c[3] + 0.9], 26, 20, '#e6ecd8', 0.12), bare: true, dusk: true } as MapEntity);
  put(box(mid - 0.08, mid + 0.08, S, S + 6.2, c[3] + 1, c[3] + 1.16, 'cidade_steel'));
  hedge(60, 71, 100.5, 101.3, 1); hedge(58.4, 59.2, 111, 118, 1.2);
}

// The street ----------------------------------------------------------------------------------------------------------------------------------

/** Palms in beds along the kerb. */
export const gardenPalms: PalmDef[] = [-90, -74.5, -62, -48.8, -33, -21.5, -12, 11.2, 32, 45.5, 60, 72, 84].map((x, i) => {
  put(box(x - 0.6, x + 0.6, S, S + 0.25, FRONT + 0.2, FRONT + 1.4, { all: 'cidade_stone', top: 'mata_earth' }));
  return { at: [x, S + 0.2, FRONT + 0.8], yaw: i * 71, scale: 0.85 + ((i * 3) % 5) * 0.05 };
});
gardenPalms.push({ at: [-74, S - 0.05, 104.2], yaw: 20, scale: 0.8 }, { at: [-60, S - 0.05, 118.6], yaw: 140, scale: 0.9 });
for (const [x, z, yaw] of [[-54.5, 104, 85], [-52.3, 114, 96], [53, 103, 265], [55.2, 113.5, 88], [6.5, 108, 92]]) prefab('wreck', x, G, z, yaw);
for (const [x, power, flicker] of [[-80, 20, 0], [-51, 22, 0], [-28, 20, 0.15], [21, 22, 0], [49, 20, 0], [66, 20, 0]]) {
  put(box(x - 0.06, x + 0.06, S, S + 4, FRONT + 0.5, FRONT + 0.62, 'cidade_steel'));
  entities.push({ ...light([x, S + 4.2, FRONT + 0.56], power, 16, '#ffd9a0', flicker || undefined), bare: true, dusk: true } as MapEntity);
}

// Who is here -----------------------------------------------------------------------------------------------------------------------------------

foe('militia', 19.2, S, 100.3, 0);
foe('militia', 21, S, 100.5, 0);
foe('militia', 22.9, S, 100.3, 0);
foe('militia', 21, S, 106.5, 0);

// The gallery and clinic are clear of sleepers. The villa, flats and clubhouse shelter groups.
addSleepers(entities, [-79.5, G, 96], [[-81, S, 110.5, 90], [-79, S, 106, 180], [-89, S, 112, 0]]);
addSleepers(entities, [-38.5, S, 99.5], [[-40, S, 108, 0], [-43, S, 113, 90], [-34, S, 111, 180]]);
addSleepers(entities, [80.5, S, 118.8], [[82, S, 111, 90], [83.5, S, 115, 180]]);
entities.push({ type: 'enemy_spawn', enemy: 'sprinter', at: [-33, S + 3.5, 113], yaw: 90, still: true });
foe('scavenger', -14, S, 105, 180);
foe('scavenger', 38, S + 3.5, 110.5, 180);

supply('medkit', -89, S, 115.5);
supply('rifle_ammo', -78, S + 7, 106);
supply('pistol_ammo', -33, S + 3.5, 106.5);
supply('plate', -45, S + 7, 103);
supply('plate', 16, S, 115.5);
supply('medkit', 41.5, S, 110.5);
supply('medkit', 35.5, S + 3.5, 109.8);
supply('pistol_ammo', 81, S, 116.5);

// From both ends of the main street, as far from the ramp as the town allows.
entities.push({ type: 'player_start', at: [-89, G, 94], yaw: 270 }, { type: 'player_start', at: [82, G, 95], yaw: 90 });

export { blocks as jardinsBlocks, entities as jardinsEntities };
