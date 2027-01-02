import type { Block, TexSet } from '../../world/mapFormat';
import type { Field } from './aeroporto';
import { minus, type Range, type Rect } from './city';
import { box, crate, flight as stairway, stairs, wallEW, wallNS, woodCrate, type Tex } from './kit';

/** The airport's buildings, from north to south: terminal, control tower, hangar and barracks, air cargo. See aeroporto.ts for where they stand. */

const WIRE: Tex = { all: 'chainlink_fence', top: '', bottom: '' }, BARS = { blocksShots: false }, STEEL = 'cidade_steel';
const rail: TexSet = { all: STEEL, top: 'cidade_plate' };
/** Strokes of the letters over the terminal's entrance, in a field 4 wide and 6 high: from, to, bottom, top. */
const LETTERS: Record<string, Rect[]> = {
  A: [[0, 1, 0, 5], [3, 4, 0, 5], [0, 4, 5, 6], [1, 3, 2.25, 3.25]], E: [[0, 1, 0, 6], [1, 4, 0, 1], [1, 3.25, 2.5, 3.5], [1, 4, 5, 6]], O: [[0, 1, 0, 6], [3, 4, 0, 6], [1, 3, 0, 1], [1, 3, 5, 6]],
  P: [[0, 1, 0, 6], [1, 4, 5, 6], [1, 4, 2.25, 3.25], [3, 4, 3.25, 5]], R: [[0, 1, 0, 6], [1, 4, 5, 6], [1, 3, 2.25, 3.25], [3, 4, 3.25, 5], [3, 4, 0, 2.25]], T: [[1.5, 2.5, 0, 5], [0, 4, 5, 6]],
};

