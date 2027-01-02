import type { MapEntity, TexSet } from '../../world/mapFormat';
import { minus, type Range, type Rect } from './city';
import { box, crate, flight as stairway, light, panel, stairs, wallEW, wallNS, woodCrate } from './kit';
import type { Beach } from './praia';

/**
 * The western stretch of the beach, x -280 to -110, laid out like the rest of it in praia.ts. From west to east:
 *
 *   -280  the old fort on its rock, where the beach ends
 *   -236  a small fenced football pitch on the sand. Inland a building site with a crane
 *   -196  lifeguards
 *   -182  the skate plaza, level with the promenade. Inland an arcade of shops
 *   -148  outdoor gym, volleyball
 */
export const WEST_STREETS: Range[] = [[-252, -244], [-200, -190], [-140, -132]];

/** The roof of the fort, above its floor. */
const roof = (floor: number) => floor + 4;

export function west(b: Beach) {
  const { S, G, BASE, SAND, FRONT, NORTH, STRAND, put, find, foe, supply, entities, shell, well, flight, bulb, pillar, flats, thing, sleepers } = b;
  const concrete: TexSet = { all: 'centro_shuttering', top: 'centro_render' };

  // The city's front --------------------------------------------------------------------------------------------------------
  flats(-280, -266, 9, 'favela_cream', undefined, 'feira_red');
  flats(-266, -252, 12, 'centro_render');
  flats(-214, -200, 10, 'cidade_azulejo', undefined, 'feira_green');
  flats(-190, -178, 11, 'centro_limewash', undefined, 'praia_canvas');
  flats(-156, -140, 9, 'favela_coral');
  flats(-132, -121, 12, 'favela_plaster', undefined, 'feira_red');
  flats(-121, -110, 8, 'favela_blue');

  // The building site: three bare floors, open on all sides, and the crane that nobody took down.
  {
    const x: Range = [-244, -214], z: Range = [122, FRONT], h = 3.5, at = (n: number) => S + n * h;
    const A = well('n', -240, 134, h, 2), B = well('s', -237, 134, h, 2);
    const bare = { out: 'cidade_hollow', in: 'cidade_hollow', floor: 'centro_render', top: 'centro_render' };
    put(box(x[0], x[1], S, S + 20, NORTH, z[0], 'cidade_hollow', { texScale: 1.6 }));
    shell({ x, z, h, bay: 0, open: 'nsew', floors: [bare, bare, bare], gone: [[A], [B], [A]] });
    flight('n', -240, at(0), 134, h, 2);
    flight('s', -237, at(1), 134, h, 2);
    flight('n', -240, at(2), 134, h, 2);
    for (let n = 0; n < 3; n++) {
      for (const px of [-243.5, -233.5, -224.5, -214.5]) for (const pz of [128, 136, 143.5]) put(box(px - 0.25, px + 0.25, at(n), at(n) + h - 0.25, pz - 0.25, pz + 0.25, 'centro_shuttering'));
      for (const [p, q] of [[128.25, 135.75], [136.25, 143.25]]) if ((n + (p > 130 ? 1 : 0)) % 2) put(wallNS(p, q, -214.5, at(n), h - 0.25, [[p + 2, p + 4, 1, 2.5]], 'cidade_hollow', 'cidade_hollow'));
      put(wallNS(122, 143.25, -229, at(n), h - 0.25, [[n % 2 ? 125 : 138, n % 2 ? 127 : 140.5, 0, 2.5]], 'cidade_hollow', 'cidade_hollow'));
      // Where somebody could fall there is a low wall, and gaps where it isn't finished.
      if (n) for (const [p, q] of [[-243.25, -236], [-233.25, -229], [-224.25, -218]]) put(box(p, q, at(n), at(n) + 1, 143.5, 143.75, 'cidade_hollow', { texScale: 1.6 }));
    }
    // Starter bars for the floor that never came, and sacks and blocks to hide behind.
    const top = at(3);
    for (const px of [-243.5, -233.5, -224.5, -214.5]) for (const pz of [128, 143.5]) for (const [i, j] of [[-0.15, -0.15], [0.15, 0.15], [0.15, -0.15]]) put(box(px + i - 0.02, px + i + 0.02, top, top + 1.1, pz + j - 0.02, pz + j + 0.02, 'cidade_steel', { collide: false }));
    for (const [px, pz, y, w] of [[-232, 140, top, 3], [-221, 137, top, 2.5], [-218, 130, top, 3], [-225, 140.5, at(1), 2], [-219, 126, S, 2.5], [-234, 126, at(2), 2]] as const) put(box(px - w / 2, px + w / 2, y, y + 1.1, pz - 0.5, pz + 0.5, 'cidade_hollow', { texScale: 1.6 }));
    find('toolbox', 's', 122, -226, S);
    find('toolbox', 's', 122, -232, at(1));
    find('cargo', 'w', -229, 129, at(2));
    find('locker', 's', 122, -220, top);
    find('locker', 'e', -228.75, 134, at(1));
    bulb(-222, S, 133, h, 8, 0.25);
    bulb(-236, at(1), 140, h, 6);
    bulb(-221, at(2), 133, h, 6, 0.3);
    // The hoarding towards the avenue, with two ways through.
    for (const [p, q] of [[-244, -239], [-235.5, -224], [-220, -214]]) put(box(p, q, S, S + 2.25, FRONT + 0.4, FRONT + 0.5, 'plywood'));
    // The crane: mast, arm and what still hangs from it. Nobody gets up there.
    const mast = -231.5, far = S + 47;
    put(
      box(mast - 0.7, mast + 0.7, top, far, 131.3, 132.7, 'cidade_steel', { texScale: 1.4 }), box(-256, -217, far, far + 1, 131.6, 132.4, 'cidade_steel', { collide: false }),
      box(-222, -218.5, far - 2.2, far, 131, 133, 'concrete', { collide: false }), box(mast - 1, mast + 1, far + 1, far + 4, 131.3, 132.7, 'porto_gold', { collide: false }),
      box(-250.04, -249.96, far - 17, far, 131.96, 132.04, 'cidade_steel', { collide: false }), box(-252, -248, far - 17.4, far - 17, 131.7, 132.3, 'cidade_steel', { collide: false }),
    );
  }

  // The arcade: a passage between small shops, and a gym above them.
  {
    const x: Range = [-178, -156], z: Range = [126, FRONT], h = 3.5, up = S + h;
    const W = well('w', -167, 127.5, h, 2);
    shell({
      x, z, h, bay: 4, sill: [0.75, 2.5], gone: [[W]],
      floors: [{ out: 'cidade_pastilha', in: 'favela_cream', floor: 'shopping_inlay' }, { out: 'cidade_pastilha', in: 'centro_limewash', floor: 'cidade_parquet', top: 'favela_concrete' }],
      holes: [[0, 's', -169.5, -164.5, 0, 3], [0, 's', -177, -171, 0.75, 2.75], [0, 's', -163, -157, 0.75, 2.75]],
    });
    put(box(x[0], x[1], S, S + 2 * h, NORTH, z[0], 'centro_render'));
    flats(x[0], x[1], 8, 'cidade_azulejo', S + 2 * h);
    flight('w', -167, S, 127.5, h, 2);
    for (const line of [-170, -164.25]) put(wallNS(130, 143.75, line, S, h - 0.25, [[132, 134, 0, 2.5], [138.5, 141, 0, 2.5]], line < -167 ? 'favela_turquoise' : 'cidade_marble', line < -167 ? 'cidade_marble' : 'favela_coral'));
    for (const [p, q, n, s] of [[-177.75, -170, 'favela_turquoise', 'favela_cream'], [-164, -156.25, 'favela_coral', 'favela_blue']] as const) put(wallEW(p, q, 136, S, h - 0.25, [], n, s), wallEW(p, q, 130, S, h - 0.25, [], 'favela_cream', n));
    // Surf shop, pharmacy, hairdresser and a place that bought gold.
    put(box(-176, -173, S, S + 1.1, 138, 138.6, { all: 'plywood', top: 'praia_deck' }), box(-161, -158, S, S + 1.75, 139, 139.75, 'favela_groceries', { texScale: 1.75 }), box(-176, -172.5, S, S + 1, 132.6, 133.2, { all: 'favela_boards', top: 'favela_terrazzo' }));
    for (const [i, tex] of ['porto_red', 'porto_blue', 'porto_gold'].entries()) put({ shape: 'box', at: [-177.5, S, 140 + i], size: [0.08, 2.3, 0.6], tex, collide: false });
    find('till', 'n', 143.7, -174, S);
    find('drawer', 's', 136.25, -159, S);
    find('fridge', 's', 136.25, -161, S);
    find('drawer', 's', 130.25, -175, S);
    find('safe', 's', 130.25, -159, S);
    bulb(-167, S, 138, h, 9);
    bulb(-174, S, 141.5, h, 6, 0.3);
    bulb(-160, S, 133, h, 6);
    for (const [px, pz] of [[-174, 131], [-174, 136], [-160, 131], [-160, 136], [-164.5, 140]]) put(box(px - 0.3, px + 0.3, up, up + 0.5, pz - 0.9, pz + 0.9, { all: 'favela_drain', top: 'favela_red_cement' }), box(px - 1, px + 1, up + 1.05, up + 1.15, pz - 0.95, pz - 0.85, 'cidade_steel', { collide: false }));
    // The way down is railed off, except at its head.
    put(box(-168.75, -165, up, up + 1, 128.5, 128.75, 'cidade_steel', { texScale: 1 }), box(-165.25, -165, up, up + 1, 126.25, 128.5, 'cidade_steel', { texScale: 1 }));
    find('locker', 'e', -177.75, 133.5, up);
    find('locker', 'w', -156.25, 138, up);
    bulb(-172, up, 137, h, 15);
    bulb(-161, up, 134, h, 12, 0.2);
  }

  // Avenue and side streets ----------------------------------------------------------------------------------------------------
  for (const [x, z, yaw] of [[-250, 151, 12], [-232, 158, 175], [-216, 151.5, -30], [-205, 158.4, 184], [-174, 152, 8], [-160, 158.5, 170], [-143, 151, 25], [-124, 157.5, 188], [-196, 137, 80], [-136.5, 136, 96]] as const) thing('wreck', x, z, yaw);
  thing('bus', -187, 155.5, 14);
  thing('kombi', -150, 157.5, 184);
  thing('jeep', -240, 152.5, 200);
  for (const [x, z, long] of [[-258, 156, 1], [-224, 154, 1], [-210, 153, 1], [-168, 155, 1], [-132, 152, 1], [-117, 154, 0]]) put(box(x, x + (long ? 0.5 : 3), G, G + 1, z, z + (long ? 3 : 0.5), 'concrete_stripe'));
  put(crate(-208, S, 146.4, 12), crate(-207, S, 146.1, 50), woodCrate(-184, S, 146.3, 30), woodCrate(-125, S, 146.3, 15, 1.25));

  // Promenade ----------------------------------------------------------------------------------------------------------------
  b.kiosk(-238, 'praia_thatch', 'porto_gold', 'fridge');
  b.kiosk(-206, 'praia_sheet', 'cidade_azulejo', 'till');
  b.kiosk(-146, 'praia_thatch', 'porto_blue', 'fridge');
  b.kiosk(-118, 'praia_canvas', 'porto_red', 'till');
  for (const x of [-251, -226, -190, -172, -160, -132]) b.bench(x, 168.6);
  for (const [x, on, flicker] of [[-270, [0, 24], 0], [-246, [26, 22], 0], [-222, [26, 0], 0.15], [-198, [26, 22], 0], [-178, null, 0], [-154, [26, 26], 0], [-130, [24, 22], 0]] as [number, Range | null, number][]) b.lamppost(x, 162.8, on, flicker || undefined);
  for (const x of [-258, -207, -148, -114]) entities.push({ ...light([x, S + 4.75, 147], 20, 15), dusk: true } as MapEntity);
  for (const x of [-274, -260, -254, -229, -218, -214, -194, -184, -166, -157, -138, -126, -109]) b.palm(x, 164.25, true);

  // The skate plaza ------------------------------------------------------------------------------------------------------------
  {
    const plaza: Rect = [-182, -150, STRAND, 185], bowl: Rect = [-178, -154, 173.5, 182.5], floor = SAND + 0.125, deep = S - floor, run = 1.75;
    const smooth = { all: 'cidade_precast', top: 'centro_render' };
    for (const [x0, x1, z0, z1] of minus(plaza, [bowl])) put(box(x0, x1, BASE, S, z0, z1, smooth, { ground: true }));
    put(box(bowl[0], bowl[1], BASE, floor, bowl[2], bowl[3], smooth, { ground: true }));
    const slope = (yaw: number, x: number, z: number, w: number, rise = deep, y = floor, long = run) => put({ shape: 'ramp', at: [x, y, z], yaw, size: [w, rise, long], tex: smooth });
    slope(0, -166, bowl[2] + run / 2, 20);
    slope(180, -166, bowl[3] - run / 2, 20);
    slope(90, bowl[0] + run / 2, 178, 5.5);
    slope(-90, bowl[1] - run / 2, 178, 5.5);
    // In the middle a box to jump over, a ledge and a rail.
    put(box(-167.5, -164.5, floor, floor + 0.75, 176.5, 179.5, { all: 'cidade_precast', top: 'cidade_steel' }));
    slope(-90, -168.75, 178, 3, 0.75, floor, 2.5);
    slope(90, -163.25, 178, 3, 0.75, floor, 2.5);
    put(box(-174, -171.5, floor, floor + 0.45, 180, 180.5, { all: 'centro_tags', top: 'cidade_steel' }, { texScale: 2.5 }), box(-161, -157, floor + 0.5, floor + 0.58, 175.4, 175.48, 'cidade_steel'));
    for (const x of [-161, -157.08]) put(box(x, x + 0.08, floor, floor + 0.5, 175.4, 175.48, 'cidade_steel'));
    // The wall everybody painted, with a ramp up to it.
    put(box(-182, -181.75, S, S + 2.75, 172, 184, 'centro_render'));
    for (const z of [173.5, 176.25, 179, 181.75]) put(panel('e', -181.75, z, S, 2.75, 'centro_tags'));
    slope(90, -181, 178, 5, 1.25, S, 1.5);
    for (const x of [-174, -156]) put(stairs('n', x, plaza[3] + 0.5, 4, 1, { ...concrete, pz: 'favela_riser' }, SAND));
    put(box(-152.5, -151, S, S + 0.45, 174, 180, { all: 'centro_render', top: 'praia_deck' }));
    find('trunk', 'n', 184.8, -165, S);
    entities.push({ ...light([-180.5, S + 3.6, 178], 14, 14, '#e6ecd8', 0.15), dusk: true, bare: true } as MapEntity);
  }

  // The football pitch ------------------------------------------------------------------------------------------------------------
  {
    const [x0, x1, z0, z1] = [-236, -206, 171, 186] as Rect, y = SAND + 0.125, mid = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    put(box(x0, x1, BASE, y, z0, z1, { all: 'centro_render', top: 'estadio_turf' }, { ground: true, texScale: 2 }));
    const line = (a: number, c: number, p: number, q: number) => put(box(a, c, y, y + 0.015, p, q, 'favela_ceiling', { collide: false }));
    const w = 0.1, [a, c, p, q] = [x0 + 1.5, x1 - 1.5, z0 + 0.75, z1 - 0.75];
    line(a, c, p, p + w);
    line(a, c, q - w, q);
    line(a, a + w, p, q);
    line(c - w, c, p, q);
    line(mid - w / 2, mid + w / 2, p, q);
    for (const [i, k] of [[a, a + 4], [c - 4, c]]) {
      line(i, k, cz - 4, cz - 4 + w);
      line(i, k, cz + 4 - w, cz + 4);
      const inner = i === a ? k : i;
      line(inner - w / 2, inner + w / 2, cz - 4, cz + 4);
    }
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      put({ shape: 'box', at: [mid + Math.cos(t) * 2, y, cz + Math.sin(t) * 2], yaw: 90 - (t * 180) / Math.PI, size: [0.82, 0.015, w], tex: 'favela_ceiling', collide: false });
    }
    const net = { all: 'chainlink_fence', top: '', bottom: '' };
    for (const [goal, back] of [[a, -1], [c, 1]]) {
      const deep = goal + back * 1;
      for (const z of [cz - 1.6, cz + 1.5]) put(box(goal - 0.05, goal + 0.05, y, y + 2.1, z, z + 0.1, 'favela_ceiling'), box(Math.min(goal, deep), Math.max(goal, deep), y, y + 2, z + 0.04, z + 0.06, net, { collide: false, texScale: 2 }));
      put(box(goal - 0.05, goal + 0.05, y + 2, y + 2.1, cz - 1.5, cz + 1.5, 'favela_ceiling'), box(deep - 0.01, deep + 0.01, y, y + 2, cz - 1.6, cz + 1.6, net, { collide: false, texScale: 2 }));
    }
    // Wire at both ends. Bullets go through, people go around by the corners.
    for (const x of [x0, x1]) {
      put(box(x - 0.03, x + 0.03, y, y + 3.5, z0, 183.5, net, { blocksShots: false, texScale: 2 }));
      for (const z of [171.1, 174.2, 177.3, 180.4, 183.5]) put(box(x - 0.05, x + 0.05, y, y + 3.6, z - 0.05, z + 0.05, 'cidade_steel'));
      put(box(x - 0.04, x + 0.04, y + 3.5, y + 3.58, z0, 183.5, 'cidade_steel'));
    }
    // Three rows to sit on, with the sea behind them.
    for (let i = 0; i < 3; i++) put(box(-230, -212, BASE, SAND + 0.5 * (i + 1), 188 + i, 189 + i, { all: 'centro_shuttering', top: i % 2 ? 'favela_blue' : 'favela_ochre' }, { texScale: 2 }));
    // The ball is still there.
    put({ shape: 'cylinder', at: [mid + 3, y, cz - 2], size: [0.24, 0.24, 0.24], sides: 8, tex: 'centro_limewash', collide: false });
    for (const [x, z, on] of [[-237, 187, 95], [-205, 187, 0], [-237, 171.5, 0], [-205, 171.5, 95]]) {
      put(box(x - 0.1, x + 0.1, SAND - 0.2, SAND + 8, z - 0.1, z + 0.1, 'cidade_steel'), box(x - 0.8, x + 0.8, SAND + 8, SAND + 8.6, z - 0.15, z + 0.15, { all: 'ceiling', [z > 180 ? 'nz' : 'pz']: 'favela_ceiling' }));
      if (on) entities.push({ ...light([x + (x < mid ? 1.5 : -1.5), SAND + 7.6, z + (z > 180 ? -1.5 : 1.5)], on, 28, '#e8efdc'), dusk: true, bare: true } as MapEntity);
    }
    find('trunk', 'n', 187.9, -210, SAND - 0.25);
  }

  // Between them -----------------------------------------------------------------------------------------------------------------
  b.post(-196);
  // Bars to train on, as on every beach of the city.
  for (const [x, z, h, w] of [[-146, 173, 2.3, 2], [-142.5, 173, 1.9, 2], [-146, 176, 1.2, 2.5], [-146, 176.6, 1.2, 2.5], [-139, 175, 2.4, 2]]) {
    for (const i of [0, w]) put(box(x + i - 0.05, x + i + 0.05, SAND - 0.1, SAND + h, z - 0.05, z + 0.05, 'cidade_steel'));
    put(box(x, x + w, SAND + h - 0.08, SAND + h, z - 0.04, z + 0.04, 'cidade_steel'));
  }
  put(box(-142.5, -140.7, SAND, SAND + 0.45, 176, 176.5, { all: 'centro_render', top: 'praia_deck' }));
  b.volleyball(-126, 176);
  for (const [x, z, w, d, h, yaw] of [[-243, 184, 8, 6, 0.9, 30], [-202, 183, 7, 6, 0.8, 80], [-187, 189, 11, 6, 1.1, 10], [-160, 192, 12, 5, 0.9, -10], [-134, 185, 11, 7, 1.1, 60], [-114, 180, 9, 6, 0.9, 20]] as const) b.dune(x, z, w, d, h, yaw);
  for (const [x, z, yaw, tex, long] of [[-243, 190, 70, 'porto_gold', 6], [-201, 190, 95, 'porto_red', 6], [-150, 190, 60, 'porto_blue', 6.5], [-144, 191.5, 78, 'porto_gold', 5.5], [-119, 188, 105, 'porto_red', 6]] as const) b.boat(x, z, yaw, tex, long);
  b.bathers([[-240, 178], [-198, 186], [-193, 182], [-186, 180], [-178, 190], [-170, 188], [-163, 187], [-153, 189], [-147, 183], [-139, 180], [-136, 190], [-130, 188], [-121, 174], [-119, 183], [-112, 187]]);
  put(crate(-190.6, SAND, 172.2, 10), woodCrate(-203, SAND, 173, 30), woodCrate(-148.6, SAND, 179, 15, 1.25));
  // A castle that somebody took a long time over.
  {
    const x = -128.5, z = 190, y = b.settled(z);
    put({ shape: 'box', at: [x, y, z], size: [2.4, 0.5, 2], tex: 'praia_sand' });
    for (const [i, j, h] of [[-1, -0.8, 1.2], [1, -0.8, 1.2], [-1, 0.8, 1], [1, 0.8, 1], [0, 0, 1.6]]) {
      put({ shape: 'cylinder', at: [x + i, y, z + j], size: [0.6, h, 0.6], sides: 8, taper: 0.85, tex: 'praia_sand' }, { shape: 'cylinder', at: [x + i, y + h, z + j], size: [0.66, 0.4, 0.66], sides: 8, taper: 0, tex: 'praia_sand' });
    }
  }

  // The fort ------------------------------------------------------------------------------------------------------------------------
  {
    const old: TexSet = { all: 'cidade_stone', top: 'centro_setts' }, plain = 'centro_limewash', deck = roof(S);
    const [x0, x1, z0, z1] = [-280, -248, 176, 205] as Rect;
    put(
      { ...box(x0, x1, BASE, S, z0, z1, { all: 'praia_granite', top: 'centro_setts' }, { ground: true }) }, { ...box(-272, -256, BASE, S, STRAND, z0, { all: 'praia_granite', top: 'centro_setts' }, { ground: true }) },
      // Outer walls: the gate towards the promenade, a small door towards the beach.
      box(x0, -266, S, deck + 0.6, z0, z0 + 1, old), box(-262, x1, S, deck + 0.6, z0, z0 + 1, old), box(-266, -262, S + 3, deck + 0.6, z0, z0 + 1, old),
      box(x0, x0 + 1, S, deck + 0.6, z0 + 1, z1, old),
      box(x1 - 1, x1, S, deck + 0.6, z0 + 1, 183, old), box(x1 - 1, x1, S, deck + 0.6, 185, z1, old), box(x1 - 1, x1, S + 2.5, deck + 0.6, 183, 185, old),
      stairs('w', x1 + 0.5, 184, 2, 1, { ...concrete, pz: 'favela_riser' }, SAND),
    );
    // Battlements, and thicker piers beside the gate.
    for (let x = x0 + 0.5; x < x1 - 1; x += 2) put(box(x, x + 1, deck + 0.6, deck + 1.2, z0, z0 + 1, old));
    for (let z = z0 + 2.5; z < z1 - 1; z += 2) put(box(x1 - 1, x1, deck + 0.6, deck + 1.2, z, z + 1, old));
    for (const x of [-267, -262]) put(box(x, x + 1, S, deck + 1.6, z0 - 0.5, z0, old));
    // The gun rooms along the sea: thick front with slits, a flat roof to fight from.
    const slits: Range[] = [[-276.5, -273.5], [-266, -262], [-255, -252]], h = 3.5, back = 192;
    put(box(x0 + 1, x1 - 1, S, S + 1.2, z1 - 1, z1, old), box(x0 + 1, x1 - 1, S + 1.9, deck + 0.6, z1 - 1, z1, old));
    [x0 + 1, ...slits.flat(), x1 - 1].forEach((x, i, all) => { if (i % 2 === 0) put(box(x, all[i + 1], S + 1.2, S + 1.9, z1 - 1, z1, old)); });
    for (let x = x0 + 2.5; x < x1 - 1; x += 2) put(box(x, x + 1, deck + 0.6, deck + 1.2, z1 - 1, z1, old));
    put(
      wallEW(x0 + 1, x1 - 1, back, S, h, [[-275.5, -274, 0, 2.5], [-265, -263, 0, 2.5], [-254.5, -253, 0, 2.5]], 'cidade_stone', plain),
      box(x0 + 1, x1 - 1, S + h, deck, back, z1 - 1, { all: 'centro_shuttering', top: 'centro_setts', bottom: 'favela_ceiling' }),
      wallNS(back + 0.25, z1 - 1, -270, S, h, [[199, 200.5, 0, 2.5]], plain, plain), wallNS(back + 0.25, z1 - 1, -258, S, h, [[195, 196.5, 0, 2.5]], plain, plain),
    );
    // Up to the roof, and along two of the walls.
    put(...stairway('s', -278, 190, 2, 4, S));
    const walk: TexSet = { all: 'cidade_stone', top: 'centro_setts', bottom: 'centro_shuttering' };
    put(box(-251, x1 - 1, deck - 0.25, deck, z0 + 1, back, walk), box(x0 + 1, -251, deck - 0.25, deck, z0 + 1, 179, walk));
    for (const z of [180, 185.5, 190.5]) put(box(-251, -250.6, S, deck - 0.25, z, z + 0.4, old));
    for (const x of [-276, -268, -260.4]) put(box(x, x + 0.4, S, deck - 0.25, 178.6, 179, old));
    // Two steel domes with guns that point out to sea.
    for (const x of [-272, -257]) {
      put(
        { shape: 'cylinder', at: [x, deck, 198], size: [5.5, 0.7, 5.5], sides: 12, tex: concrete }, { shape: 'cylinder', at: [x, deck + 0.7, 198], size: [4.6, 1.5, 4.6], sides: 12, taper: 0.55, tex: 'praia_rust' },
        box(x - 0.24, x + 0.24, deck + 1.25, deck + 1.7, 199, 206.6, 'praia_rust'), box(x - 0.32, x + 0.32, deck + 1.17, deck + 1.78, 206.6, 207.1, 'praia_rust'),
      );
    }
    // The guardroom in the yard.
    put(
      wallEW(-261, -254, 181, S, 2.75, [[-259, -257.5, 1, 2.25]], plain, 'favela_cream'), wallEW(-261, -254, 185.75, S, 2.75, [[-258.5, -257, 0, 2.5]], 'favela_cream', plain),
      wallNS(181.25, 185.75, -261, S, 2.75, [], plain, 'favela_cream'), wallNS(181.25, 185.75, -254.25, S, 2.75, [], 'favela_cream', plain), box(-261.25, -253.75, S + 2.75, S + 3, 180.75, 186.25, { all: 'centro_render', bottom: 'favela_ceiling' }),
      box(-260.7, -258.9, S, S + 0.5, 181.4, 182.3, { all: 'favela_boards', top: 'feira_green' }),
    );
    find('files', 'w', -254.25, 184, S);
    find('drawer', 'e', -260.75, 184.5, S);
    // Magazine, gun room and store.
    find('safe', 'e', -279, 196, S);
    find('cargo', 'n', 203.9, -271.5, S);
    find('locker', 's', back + 0.25, -268, S);
    find('locker', 's', back + 0.25, -260, S);
    find('cargo', 'w', -249, 194, S);
    find('toolbox', 's', back + 0.25, -251, S);
    for (const [x, z, yaw] of [[-277, 199, 10], [-276, 200.2, 40], [-250.5, 201.5, 5], [-250.4, 200.3, 20]]) put(woodCrate(x, S, z, yaw));
    put(woodCrate(-250.5, S + 1, 201, 30), box(-266.5, -261.5, S, S + 0.8, 197.5, 199, { all: 'favela_boards', top: 'plywood' }));
    bulb(-274.5, S, 197, h, 6, 0.35);
    bulb(-264, S, 200.5, h, 8);
    bulb(-253.5, S, 197, h, 6);
    bulb(-257.5, S, 183, 3, 7);
    entities.push(light([-260.6, S + 2.6, 175], 12, 12, '#ffc27a', 0.2));
    // The yard: old cannons, a flagpole, a fire that somebody keeps going.
    for (const [x, z] of [[-274, 183], [-270, 183]]) put(box(x - 0.45, x + 0.45, S, S + 0.55, z - 0.8, z + 0.8, 'praia_timber'), box(x - 0.2, x + 0.2, S + 0.55, S + 0.95, z - 1.7, z + 0.9, 'praia_rust'));
    pillar(-268, S, 188.5, 1.6, 0.4);
    put(box(-268.06, -267.94, S + 0.4, S + 11, 188.44, 188.56, 'cidade_steel'), box(-267.94, -265.4, S + 9.2, S + 10.8, 188.49, 188.51, 'feira_green', { collide: false }));
    put(crate(-257, S, 189.6, 8), crate(-256, S, 190, 30), woodCrate(-256.6, S + 1, 189.7, 50));
    b.fire(-271, S + 0.3, 187, 0.8);
    for (const [x, z, w, h2, d, yaw] of [[-245.5, 198, 5, 3, 4.5, 20], [-245.8, 203, 4, 2.2, 4, 50], [-276, 212, 8, 4, 6, 10], [-266, 213, 7, 3.4, 6, 40], [-254, 212, 8, 4.2, 6, 70], [-241, 212, 6, 3.4, 5, 0]] as const) b.boulder(x, z, -6.75, w, h2, d, yaw);
  }
  for (const [x, z, w, h, d, yaw] of [[-212, 206, 5, 2.7, 4.5, 30], [-183, 211, 7, 3.8, 6, 50], [-180, 206.5, 4, 2.4, 4, 10], [-141, 209, 6, 3.4, 5, 70]] as const) b.boulder(x, z, -6.75, w, h, d, yaw);

  // Who is here --------------------------------------------------------------------------------------------------------------------
  // Ground-floor construction bays, the fort's gun rooms and the arcade shops.
  sleepers([-237, S, 147], [[-241.5, S, 137.5], 90], [[-235, S, 131.5], 90]);
  sleepers([-222, G, 149], [[-231, S, 136], 180], [[-221.5, S, 134], 90]);
  sleepers([-264, S, 172.5], [[-274, S, 196], 180], [[-266.5, S, 195.5], 90], [[-255.5, S, 199], 270]);
  sleepers([-167, S, 147.5], [[-176, S, 139.5], 90], [[-160, S, 133.5], 180]);
  foe('scavenger', -236, S, 141, 180);

  supply('medkit', -256.5, S, 182.5);
  supply('pistol_ammo', -266, S, 195);
  supply('rifle_ammo', -262, roof(S), 197);
  supply('plate', -232.5, S + 7, 131);
  supply('rifle_ammo', -235, S + 10.5, 126);
  supply('pistol_ammo', -160, S, 141.5);
  supply('medkit', -168, S + 3.5, 141);
  supply('rifle_ammo', -196, SAND + 3, 174.5);

  entities.push({ type: 'player_start', at: [-195, G, 126], yaw: 180 }, { type: 'player_start', at: [-136, G, 126], yaw: 180 });
}
