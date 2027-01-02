import type { MapEntity, TexSet } from '../../world/mapFormat';
import { minus, type Range, type Rect } from './city';
import { box, crate, flight as stairway, light, stairs, wallEW, wallNS, woodCrate } from './kit';
import type { Beach } from './praia';

/**
 * The eastern stretch of the beach, x 90 to 220, below the airport (aeroporto.ts). From west to east:
 *
 *    90  the last of the sand
 *   122  the fishing harbour: a quay level with the promenade, a basin to wade in between two moles, a fish market, containers.
 *        Inland a warehouse, the customs house and fuel tanks
 *   207  a rock with the lighthouse, where the beach ends
 */
export const EAST_STREETS: Range[] = [[104, 112], [158, 166]];
/** The quay with both moles, its edge towards the basin, and how far south the moles reach. */
export const HARBOUR = { x: [122, 207] as Range, edge: 199, end: 222, rock: 205 };

export function east(b: Beach) {
  const { S, G, BASE, SAND, FRONT, NORTH, STRAND, sea, put, find, foe, supply, entities, shell, well, flight, bulb, pillar, flats, thing, sleepers } = b;
  const { x: [W, E], edge, end, rock } = HARBOUR, FLOOR = S - 3;
  const paved: TexSet = { all: 'praia_granite', top: 'centro_setts' }, steel = 'cidade_steel';

  // The city's front ----------------------------------------------------------------------------------------------------------
  flats(90, 104, 10, 'cidade_azulejo', undefined, 'praia_canvas');

  // The warehouse: one tall hall, with an office on a gallery at the back.
  {
    const x: Range = [112, 146], z: Range = [122, FRONT], h = 6, up = S + 3;
    put(box(x[0], x[1], S, S + h, NORTH, z[0], 'favela_brick'));
    shell({
      x, z, h, bay: 5, sill: [3.5, 5], floors: [{ out: 'favela_brick', in: 'centro_render', floor: 'aero_epoxy', top: 'favela_tin' }],
      holes: [[0, 's', 118, 123, 0, 4], [0, 's', 135, 140, 0, 4], [0, 'w', 130, 133, 0, 3]],
    });
    for (const px of [120.5, 129, 137.5]) for (const pz of [130, 137.5]) put(box(px - 0.2, px + 0.2, S, S + h - 0.25, pz - 0.2, pz + 0.2, steel));
    put(box(136, 145.75, up - 0.25, up, 122.25, 130, { all: steel, top: 'cidade_plate' }, { texScale: 1 }), ...stairway('n', 138.75, 131.5, 2, 3, S));
    put(box(140, 145.75, up, up + 1, 129.85, 130, steel, { texScale: 1 }), box(136, 137.5, up, up + 1, 129.85, 130, steel, { texScale: 1 }), box(136, 136.15, up, up + 1, 122.25, 129.85, steel, { texScale: 1 }));
    b.container(116, S, 125, 0, 'porto_blue');
    b.container(116.4, S + 2.5, 125, 2, 'porto_red');
    b.container(126, S, 133.8, 90, 'porto_gold');
    for (const [px, pz, yaw] of [[132, 125, 8], [133.2, 125.2, 40], [132.5, 126.3, 15], [142.5, 139, 5], [143.6, 139.2, 30], [116, 139.5, 12]]) put(woodCrate(px, S, pz, yaw, 1.25));
    put(woodCrate(132.7, S + 1.25, 125.5, 25, 1.25), crate(121.5, S, 128.5, 10), crate(131, S, 139, 25), crate(131, S + 1, 139, 40), box(143.75, 144.5, up, up + 0.8, 124, 127, 'favela_boards'));
    find('cargo', 's', 122.25, 129, S);
    find('cargo', 'w', 145.75, 134, S);
    find('toolbox', 'e', 112.25, 128, S);
    find('safe', 's', 122.25, 138, up);
    find('files', 's', 122.25, 140, up);
    find('locker', 'w', 145.75, 128, up);
    bulb(125, S, 137, h, 20);
    bulb(119, S, 129, h, 14, 0.3);
    bulb(141, S, 138, h, 16);
    bulb(140.5, up, 126, 3, 8);
  }
  b.tower([146, 158, NORTH, FRONT], 3, 'centro_sobrado', 's');

  // The customs house.
  {
    const x: Range = [166, 184], z: Range = [128, FRONT], h = 3.5, up = S + h, A = well('w', 176, 129.5, h, 2);
    put(box(x[0], x[1], S, S + 2 * h, NORTH, z[0], 'cidade_stone'));
    shell({
      x, z, h, bay: 4, sill: [0.75, 2.5], gone: [[A]], holes: [[0, 's', 173.5, 176.5, 0, 2.75], [0, 'e', 137, 139]],
      floors: [{ out: 'cidade_stone', in: 'cidade_walnut', floor: 'cidade_marble' }, { out: 'cidade_stone', in: 'favela_cream', floor: 'cidade_carpet', top: 'favela_concrete' }],
    });
    put(box(x[0] - 0.2, x[1] + 0.2, S + 2 * h, S + 2 * h + 0.6, z[0], FRONT + 0.2, 'centro_limewash'));
    flight('w', 176, S, 129.5, h, 2);
    put(box(170, 180, S, S + 1.1, 135, 135.7, { all: 'cidade_walnut', top: 'cidade_marble' }), box(167, 167.8, S, S + 0.5, 138, 142, 'favela_red_cement'));
    put(wallNS(131, 143.75, 175, up, h - 0.25, [[132, 133.5, 0, 2.5], [140, 141.5, 0, 2.5]], 'favela_cream', 'favela_turquoise'), wallEW(166.25, 175, 136.5, up, h - 0.25, [[170, 171.5, 0, 2.5]], 'favela_cream', 'favela_turquoise'));
    put(box(174.25, 178, up, up + 1, 130.5, 130.75, 'cidade_walnut'), box(177.75, 178, up, up + 1, 128.25, 130.5, 'cidade_walnut'));
    for (const [px, pz] of [[169, 140.5], [172.5, 140.5], [180, 135], [180, 140.5]]) put(box(px - 0.9, px + 0.9, up, up + 0.75, pz - 0.4, pz + 0.4, { all: 'favela_boards', top: 'cidade_walnut' }));
    find('files', 's', 128.25, 170, S);
    find('locker', 'w', 183.75, 133, S);
    find('files', 'e', 166.25, 139, up);
    find('drawer', 'w', 183.75, 138, up);
    find('safe', 'n', 143.7, 178.5, up);
    find('locker', 'e', 166.25, 133, up);
    bulb(175, S, 138.5, h, 18);
    bulb(170.5, up, 140, h, 6, 0.3);
    bulb(180, up, 137, h, 8);
  }

  // Fuel for the boats, behind wire.
  {
    const wire = { all: 'chainlink_fence', top: '', bottom: '' }, thin = { blocksShots: false, texScale: 2 };
    put(box(184, 220, S, S + 6, NORTH, 120.5, 'centro_shuttering'));
    for (const x of [190.5, 201.5]) {
      put({ shape: 'cylinder', at: [x, S, 129], size: [9, 7, 9], sides: 16, tex: { all: 'aero_fuel', top: 'praia_rust' } }, box(x - 4.5, x + 4.5, S, S + 0.75, 135.2, 135.45, 'centro_shuttering'));
      put(box(x + 1.5, x + 1.75, S + 0.5, S + 0.75, 133, 140, 'praia_rust'));
    }
    for (const [p, q] of [[184, 193], [197, 212]]) {
      put(box(p, q, S, S + 3, 142.97, 143.03, wire, thin));
      for (let x = p; x <= q; x += 3) put(box(x - 0.05, x + 0.05, S, S + 3.1, 142.95, 143.05, steel));
    }
    put(box(193.6, 194.4, S, S + 1.4, 139.6, 140.4, 'porto_red'), box(201.8, 202.6, S, S + 1.4, 139.6, 140.4, 'porto_red'));
    find('toolbox', 's', 120.5, 196, S);
    find('cargo', 's', 120.5, 207, S);
    entities.push(light([196, S + 4.6, 120.8], 22, 16, '#ffc27a', 0.15));
  }

  // Avenue and side streets --------------------------------------------------------------------------------------------------------
  for (const [x, z, yaw] of [[98, 152, 20], [118, 158, 178], [133, 151.5, -12], [153, 158.3, 165], [172, 152, 6], [190, 157.5, 185], [205, 151.5, 30], [108, 136, 92], [161, 137, 84]] as const) thing('wreck', x, z, yaw);
  thing('bus', 143, 154.5, 162);
  thing('kombi', 180, 151, 3);
  for (const [x, z, long] of [[92, 156, 1], [126, 154, 1], [163, 155, 1], [198, 154, 1], [112, 150, 0]]) put(box(x, x + (long ? 0.5 : 3), G, G + 1, z, z + (long ? 3 : 0.5), 'concrete_stripe'));
  put(woodCrate(131, S, 146.3, 12, 1.25), crate(132.3, S, 146.1, 30), woodCrate(186, S, 146.3, 20));

  // Promenade, and the last of the sand ---------------------------------------------------------------------------------------------------
  b.kiosk(101, 'praia_canvas', 'porto_blue', 'till');
  b.kiosk(170, 'praia_sheet', 'porto_red', 'fridge');
  for (const x of [91, 117, 145, 187]) b.bench(x, 168.6);
  for (const x of [95, 108, 121, 136, 152, 180, 202]) b.palm(x, 164.25, true);
  for (const [x, on, flicker] of [[112, [26, 22], 0], [138, [26, 0], 0.15], [162, [26, 24], 0], [190, [26, 24], 0], [212, null, 0]] as [number, Range | null, number][]) b.lamppost(x, 162.8, on, flicker || undefined);
  for (const x of [100, 129, 175]) entities.push({ ...light([x, S + 4.75, 147], 20, 15), dusk: true } as MapEntity);
  for (const [x, z, w, d, h, yaw] of [[97, 180, 11, 6, 1, 15], [112, 183, 10, 7, 0.9, 70]] as const) b.dune(x, z, w, d, h, yaw);
  for (const [x, z, yaw, tex, long] of [[104, 186, 80, 'porto_blue', 6], [109, 188, 96, 'porto_red', 5.5], [115.5, 176, 60, 'porto_gold', 6]] as const) b.boat(x, z, yaw, tex, long);
  b.bathers([[93, 176], [98, 187], [102, 178], [107, 180], [94, 184]]);
  // Nets hung up to dry.
  for (const z of [180, 184]) {
    for (const x of [116.5, 120.5]) put(box(x - 0.06, x + 0.06, SAND - 0.1, SAND + 1.9, z - 0.06, z + 0.06, 'praia_timber'));
    put(box(116.5, 120.5, SAND + 0.5, SAND + 1.8, z - 0.01, z + 0.01, { all: 'chainlink_fence', top: '', bottom: '' }, { collide: false, texScale: 1 }), box(116.5, 120.5, SAND + 1.8, SAND + 1.88, z - 0.04, z + 0.04, 'praia_timber'));
  }

  // Harbour ------------------------------------------------------------------------------------------------------------------------------------
  const slip: Rect = [131, 137, 190, edge], landing: Rect = [195, 197, 196, edge], quay: Rect = [W, E, STRAND, edge];
  for (const [x0, x1, z0, z1] of minus(quay, [slip, landing])) put(box(x0, x1, BASE, S, z0, z1, paved, { ground: true }));
  const mole = 6;
  put(
    // The basin's floor is as deep as anybody can wade. The slip and the steps lead out of it.
    box(W, E, BASE, FLOOR, edge - 9, end + 4, { all: 'praia_algae', top: 'praia_wet' }, { ground: true }),
    { shape: 'ramp', at: [134, FLOOR, 194.5], size: [6, 3, 9], tex: { all: 'praia_granite', top: 'centro_render' }, ground: true },
    stairs('n', 196, 197.5, 2, 3, { all: 'praia_granite', top: 'centro_setts', pz: 'centro_shuttering' }, FLOOR),
    box(W, W + mole, BASE, S, edge, end, paved, { ground: true }), box(E - mole, E, BASE, S, edge, end, paved, { ground: true }),
  );
  // Weed as high as the tide, and tyres where the boats lie.
  put(box(W + mole, 131, FLOOR, -4.6, edge, edge + 0.03, 'praia_algae', { collide: false }), box(137, 195, FLOOR, -4.6, edge, edge + 0.03, 'praia_algae', { collide: false }));
  for (let x = 141; x < 194; x += 4.5) put(box(x, x + 0.8, S - 1.1, S - 0.3, edge, edge + 0.15, 'ceiling', { collide: false }));
  for (const x of [129.5, 144, 158, 172, 186]) pillar(x, S, edge - 0.7, 0.45, 0.6, 'praia_rust');
  for (const [x, z] of [[W + mole - 0.7, 206], [W + mole - 0.7, 215], [E - mole + 0.7, 207], [E - mole + 0.7, 214]]) pillar(x, S, z, 0.45, 0.6, 'praia_rust');
  b.trawler(152, 201.75, 180);
  b.trawler(180, 202, 180);
  for (const [x, z, yaw, tex, long] of [[131.5, 205, 88, 'porto_red', 6], [140, 211, 60, 'porto_gold', 6.5], [159, 212, 20, 'porto_blue', 7], [190, 210, 100, 'porto_red', 6], [134.4, 193, 92, 'porto_blue', 5.5]] as const) b.boat(x, z, yaw, tex, long, z < edge ? S - 1.4 : -5.5);
  // The rescue boat comes through the middle of the breakwater and noses up between the trawlers.
  entities.push({ type: 'extraction', at: [168, FLOOR, 202], size: [7, 4, 8], name: 'Harbour quay', boat: [168, sea.y, 203.75] });
  // Breakwaters outside, with a gap for the boats.
  for (const [x, z, w, h, d, yaw] of [[126, 227, 8, 5, 6, 10], [133, 229, 7, 4.4, 6, 50], [140, 228, 8, 4.8, 6, 80], [147, 230, 6, 3.8, 5, 20], [184, 230, 6, 3.8, 5, 60], [191, 228, 8, 5, 6, 30], [198, 229, 7, 4.6, 6, 0], [206, 228, 9, 5.4, 7, 45], [118.5, 210, 5, 3, 4.5, 25], [118, 216, 6, 3.6, 5, 70]] as const) {
    b.boulder(x, z, -7, w, h, d, yaw);
  }

  // The fish market: a roof on posts, tiled counters below.
  {
    const [x0, x1, z0, z1] = [142, 164, 175, 187] as Rect, top = S + 4;
    put(box(x0, x1, S, S + 0.02, z0, z1, 'tile_subway_floor', { collide: false }));
    for (let x = x0 + 0.5; x < x1; x += 7) for (const z of [z0 + 0.5, z1 - 0.5]) put(box(x - 0.15, x + 0.15, S, top, z - 0.15, z + 0.15, steel));
    const mid = (x0 + x1) / 2, half = (z1 - z0) / 2 + 0.75;
    put({ shape: 'ramp', at: [mid, top, z1 + 0.75 - half / 2], size: [x1 - x0 + 1.5, 1.75, half], tex: 'praia_sheet' }, { shape: 'ramp', at: [mid, top, z0 - 0.75 + half / 2], yaw: 180, size: [x1 - x0 + 1.5, 1.75, half], tex: 'praia_sheet' });
    for (const [a, c] of [[144, 149], [151, 156], [158, 162]]) for (const z of [178, 183.2]) put(box(a, c, S, S + 1, z, z + 0.9, { all: 'tile_white', top: steel }, { texScale: 1.5 }));
    find('fridge', 'e', 142.4, 181, S);
    find('fridge', 'w', 163.6, 180, S);
    find('till', 'n', 182, 153.5, S);
    entities.push(...[[147, 0], [159, 0.25]].map(([x, flicker]) => ({ ...light([x, top - 0.35, 181], 16, 14, '#ffe0ae', flicker || undefined), bare: true }) as MapEntity));
  }
  // The ice house beside the slip.
  {
    const [x0, x1, z0, z1] = [124, 130, 173, 180] as Rect, h = 3;
    put(
      wallEW(x0, x1, z0, S, h - 0.25, [], 'centro_limewash', 'tile_white'), wallEW(x0, x1, z1 - 0.25, S, h - 0.25, [[126.5, 128, 0, 2.5]], 'tile_white', 'centro_limewash'),
      wallNS(z0 + 0.25, z1 - 0.25, x0, S, h - 0.25, [], 'centro_limewash', 'tile_white'), wallNS(z0 + 0.25, z1 - 0.25, x1 - 0.25, S, h - 0.25, [[175.5, 177, 1, 2.25]], 'tile_white', 'centro_limewash'),
      box(x0 - 0.25, x1 + 0.25, S + h - 0.25, S + h, z0 - 0.25, z1 + 0.25, { all: 'centro_render', bottom: 'favela_ceiling' }),
    );
    find('fridge', 's', z0 + 0.25, 125, S);
    find('fridge', 's', z0 + 0.25, 126.5, S);
    find('fridge', 'e', x0 + 0.25, 177, S);
    bulb(127, S, 176.5, h, 7, 0.2);
  }
  // Containers with narrow lanes between them, and the crane that stacked them.
  for (const [x, z, yaw, tex, on] of [[172, 175.5, 0, 'porto_blue', 'porto_red'], [172, 180.5, 0, 'porto_gold', ''], [172, 186, 0, 'porto_red', 'porto_blue'], [180, 174.5, 90, 'porto_red', ''], [180, 183.5, 90, 'porto_blue', 'porto_gold'], [187.5, 175.5, 0, 'porto_gold', 'porto_blue'], [187.5, 180.5, 0, 'porto_red', 'porto_red'], [188, 186.5, 12, 'porto_blue', '']] as const) {
    b.container(x, S, z, yaw, tex);
    if (on) b.container(x + 0.3, S + 2.5, z, yaw + 2, on);
  }
  put(crate(176.6, S, 178, 20), woodCrate(183.6, S, 180.4, 10), woodCrate(192.6, S, 178, 30, 1.25));
  find('cargo', 'n', 191.5, 177, S);
  find('trunk', 'w', 199.5, 176, S);
  {
    const up = S + 9;
    for (const x of [165.5, 193.5]) for (const z of [189.5, 197.5]) put(box(x - 0.3, x + 0.3, S, up, z - 0.3, z + 0.3, 'porto_gold'));
    put(...[189.5, 197.5].map((z) => box(164.5, 194.5, up, up + 0.8, z - 0.35, z + 0.35, 'porto_gold')), box(176, 179, up + 0.8, up + 2.8, 188.8, 198.2, 'praia_rust'), box(177.45, 177.55, S + 5, up + 0.8, 193.45, 193.55, steel, { collide: false }), box(176.5, 178.5, S + 4.7, S + 5, 193, 194, steel, { collide: false }));
  }
  put(crate(155, S, 190, 8), crate(156, S, 190.2, 35), crate(155.5, S + 1, 190.1, 20), woodCrate(141, S, 194, 15), woodCrate(202, S, 187, 5, 1.25), woodCrate(125, S, 195, 25), crate(204, S, 208, 12), woodCrate(124, S, 212, 40));
  for (const [x, z, power, flicker] of [[139, 188, 26, 0], [166, 171.5, 26, 0.12], [199, 190, 28, 0], [125, 219, 18, 0]]) {
    put(box(x - 0.08, x + 0.08, S, S + 5, z - 0.08, z + 0.08, steel));
    entities.push({ ...light([x + 0.3, S + 5, z], power, 18, '#ffc27a', flicker || undefined), bare: true, dusk: true } as MapEntity);
  }
  // A moored trawler at the end of the eastern mole.
  b.trawler(197.7, 214, 90);
  entities.push({ ...light([203, S + 3.4, 220.3], 16, 15, '#ffcf8a'), bare: true, beacon: 110 } as MapEntity);
  put(box(202.95, 203.05, S, S + 3.5, 220.6, 220.7, steel));

  // The rock and its lighthouse -------------------------------------------------------------------------------------------------------------------
  {
    const T = S + 3, [x0, x1, z0, z1] = [209.5, 216.5, 183, 190] as Rect, h = 3.5;
    put(box(E, 220, BASE, T, STRAND, rock, 'praia_granite', { ground: true, texScale: 3 }), stairs('e', E - 1.5, 182, 3, 3, { all: 'praia_granite', top: 'centro_setts', pz: 'centro_shuttering' }, S));
    for (const [x, z, y, w, height, d, yaw] of [[208, 174, S - 0.5, 5, 3.9, 5, 20], [207.5, 178, S - 0.5, 3.5, 3, 3.5, 60], [208, 194, S - 0.5, 5, 3.8, 6, 40], [208.5, 201, -7, 8, 7.6, 8, 10], [217, 206, -7, 10, 8, 7, 70], [218, 175, T - 0.5, 6, 2.6, 6, 35], [218.5, 197, T - 0.5, 5, 2.2, 7, 15], [211, 169.8, S - 0.5, 5, 3, 4, 80]] as const) b.boulder(x, z, y, w, height, d, yaw);
    // Three storeys, painted red and white. The shell's floors stand on the pavement, so the tower is made here.
    const A = well('n', 211, 186.5, h, 1.5), B = well('s', 215, 186.5, h, 1.5), at = (n: number) => T + n * h;
    for (let n = 0; n < 3; n++) {
      const y = at(n), out = n % 2 ? 'favela_coral' : 'centro_limewash', tall = h - 0.25, slot: [number, number, number, number][] = [[212.5, 213.5, 1, 2.25]];
      put(
        wallEW(x0, x1, z0, y, tall, slot, out, 'favela_cream'), wallEW(x0, x1, z1 - 0.25, y, tall, slot, 'favela_cream', out),
        wallNS(z0 + 0.25, z1 - 0.25, x0, y, tall, n ? [] : [[188, 189.5, 0, 2.5]], out, 'favela_cream'), wallNS(z0 + 0.25, z1 - 0.25, x1 - 0.25, y, tall, [[186, 187, 1, 2.25]], 'favela_cream', out),
      );
      for (const [p, q, r, s] of minus([x0 - (n === 2 ? 0.5 : 0), x1 + (n === 2 ? 0.5 : 0), z0 - (n === 2 ? 0.5 : 0), z1 + (n === 2 ? 0.5 : 0)], [n % 2 ? B : A])) put(box(p, q, y + tall, y + h, r, s, { all: 'centro_render', bottom: 'favela_ceiling' }));
      put(...stairway(n % 2 ? 's' : 'n', n % 2 ? 215 : 211, 186.5, 1.5, h, y));
      bulb(213, y, 186.5, h, 6, n === 1 ? 0.3 : undefined);
    }
    // The gallery, and the lamp that went out.
    const top = at(3), rail: TexSet = { all: 'favela_coral', top: 'centro_render' }, [r0, r1, s0, s1] = [x0 - 0.5, x1 + 0.5, z0 - 0.5, z1 + 0.5];
    put(box(r0, r1, top, top + 1, s0, s0 + 0.2, rail), box(r0, r1, top, top + 1, s1 - 0.2, s1, rail), box(r0, r0 + 0.2, top, top + 1, s0 + 0.2, s1 - 0.2, rail), box(r1 - 0.2, r1, top, top + 1, s0 + 0.2, s1 - 0.2, rail));
    put(
      { shape: 'cylinder', at: [214, top, 186.5], size: [2.6, 1, 2.6], sides: 10, tex: 'centro_limewash' }, { shape: 'cylinder', at: [214, top + 1, 186.5], size: [2.2, 1.75, 2.2], sides: 10, tex: 'centro_glass', texScale: 1.75 },
      { shape: 'cylinder', at: [214, top + 2.75, 186.5], size: [3, 1.2, 3], sides: 10, taper: 0.1, tex: 'favela_coral' },
    );
    find('toolbox', 'n', z1 - 0.25, 213.5, T);
    find('locker', 'w', x1 - 0.25, 189, at(1));
    find('safe', 'e', x0 + 0.25, 189, at(2));
    entities.push(light([209, T + 2.6, 190.4], 14, 13, '#ffc27a', 0.2));
  }

  // Who is here ---------------------------------------------------------------------------------------------------------------------------------------
  // The warehouse and customs house shelter groups. One stays awake under the open fish-market roof.
  sleepers([121, G, 149], [[117.5, S, 134], 180], [[124, S, 139.5], 90]);
  sleepers([137, G, 149], [[131, S, 135], 90], [[141.5, S, 136.5], 90], [[142, S, 124], 90]);
  sleepers([175, S, 146.5], [[172, S, 137.5], 90], [[181, S, 140], 180]);
  entities.push({ type: 'enemy_spawn', enemy: 'possessed', at: [150, S, 180.5], yaw: 180, still: true });
  foe('scavenger', 168, S, 194, 90);

  supply('pistol_ammo', 145, S + 3, 124);
  supply('medkit', 143, S, 131);
  supply('rifle_ammo', 180, S + 4.25, 135);
  supply('plate', 169, S + 3.5, 131);
  supply('rifle_ammo', 211, S + 13.5, 189.5);
  supply('pistol_ammo', 160.5, S + 1, 178.4);
  supply('medkit', 129, S, 174.5);

  entities.push({ type: 'player_start', at: [108.5, G, 124.5], yaw: 180 }, { type: 'player_start', at: [164, G, 126], yaw: 180 });
}