/** Two floors: a hall open to the roof, baggage behind it, arrivals in the south, the Militia's command in the north. Upstairs the lounge, with bridges to both airliners. */
export function terminal(f: Field) {
  const { S, G, put, find, foe, supply, shell, flight, well, bulb, entities, glow, prefab } = f;
  const x: Range = [110, 136], z: Range = [-89, -21], h = 4, U = S + h, top = U + h, tall = h - 0.25;
  const A = well('n', 122.5, -40, h, 3), B = well('s', 112, -80, h, 2), atrium: Rect = [112, 120, -68, -46];
  const bridges = [-62, -27];
  const panel = { out: 'aero_panel' };
  shell({
    x, z, h, bay: 5, sill: [0.75, 3], gone: [[A, B, atrium]],
    floors: [{ out: 'cidade_precast', in: 'centro_limewash', floor: 'aero_terrazzo' }, { ...panel, in: 'favela_cream', floor: 'aero_terrazzo', top: 'centro_gravel' }],
    holes: [
      [0, 'w', -65, -61, 0, 3.25], [0, 'w', -54, -50, 0, 3.25], [0, 'w', -32, -28, 0, 3.25], [0, 'w', -84, -82, 0, 2.5],
      [0, 'e', -71, -67, 0, 3.25], [0, 'e', -54, -50, 0, 3.25], [0, 'e', -37, -35, 0, 2.5], [0, 'e', -84, -82, 0, 2.5], [0, 's', 121, 123, 0, 2.5],
      // Panes as wide as the lounge wants them, towards the apron, and over the entrance.
      ...[-73, -69, -57, -52, -47, -42, -37, -32].map((at): [number, 'e', number, number, number, number] => [1, 'e', at, at + 3, 0.5, 3.25]),
      ...[-71, -66, -61, -56, -51, -46].map((at): [number, 'w', number, number, number, number] => [1, 'w', at, at + 3.5, 1, 3.25]),
      ...bridges.map((at): [number, 'e', number, number, number, number] => [1, 'e', at + 0.25, at + 2.25, 0, 2.75]),
    ],
  });
  // A parapet, and what stands on the roof.
  for (const [a, b, c, d] of [[x[0], x[1], z[0], z[0] + 0.25], [x[0], x[1], z[1] - 0.25, z[1]], [x[0], x[0] + 0.25, z[0] + 0.25, z[1] - 0.25], [x[1] - 0.25, x[1], z[0] + 0.25, z[1] - 0.25]]) put(box(a, b, top, top + 0.75, c, d, 'aero_panel', { texScale: 3 }));
  for (const [a, c, w, d] of [[127, -80, 4, 3], [128, -60, 5, 3], [115, -35, 4, 4], [129, -42, 3, 5]]) put(box(a, a + w, top, top + 1.75, c, c + d, { all: 'aero_louvre', top: 'favela_tin' }, { texScale: 1 }));
  // The name, towards the road.
  [...'AEROPORTO'].forEach((c, i) => {
    for (const [a, b, lo, hi] of LETTERS[c]) put(box(110.5, 110.8, top + 1 + lo * 0.45, top + 1 + hi * 0.45, -69 + i * 2.9 + a * 0.5, -69 + i * 2.9 + b * 0.5, 'favela_ceiling', { collide: false }));
  });
  put(box(110.55, 110.75, top + 0.75, top + 1, -69, -43.5, STEEL, { collide: false }));
  entities.push({ type: 'light', at: [109, top + 2.5, -56.5], color: '#dfe8ff', intensity: 20, radius: 18, bare: true, dusk: true, beacon: 110 });
  // A roof over the kerb in front.
  put(box(106.5, 110, S + 3.5, S + 3.75, -70, -25, { all: 'aero_panel', bottom: 'favela_ceiling' }, { texScale: 3 }));
  for (let at = -69; at < -25; at += 7.25) put({ shape: 'cylinder', at: [107, S, at], size: [0.35, 3.5, 0.35], sides: 8, tex: 'centro_limewash' });
  for (const at of [-62, -33]) glow(108.3, S + 3.2, at, 12, 13, '#ffcf8a', at < -50 ? 0.2 : undefined);

  // Ground floor: walls.
  put(
    wallEW(110.25, 135.75, -74, S, tall, [[115.5, 118, 0, 2.5], [129, 131, 0, 2.5]], 'favela_plaster', 'centro_limewash'),
    wallNS(-73.75, -43, 124, S, tall, [[-70, -68.5, 0.5, 1.5], [-62, -60.5, 0.5, 1.5], [-50, -48, 0, 2.5]], 'centro_limewash', 'centro_render'),
    wallEW(124, 135.75, -43, S, tall, [[127, 129.5, 0, 2.75]], 'centro_render', 'centro_limewash'),
    wallNS(-88.75, -74, 120, S, tall, [[-79, -77, 0, 2.5]], 'favela_plaster', 'favela_plaster'),
  );
  for (const pz of [-71, -57, -44.5]) for (const px of [111.75, 120.25]) put({ shape: 'cylinder', at: [px, S, pz], size: [0.6, tall, 0.6], sides: 10, tex: 'cidade_stone' });
  // Check-in: a row of desks with scales, and the belt behind them that goes through the wall.
  for (let at = -69; at < -46; at += 3.5) {
    put(box(118.5, 119.1, S, S + 1.1, at, at + 2, { all: 'favela_blue', top: 'cidade_marble' }), box(118.4, 119.2, S + 0.3, S + 0.45, at + 2.1, at + 3.1, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }));
  }
  put(box(122, 123, S, S + 0.5, -72.5, -46, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }), box(123, 126, S, S + 0.5, -69.9, -68.6, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }), box(123, 126, S, S + 0.5, -61.9, -60.6, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }));
  // Departures, all cancelled.
  put(box(116.9, 117.1, S + 4.6, S + 6.6, -62, -52, 'ceiling'));
  for (let i = 0; i < 5; i++) for (const side of [116.87, 117.1]) for (const [a, b] of [[-61.6, -60.2], [-59.8, -55.5 - (i % 2)], [-54.6, -52.5]]) put(box(side, side + 0.03, S + 6.1 - i * 0.33, S + 6.25 - i * 0.33, a, b, b > -53 ? 'favela_coral' : 'favela_ochre', { collide: false }));
  for (const at of [-61.5, -52.5]) put(box(116.97, 117.03, S + 6.6, top - 0.25, at, at + 0.06, STEEL, { collide: false }));
  for (const [px, pz, yaw] of [[114, -66, 90], [114, -58, 90], [113.5, -49, 80]]) bench(px, S, pz, yaw);
  const bags = (px: number, y: number, pz: number, n = 3) => { for (let i = 0; i < n; i++) put({ shape: 'box', at: [px + (i % 2) * 0.75, y, pz + Math.floor(i / 2) * 0.7], yaw: px * 7 + i * 41, size: [0.7, 0.45 + (i % 3) * 0.15, 0.4], tex: (['favela_coral', 'favela_blue', 'favela_boards', 'favela_turquoise'] as const)[(i + Math.round(Math.abs(pz))) % 4] }); };
  bags(115.8, S, -63.5); bags(112.3, S, -53, 4); bags(116.2, S, -50.2, 2);
  find('till', 'w', 124, -66, S);
  find('drawer', 'w', 124, -54, S);
  find('till', 'e', 110.25, -58, S);
  // Security on the stairs: an arch to walk through, an X-ray, and the rail of the stairwell above.
  put(box(121.1, 121.3, S, S + 2.25, -36.6, -36, 'aero_panel'), box(122.9, 123.1, S, S + 2.25, -36.6, -36, 'aero_panel'), box(121.1, 123.1, S + 2.25, S + 2.5, -36.6, -36, 'aero_panel'), box(119, 120.2, S, S + 1.3, -38.5, -36, { all: 'aero_louvre', top: STEEL }, { texScale: 1 }));
  flight('n', 122.5, S, -40, h, 3);
  flight('s', 112, S, -80, h, 2);

  // Baggage: the sorting belts, carts, and the door to the apron.
  put(box(126, 127, S, S + 0.75, -72, -58, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }), box(130.5, 131.5, S, S + 0.75, -64, -56, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }), box(127, 130.5, S, S + 0.75, -59, -58, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }));
  bags(126.1, S + 0.75, -70.5, 2); bags(126.2, S + 0.75, -64, 1); bags(133.5, S, -73, 5); bags(125.2, S, -46.5, 4);
  prefab('cart', 131.5, -48.3, 88, S);
  find('cargo', 'w', 135.75, -63, S);
  find('cargo', 'e', 124.25, -56, S);
  find('toolbox', 's', -73.75, 133, S);
  find('locker', 'n', -43, 134, S);
  // Arrivals: the carousel, and a shop that is shut.
  put({ shape: 'cylinder', at: [130, S, -32], size: [7, 0.45, 5], sides: 14, tex: { all: STEEL, top: 'aero_belt' }, texScale: 1 }, { shape: 'cylinder', at: [130, S + 0.45, -32], size: [4, 1, 2.4], sides: 14, taper: 0.8, tex: 'aero_panel' });
  bags(127.4, S + 0.45, -31, 1); bags(132, S + 0.45, -33.4, 1);
  put(wallNS(-42, -35, 117, S, tall, [[-41, -38, 1, 2.75]], 'cidade_azulejo', 'cidade_azulejo'), wallEW(110.25, 117, -35.25, S, tall, [[112, 113.5, 0, 2.5]], 'cidade_azulejo', 'cidade_azulejo'), wallEW(110.25, 117.25, -42.25, S, tall, [[114, 115.5, 0, 2.5]], 'centro_limewash', 'cidade_azulejo'));
  put(box(112, 115, S, S + 1.75, -39.6, -38.9, 'favela_groceries', { texScale: 1.75 }));
  find('till', 'w', 117, -36.5, S);
  find('fridge', 'e', 110.25, -38, S);
  find('fridge', 'e', 110.25, -36.8, S);
  bench(114, S, -25, 0); bench(119, S, -25, 0);
  // The Militia's command, in what was the administration: maps, radios, bunks, and a cage for what they took.
  put(box(113, 117, S, S + 0.8, -80, -78, { all: 'favela_boards', top: 'favela_pictures' }, { texScale: 2 }), box(122, 125, S, S + 0.8, -88.5, -87.6, { all: STEEL }), box(122.3, 123.1, S + 0.8, S + 1.3, -88.4, -87.9, { all: 'ceiling', pz: 'aero_louvre' }, { texScale: 0.8 }), box(124, 124.6, S + 0.8, S + 1.2, -88.4, -87.9, 'favela_drain'));
  put(box(129, 129.06, S, S + tall, -88.75, -84, WIRE, { ...BARS, texScale: 2 }), box(129, 132, S, S + tall, -84, -83.94, WIRE, { ...BARS, texScale: 2 }), box(133.75, 135.75, S, S + tall, -84.5, -84.44, WIRE, { ...BARS, texScale: 2 }));
  for (const at of [-87.5, -85]) put(box(110.4, 112.4, S, S + 0.5, at, at + 0.9, { all: STEEL, top: 'centro_gravel' }), box(110.4, 112.4, S + 1.4, S + 1.5, at, at + 0.9, { all: STEEL, top: 'centro_gravel' }));
  find('safe', 's', -88.75, 130.5, S);
  find('locker', 's', -88.75, 132.5, S);
  find('cargo', 'w', 135.75, -87.5, S);
  find('files', 'w', 120, -87, S);
  find('files', 'w', 120, -85.5, S);

  // Upstairs --------------------------------------------------------------------------------------------------------------------
  const low = (a: number, b: number, c: number, d: number) => put(box(a, b, U, U + 1, c, d, rail, { texScale: 1 }));
  low(atrium[0] - 0.1, atrium[0], atrium[2], atrium[3]); low(atrium[1], atrium[1] + 0.1, atrium[2], atrium[3]); low(atrium[0], atrium[1], atrium[2] - 0.1, atrium[2]); low(atrium[0], atrium[1], atrium[3], atrium[3] + 0.1);
  low(A[0] - 0.1, A[0], A[2], A[3]); low(A[1], A[1] + 0.1, A[2], A[3]); low(A[0], A[1], A[3], A[3] + 0.1);
  low(B[1], B[1] + 0.1, B[2], B[3]); low(B[0], B[1], B[2] - 0.1, B[2]);
  put(
    wallEW(110.25, 135.75, -74, U, tall, [[115.5, 118, 0, 2.5], [129, 131, 0, 2.5]], 'cidade_walnut', 'favela_cream'),
    wallNS(-73.75, -43, 124, U, tall, [[-71, -67, 0, 3], [-60, -55, 0, 3], [-49, -45, 0, 3]], 'favela_cream', 'favela_cream'),
    wallEW(110.25, 119, -43, U, tall, [[115, 116.5, 0, 2.5]], 'favela_cream', 'centro_render'),
    wallNS(-43, -21.25, 119, U, tall, [[-30, -28.5, 0, 2.5]], 'centro_render', 'favela_cream'), wallEW(110.25, 119, -32.5, U, tall, [[112, 113.5, 0, 2.5]], 'centro_render', 'centro_render'),
  );
  // The lounge: rows of seats towards the glass, a bar in the middle.
  for (const [px, pz] of [[129.5, -71], [129.5, -66.5], [132.5, -55], [129.5, -53], [129.5, -49], [132.5, -45], [128, -38], [131.5, -38], [128, -33]]) bench(px, U, pz, 90);
  put(box(125.5, 126.1, U, U + 1.1, -64, -58.5, { all: 'cidade_walnut', top: 'cidade_marble' }), box(126.1, 129.5, U, U + 1.1, -64, -63.4, { all: 'cidade_walnut', top: 'cidade_marble' }));
  find('fridge', 'e', 124.25, -63, U);
  find('till', 's', -63.4, 127.5, U);
  find('drawer', 's', -73.75, 133, U);
  // First class in the north, offices in the south.
  put(box(122, 126, U, U + 0.5, -88.3, -87.3, 'favela_red_cement'), box(122, 126, U + 0.5, U + 1, -88.6, -88.3, 'favela_red_cement'), box(132, 133, U, U + 0.5, -82, -78, 'favela_red_cement'), box(123, 125, U, U + 0.45, -85.6, -84.6, 'cidade_walnut'), box(128, 134, U, U + 0.02, -87.5, -77, 'cidade_carpet', { collide: false }));
  find('fridge', 'n', -74, 125, U);
  find('safe', 's', -88.75, 131, U);
  find('drawer', 'w', 135.75, -76, U);
  for (const [px, pz] of [[113, -39.5], [113, -36], [115.5, -25]]) put(box(px, px + 2, U, U + 0.75, pz, pz + 0.9, { all: 'favela_boards', top: 'cidade_walnut' }), box(px + 0.5, px + 1.2, U + 0.75, U + 1.2, pz + 0.3, pz + 0.5, 'favela_drain'));
  find('files', 'e', 110.25, -41, U);
  find('files', 'w', 119, -34, U);
  find('safe', 'n', -21.25, 111.5, U);
  find('locker', 'w', 119, -24, U);

  // The bridges to the aircraft. At the end steps lead down to the apron.
  for (const from of bridges) {
    const to = from + 2.5, end = 148.5, skin: TexSet = { all: 'aero_panel', bottom: 'aero_panel' }, plane = from - 1.25;
    put(box(x[1], end, U - 0.3, U, from, to, { ...skin, top: 'cidade_carpet' }), box(x[1], end, U + 2.75, U + 3, from, to, { ...skin, bottom: 'favela_ceiling' }));
    for (const [side, gap] of [[from, [146.25, 147.5]], [to - 0.15, [146.25, 148.25]]] as [number, Range][]) {
      for (const [a, b] of [[x[1], gap[0]], [gap[1], end]]) {
        put(box(a, b, U, U + 1, side, side + 0.15, skin, { texScale: 3 }), box(a, b, U + 2, U + 2.75, side, side + 0.15, skin, { texScale: 3 }));
        for (let p = a; p < b - 0.1; p += 2.5) put(box(p, Math.min(b, p + 0.25), U + 1, U + 2, side, side + 0.15, STEEL, { texScale: 1 }));
      }
    }
    put(box(end - 0.15, end, U, U + 2.75, from + 0.15, to - 0.15, skin, { texScale: 3 }));
    // The bellows at the door, then the steps.
    put(box(146.25, 147.5, U - 0.3, U, plane, from, { all: 'ceiling', top: 'cidade_plate' }), box(146.25, 147.5, U + 2.1, U + 2.4, plane, from, 'ceiling'), box(146.1, 146.25, U - 0.3, U + 2.4, plane, from, 'ceiling'), box(147.5, 147.65, U - 0.3, U + 2.4, plane, from, 'ceiling'));
    put(box(146.25, 148.25, G, S, to, to + 4, 'favela_concrete'), stairs('n', 147.25, to + 2, 2, h, { all: STEEL, top: 'cidade_plate', pz: 'favela_riser' }, S));
    put(...[138.5, 144.5].flatMap((px) => [box(px, px + 0.5, G, U - 0.3, from + 1, from + 1.5, STEEL, { texScale: 1 })]));
    glow(141, U + 2.5, from + 1.25, 8, 10, '#dfe8d0', from < -50 ? 0.25 : undefined);
  }

  bulb(116, U, -71, h, 8); bulb(122, S, -56, h, 9); bulb(114, U, -44.5, h, 6, 0.3); bulb(122, S, -66, h, 9);
  glow(116, top - 0.6, -57, 26, 20, '#e6ecd8', 0.12);
  bulb(129, S, -67, h, 10); bulb(130, S, -52, h, 9, 0.3); bulb(127, S, -36, h, 10); bulb(114, S, -28, h, 9); bulb(113.5, S, -37, h, 6);
  bulb(115, S, -79, h, 8); bulb(125.5, S, -81, h, 9); bulb(133, S, -87, h, 5);
  bulb(130, U, -70, h, 9); bulb(130, U, -51, h, 9, 0.25); bulb(130, U, -36, h, 9); bulb(114.5, U, -38, h, 6); bulb(114.5, U, -27, h, 6, 0.3); bulb(129, U, -81, h, 8); bulb(116, U, -84, h, 6);

  // The command, and three who were waiting for their luggage.
  foe('militia', 115, S, -76.5, 180); foe('militia', 124, S, -85.5, 90); foe('militia', 127, S, -78, 270);
  f.sleepers([139, G, -52], [[129, S, -70, 90], [133, S, -45.5, 180]]);
  f.sleepers([108, S, -30], [[125, S, -25, 0]]);
  supply('rifle_ammo', 131, S, -86.3);
  supply('plate', 134, S, -86);
  supply('medkit', 134, U, -86.5);
  supply('pistol_ammo', 113.5, U, -23);
  supply('plate', 117.5, S, -77.2);

  /** A row of four seats, its back to -z before it is turned. */
  function bench(px: number, y: number, pz: number, yaw: number) {
    const a = (yaw * Math.PI) / 180, part = (dz: number, up: number, size: [number, number, number], tex: string): Block => ({ shape: 'box', at: [px + dz * Math.sin(a), y + up, pz + dz * Math.cos(a)], yaw, size, tex });
    put(part(0, 0.3, [2.6, 0.12, 0.55], 'favela_blue'), part(-0.3, 0.42, [2.6, 0.55, 0.08], 'favela_blue'), part(0, 0, [2.2, 0.3, 0.12], STEEL));
  }
}

/** Five flights up to the best view of the whole east. */
export function tower(f: Field) {
  const { S, put, find, foe, supply, bulb, entities, glow } = f;
  const [x0, x1, z0, z1] = [114, 121.5, -3.5, 4] as Rect, step = 3.5, floors = 5, mid = (z0 + z1) / 2, at = (n: number) => S + n * step;
  const A: Rect = [x0 + 0.5, x0 + 2, mid - step / 2, mid + step / 2], B: Rect = [x1 - 2, x1 - 0.5, mid - step / 2, mid + step / 2], inside = 'centro_render';
  for (let n = 0; n < floors; n++) {
    const y = at(n), tall = step - 0.25, out = n === floors - 1 ? 'aero_check' : n % 2 ? 'centro_limewash' : 'cidade_precast', up = n % 2 ? B : A;
    const slit: [number, number, number, number][] = n ? [[x0 + 3.25, x0 + 4.25, 1, 2.25]] : [];
    put(
      wallEW(x0, x1, z0, y, tall, n ? slit : [[116.5, 118.5, 0, 2.5]], out, inside), wallEW(x0, x1, z1 - 0.25, y, tall, slit, inside, out),
      wallNS(z0 + 0.25, z1 - 0.25, x0, y, tall, [], out, inside), wallNS(z0 + 0.25, z1 - 0.25, x1 - 0.25, y, tall, n ? [] : [[-0.5, 1, 0, 2.5]], inside, out),
    );
    for (const [a, b, c, d] of minus([x0, x1, z0, z1], [up])) put(box(a, b, y + tall, y + step, c, d, { all: 'cidade_precast', top: 'cidade_plate', bottom: 'favela_ceiling' }));
    put(...stairway(n % 2 ? 's' : 'n', (up[0] + up[1]) / 2, mid, 1.5, step, y));
    if (n) { // Keeps whoever comes up from stepping back into the well of the flight below.
      const below = n % 2 ? A : B, edge = n % 2 ? below[1] : below[0] - 0.1;
      put(box(edge, edge + 0.1, y, y + 1, below[2], below[3], rail, { texScale: 1 }));
    }
    bulb(x0 + 3.75, y, mid, step, 6, n === 2 ? 0.3 : undefined);
  }
  put(box(x0 + 0.25, x1 - 0.25, S, S + 0.02, z0 + 0.25, z1 - 0.25, 'aero_epoxy', { collide: false }));
  find('locker', 'w', x1 - 0.25, 2.8, S);
  find('files', 'w', x1 - 0.25, 3, at(2));
  find('toolbox', 's', z0 + 0.25, 117.75, at(3));
  // The cab: wider than the shaft, glass gone all around, desks below it.
  const C = at(floors), [a, b, c, d] = [x0 - 1.25, x1 + 1.25, z0 - 1.25, z1 + 1.25], head = C + 2.6;
  const brim = minus([a, b, c, d], [[x0, x1, z0, z1]]);
  for (const [p, q, r, s] of brim) put(box(p, q, C - 0.3, C, r, s, { all: 'aero_panel', top: 'cidade_plate' }));
  const sill: TexSet = { all: 'aero_panel', top: STEEL };
  put(box(a, b, C, C + 0.9, c, c + 0.2, sill, { texScale: 3 }), box(a, b, C, C + 0.9, d - 0.2, d, sill, { texScale: 3 }), box(a, a + 0.2, C, C + 0.9, c + 0.2, d - 0.2, sill, { texScale: 3 }), box(b - 0.2, b, C, C + 0.9, c + 0.2, d - 0.2, sill, { texScale: 3 }));
  for (const p of [a, (a + b) / 2 - 0.1, b - 0.2]) for (const r of [c, mid - 0.1, d - 0.2]) if (p === a || p === b - 0.2 || r !== mid - 0.1) put(box(p, p + 0.2, C + 0.9, head, r, r + 0.2, STEEL, { texScale: 1 }));
  put(box(a - 0.6, b + 0.6, head, head + 0.35, c - 0.6, d + 0.6, { all: 'aero_check', bottom: 'cidade_acoustic', top: 'favela_tin' }, { texScale: 4 }));
  put(box(x0 + 0.5, x1 - 2.5, C, C + 0.85, d - 1.1, d - 0.35, { all: 'aero_louvre', top: STEEL }, { texScale: 1 }), box(b - 1.1, b - 0.35, C, C + 0.85, z0, z1 - 0.5, { all: 'aero_louvre', top: STEEL }, { texScale: 1 }));
  for (const p of [115, 116.6]) put(box(p, p + 0.7, C + 0.85, C + 1.35, d - 0.8, d - 0.5, { all: 'favela_drain', nz: 'aero_louvre' }, { texScale: 0.7 }));
  // Rails around the well, open where the last flight arrives.
  put(box(A[1], A[1] + 0.1, C, C + 1, A[2], A[3], rail, { texScale: 1 }), box(A[0], A[1], C, C + 1, A[3], A[3] + 0.1, rail, { texScale: 1 }));
  find('safe', 's', c + 0.2, 121, C);
  find('files', 's', c + 0.2, 119.5, C);
  find('locker', 'e', a + 0.2, 4.2, C);
  glow(118.5, head - 0.5, mid, 9, 11, '#dfe8d0', 0.1);
  // Radar, aerials and the red lamp that is seen from the beach.
  put(box(117.6, 117.9, head + 0.35, head + 2.6, mid - 0.15, mid + 0.15, STEEL), { shape: 'box', at: [117.75, head + 2.6, mid], yaw: 25, size: [5, 1.1, 0.25], tex: 'chainlink_wall', texScale: 1 }, { shape: 'box', at: [117.75, head + 2.9, mid], yaw: 25, size: [0.4, 0.4, 1.2], tex: 'favela_coral' });
  for (const [p, r, high] of [[a + 0.3, c + 0.3, 5], [b - 0.3, d - 0.3, 4], [a + 0.3, d - 0.3, 3]]) put(box(p - 0.05, p + 0.05, head + 0.35, head + high, r - 0.05, r + 0.05, 'favela_tin', { collide: false }));
  entities.push({ type: 'light', at: [a + 0.3, head + 5.2, c + 0.3], color: '#ff3a2a', intensity: 8, radius: 9, bare: true, beacon: 140 });
  foe('militia', 119, C, 2.6, 270);
  supply('rifle_ammo', 120.5, C, -1);
  supply('plate', 117.5, at(3), 2.5);
}

/** A hall of sheet metal under a low gabled roof, its gate towards the apron. Returns the height of the eaves. */
function shed(f: Field, z: Range, floor: string, gate: Range, doors: [from: number, to: number][], sides: [dir: 'n' | 's', from: number, to: number][]) {
  const { S, put, shell } = f, x: Range = [109, 135], h = 7.5, top = S + h, [z0, z1] = z, mid = (z0 + z1) / 2, half = (z1 - z0) / 2 + 0.5;
  shell({
    x, z, h, bay: 6, sill: [5, 6.25], floors: [{ out: 'aero_hangar', in: 'aero_hangar', floor, top: 'favela_tin' }],
    holes: [[0, 'e', ...gate, 0, 6.25], ...doors.map(([a, b]): [number, 'w', number, number, number, number] => [0, 'w', a, b, 0, 3]), ...sides.map(([dir, a, b]): [number, 'n' | 's', number, number, number, number] => [0, dir, a, b, 0, 2.5])],
  });
  for (const s of [1, -1]) put({ shape: 'ramp', at: [122, top, mid + (s * half) / 2], yaw: s > 0 ? 0 : 180, size: [27, 2.25, half], tex: { all: 'aero_hangar', top: 'praia_sheet' } });
  // The gate's two leaves, pushed aside, on their rail.
  put(box(135, 135.3, S + 6.25, S + 6.6, z0 - 1, z1 + 1, STEEL, { texScale: 1 }), box(135.05, 135.25, S, S + 6.25, z0 + 0.25, gate[0] + 0.5, { all: 'aero_hangar', px: 'aero_hangar' }), box(135.05, 135.25, S, S + 6.25, gate[1] - 0.5, z1 - 0.25, 'aero_hangar'));
  for (const px of [115.5, 122, 128.5]) put(box(px - 0.15, px + 0.15, top - 0.9, top - 0.25, z0 + 0.25, z1 - 0.25, STEEL, { texScale: 1 }), ...[z0 + 0.25, z1 - 0.6].map((at) => box(px - 0.2, px + 0.2, S, top - 0.9, at, at + 0.35, STEEL, { texScale: 1 })));
  return top;
}

export function hangars(f: Field) {
  const { S, put, find, foe, supply, bulb, glow, prefab } = f;
  // The workshop: an aeroplane in pieces, a gallery with an office over the benches.
  {
    shed(f, [19, 39], 'aero_epoxy', [22.5, 35.5], [[30, 31.5]], [['s', 129, 131]]);
    prefab('teco', 127.5, 29, 12, S);
    const up = S + 3.25, [x0, x1, z0, z1] = [109.25, 115.25, 19.25, 38.75] as Rect;
    put(box(x0, x1, up - 0.25, up, z0, z1 - 4.5, { all: STEEL, top: 'cidade_plate', bottom: 'favela_ceiling' }, { texScale: 1 }), ...stairway('n', 114.25, z1 - 4.5 + 1.625, 2, 3.25, S));
    put(box(x0, 113.25, up, up + 1, z1 - 4.6, z1 - 4.5, rail, { texScale: 1 }), box(x1 - 0.1, x1, up, up + 1, 27, z1 - 4.5, rail, { texScale: 1 }), ...[21.5, 27, 33.5].map((at) => box(x1 - 0.25, x1, S, up - 0.25, at, at + 0.25, STEEL, { texScale: 1 })));
    put(wallNS(z0, 27, x1 - 0.25, up, 2.75, [[21, 25, 1, 2.25]], 'aero_panel', 'favela_cream'), wallEW(x0, x1 - 0.25, 26.75, up, 2.75, [[112, 113.5, 0, 2.25]], 'favela_cream', 'aero_panel'), box(x0, x1, up + 2.75, up + 2.95, z0, 27, { all: 'aero_panel', bottom: 'favela_ceiling' }));
    put(box(111, 113.5, up, up + 0.75, 21.5, 22.4, 'favela_boards'));
    find('safe', 's', z0, 110.5, up); find('files', 's', z0, 112.5, up); find('drawer', 'e', x0, 25, up); find('locker', 'e', x0, 29.5, up);
    // Benches below, an engine on its stand, a scaffold, drums.
    put(box(110, 110.9, S, S + 0.9, 21, 28, { all: 'favela_boards', top: STEEL }), box(109.3, 109.4, S + 1.2, S + 2.2, 21.5, 27.5, 'favela_tools', { texScale: 1, collide: false }));
    find('toolbox', 's', z0, 113.5, S); find('toolbox', 's', z0, 118, S); find('toolbox', 's', z0, 119.2, S); find('cargo', 'n', 38.75, 123, S);
    put({ shape: 'cylinder', at: [120.5, S + 0.8, 25], yaw: 20, size: [2.6, 1.6, 1.6], sides: 12, lying: true, taper: 0.7, tex: { all: 'aero_skin', nx: 'ceiling', px: 'ceiling' } }, { shape: 'box', at: [120.5, S, 25], yaw: 20, size: [2, 0.85, 0.9], tex: STEEL });
    for (const [px, pz] of [[120, 34.5], [123, 34.5], [120, 36.3], [123, 36.3]]) put(box(px, px + 0.12, S, S + 2.2, pz, pz + 0.12, 'porto_gold'));
    put(box(119.9, 123.25, S + 2.1, S + 2.2, 34.4, 36.5, 'favela_boards'), woodCrate(132.5, S, 21, 10, 1.25), crate(131, S, 20.6, 30), ...[0, 1, 2].map((i): Block => ({ shape: 'cylinder', at: [126.5 + i * 0.75, S, 20], size: [0.65, 0.95, 0.65], sides: 9, tex: i === 1 ? 'centro_rust' : 'aero_fuel' })));
    bulb(112.5, S, 30, 3.25, 7, 0.2); bulb(112, up, 23.5, 2.9, 6); glow(123, S + 6.3, 29, 22, 18, '#e6ecd8', 0.1);
    foe('possessed', 118.5, S, 30, 90);
    supply('pistol_ammo', 111.8, up + 0.75, 21.9); supply('medkit', 110.4, S + 0.9, 24);
  }
  // The barracks: bunks, a cage of weapons, a range of sandbags.
  {
    shed(f, [49, 69], 'aero_epoxy', [52, 64], [[57.5, 59]], [['s', 119, 121], ['n', 129, 131]]);
    for (const pz of [51, 54, 57]) for (const px of [113, 118]) put(...[0, 1.3].map((y) => box(px, px + 2.1, S + y + (y ? 0 : 0.3), S + y + 0.4, pz, pz + 0.95, { all: STEEL, top: 'centro_gravel' })), ...[px, px + 2].flatMap((p) => [pz, pz + 0.85].map((q) => box(p, p + 0.1, S, S + 1.8, q, q + 0.1, STEEL))));
    put(wallEW(109.25, 124, 60, S, 3, [[116, 118, 0, 2.5]], 'plywood', 'plywood'));
    const bars = { ...BARS, texScale: 2 };
    put(box(115, 115.06, S, S + 3, 60.25, 63.5, WIRE, bars), box(115, 115.06, S, S + 3, 65.5, 68.75, WIRE, bars), box(109.25, 115, S + 3, S + 3.06, 60.25, 68.75, 'chainlink_wall', { texScale: 2 }));
    find('locker', 'e', 109.25, 62, S); find('locker', 'e', 109.25, 63.2, S); find('cargo', 'e', 109.25, 65.5, S); find('cargo', 'n', 68.75, 112.5, S); find('locker', 's', 49.25, 111, S); find('locker', 's', 49.25, 112.2, S);
    find('fridge', 'w', 134.75, 66.5, S);
    put(box(118, 122, S, S + 0.8, 63, 64.2, 'favela_boards'), box(118, 122, S, S + 0.45, 61.9, 62.4, 'favela_boards'), box(118, 122, S, S + 0.45, 64.8, 65.3, 'favela_boards'));
    prefab('jeep', 129, 57, 188, S); prefab('sandbags', 127.5, 66.3, 0, S); prefab('sandbags', 125.3, 63.5, 90, S);
    put(woodCrate(132.8, S, 51, 5, 1.25), woodCrate(131.3, S, 50.6, 20, 1.25), woodCrate(132.6, S + 1.25, 50.9, 30, 1.25));
    bulb(116.5, S, 56, 7.25, 12); bulb(112, S, 64.5, 3.2, 6); glow(126, S + 6.3, 59, 22, 18, '#ffcf8a');
    foe('militia', 123, S, 55, 270); foe('militia', 124, S, 66.5, 0); foe('militia', 117, S, 66.5, 90); foe('militia', 126, S, 53, 270);
    supply('rifle_ammo', 112.3, S, 63.5); supply('plate', 113.5, S, 66); supply('plate', 120, S + 0.8, 63.6); supply('medkit', 119.5, S, 59);
  }
}

/** Air cargo: racks and containers between the apron and the service lane, an office on a gallery. Its doors face both. */
export function cargoTerminal(f: Field) {
  const { S, G, put, find, supply, shell, bulb, glow } = f, x: Range = [113, 152], z: Range = [92, 111], h = 7, top = S + h, up = S + 3.25;
  shell({
    x, z, h, bay: 6, sill: [4.75, 6], floors: [{ out: 'aero_panel', in: 'aero_hangar', floor: 'aero_epoxy', top: 'favela_tin' }],
    holes: [[0, 'n', 121, 125, 0, 4], [0, 'n', 140, 144, 0, 4], [0, 's', 117, 121, 0, 4], [0, 's', 130, 134, 0, 4], [0, 'e', 98, 101, 0, 3.5], [0, 'w', 104, 106]],
  });
  put(box(112.8, 152.2, top, top + 1, 110.8, 111.2, 'aero_check', { texScale: 4 }), box(112.8, 152.2, top, top + 1, 91.8, 92.2, 'aero_check', { texScale: 4 }));
  // Canopies over the docks, towards the lane and the beach's streets.
  for (const at of [119, 132]) put(box(at - 3, at + 3, S + 4.25, S + 4.5, 111, 113, 'aero_panel'));
  for (const at of [123, 142]) put(box(at - 3, at + 3, S + 4.25, S + 4.5, 90, 92, 'aero_panel'));
  // Racks along the middle: shelves at two heights, loaded unevenly.
  for (const px of [126, 136]) {
    for (const p of [px, px + 3.9, px + 7.8]) for (const q of [100.5, 102.3]) put(box(p, p + 0.15, S, S + 4.5, q, q + 0.15, 'porto_gold'));
    for (const y of [0.2, 2]) put(box(px, px + 7.95, S + y, S + y + 0.12, 100.5, 102.45, { all: STEEL, top: 'favela_boards' }));
    for (const [dx, y, w, high] of [[0.4, 0.32, 1.4, 1.3], [2.1, 0.32, 1.5, 1], [4.4, 0.32, 1.3, 1.4], [6.2, 0.32, 1.3, 1.2], [0.5, 2.12, 1.6, 1.2], [4.6, 2.12, 1.4, 1.5], [6.3, 2.12, 1.2, 0.9]]) put(box(px + dx, px + dx + w, S + y, S + y + high, 100.8, 102.1, (dx * 10 + px) % 3 < 1 ? 'plywood' : 'favela_crates', { texScale: 1.25 }));
  }
  const can = (px: number, pz: number, yaw: number, tex: string, y = 0) => put({ shape: 'box', at: [px, S + y, pz], yaw, size: [6, 2.5, 2.5], tex: { all: tex, top: 'praia_rust', ...(tex === 'porto_blue' && { px: 'porto_doors', nx: 'porto_doors' }) }, texScale: 2.5 });
  can(148.5, 106.5, 88, 'porto_blue'); can(132, 94.5, 2, 'porto_red'); can(132.3, 94.5, 0, 'porto_gold', 2.5);
  // The belt from one dock to the other.
  put(box(122.5, 123.5, S, S + 0.7, 96, 107, { all: STEEL, top: 'aero_belt' }, { texScale: 1 }), woodCrate(123, S + 0.7, 99, 15, 0.8), crate(123, S + 0.7, 103, 5, 0.7));
  for (const [px, pz, yaw, size] of [[139, 108, 10, 1.25], [140.4, 108.3, 35, 1.25], [127, 107.8, 5, 1], [146, 94, 20, 1.25], [128, 98, 45, 0.75]]) put(woodCrate(px, S, pz, yaw, size));
  // The office over the western end.
  put(box(113.25, 119.5, up - 0.25, up, 92.25, 101, { all: STEEL, top: 'cidade_plate', bottom: 'favela_ceiling' }, { texScale: 1 }), ...stairway('n', 118.5, 101 + 1.625, 2, 3.25, S), wallNS(92.25, 98, 119.25, up, 2.75, [[94, 96.5, 1, 2.25]], 'aero_panel', 'aero_panel'), wallEW(113.25, 119.5, 98, up, 2.75, [[117.5, 119, 0, 2.25]], 'favela_cream', 'aero_panel'));
  put(box(113.25, 119.5, up + 2.75, up + 2.95, 92.25, 98.25, { all: 'aero_panel', bottom: 'favela_ceiling' }), box(113.25, 117.5, up, up + 1, 100.9, 101, rail, { texScale: 1 }), box(119.4, 119.5, up, up + 1, 98.25, 101, rail, { texScale: 1 }), ...[98, 100.75].map((at) => box(119.25, 119.5, S, up - 0.25, at, at + 0.25, STEEL, { texScale: 1 })));
  put(box(115, 117.2, up, up + 0.75, 94.5, 95.4, 'favela_boards'));
  find('safe', 's', 92.25, 114.5, up); find('files', 's', 92.25, 116, up); find('files', 'e', 113.25, 96.8, up);
  find('cargo', 's', 92.25, 137, S); find('cargo', 's', 92.25, 149.5, S); find('cargo', 'n', 110.75, 137, S); find('cargo', 'n', 110.75, 124.5, S); find('toolbox', 'e', 113.25, 95, S); find('locker', 'e', 113.25, 108, S);
  bulb(116, up, 95.5, 2.9, 6); bulb(116, S, 97, 3.25, 6, 0.3); glow(127, S + 6.2, 97.5, 18, 17, '#e6ecd8', 0.15); glow(143, S + 6.2, 105, 18, 17, '#e6ecd8');
  glow(119, S + 4, 112.5, 14, 13, '#ffcf8a'); glow(142, S + 4, 90.5, 14, 13, '#ffcf8a', 0.2);

  f.sleepers([131, G, 115], [[127.5, S, 104.5, 0]]);
  f.sleepers([142, G, 88], [[138, S, 97.5, 90]]);
  f.entities.push({ type: 'nest', at: [115.5, S, 94], emergeAt: [119, G, 115], routes: [[104, G, 114], [99, G, 70], [109, G, 135], [150, G, 116], [162, G, 134]] });
  supply('rifle_ammo', 114.2, up, 99.5); supply('pistol_ammo', 126.3, S, 95.4); supply('medkit', 150.6, S, 96); supply('plate', 116, up + 0.75, 95);
}
