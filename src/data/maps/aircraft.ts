import type { Block } from '../../world/mapFormat';
import { box, type Tex } from './kit';

/**
 * Aircraft and the vehicles that serve them, as prefabs. They stand on y 0 and point towards -x. Cabins are hollow, so their hulls are
 * made of plates. Noses, tails and engines are lying cylinders.
 */
const SKIN: Tex = 'aero_skin', DARK = 'favela_drain', STEEL = 'cidade_steel', THIN = { collide: false };

/** A lying cylinder from x0 to x1 around the height `mid`. It narrows towards +x, or towards -x with `nose`. */
function tube(x0: number, x1: number, mid: number, z: number, high: number, wide: number, tex: Tex, { sides = 10, taper = 1, rise = 0, nose = false } = {}): Block {
  return { shape: 'cylinder', at: [(x0 + x1) / 2, mid - high / 2, z], yaw: nose ? 180 : 0, size: [x1 - x0, high, wide], sides, taper, rise, lying: true, tex };
}
/** Wheels in a row across, `r` their radius. */
const wheel = (x: number, z: number, r: number, wide = 0.35): Block => ({ shape: 'cylinder', at: [x, 0, z], yaw: 90, size: [wide, r * 2, r * 2], sides: 10, lying: true, tex: 'ceiling' });
/** A slab seen from above, mirrored to the other wing with `side`. */
const plate = (points: [number, number][], y: number, height: number, side: 1 | -1, tex: Tex = SKIN): Block =>
  ({ shape: 'prism', at: [0, y, 0], points: points.map(([x, z]): [number, number] => [x, z * side]), height, tex });
/** An upright fin, its front edge leaning back over `lean` metres. */
const fin = (x0: number, x1: number, lean: number, y0: number, y1: number, tex: Tex): Block[] => [
  { shape: 'ramp', at: [x0 + lean / 2, y0, 0], yaw: -90, size: [0.3, y1 - y0, lean], tex }, box(x0 + lean, x1, y0, y1, -0.15, 0.15, tex),
];
/** The roof of a hull: flat in the middle, sloping to both sides. */
const vault = (x0: number, x1: number, y: number, half: number, rise: number, tex: Tex = SKIN): Block[] => [
  box(x0, x1, y + rise - 0.2, y + rise, -half + rise, half - rise, { all: tex as string, bottom: 'favela_ceiling' }),
  ...[1, -1].map((s): Block => ({ shape: 'ramp', at: [(x0 + x1) / 2, y, s * (half - rise / 2)], yaw: s > 0 ? 0 : 180, size: [x1 - x0, rise, rise], tex })),
];

/** Height of an airliner's cabin floor, level with the terminal's upper storey. */
export const CABIN = 4.125;
const HALF = 1.75, SILL = CABIN + 0.9, LINTEL = CABIN + 1.55, EAVES = CABIN + 1.9;
/** The cabin between two bulkheads: floor, sides with their windows gone, roof. `doors`: gaps by side, from and to. */
function cabin(x0: number, x1: number, livery: string, doors: [side: 1 | -1, from: number, to: number][]): Block[] {
  const out: Block[] = [
    box(x0, x1, CABIN - 1.1, CABIN, -1.2, 1.2, { all: 'aero_skin', top: 'cidade_carpet' }), ...[1, -1].map((s) => box(x0, x1, CABIN - 0.6, CABIN, Math.min(s * 1.2, s * HALF), Math.max(s * 1.2, s * HALF), { all: 'aero_skin', top: 'cidade_carpet' })),
    ...vault(x0, x1, EAVES, HALF, 0.55),
  ];
  for (const s of [1, -1] as const) {
    const z: [number, number] = s > 0 ? [HALF - 0.12, HALF] : [-HALF, -HALF + 0.12];
    const gaps = doors.filter((d) => d[0] === s).sort((a, b) => a[1] - b[1]), cuts = [x0, ...gaps.flatMap((d) => [d[1], d[2]]), x1];
    for (let i = 0; i < cuts.length; i += 2) {
      const [a, b] = [cuts[i], cuts[i + 1]];
      if (b - a < 0.05) continue;
      out.push(box(a, b, CABIN, SILL, ...z, { all: livery, nz: s > 0 ? 'favela_cream' : livery, pz: s > 0 ? livery : 'favela_cream' }), box(a, b, LINTEL, EAVES, ...z, SKIN));
      const n = Math.max(1, Math.round((b - a) / 1.75));
      for (let k = 0; k <= n; k++) {
        const at = a + ((b - a - 0.45) * k) / n;
        out.push(box(at, at + 0.45, SILL, LINTEL, ...z, SKIN));
      }
    }
  }
  return out;
}
/** Two seats on either side of the aisle. */
const seats = (from: number, to: number, skip: number[] = []): Block[] => {
  const out: Block[] = [];
  for (let x = from, i = 0; x <= to; x += 1.25, i++) for (const s of [1, -1]) {
    if (skip.includes(i * 2 + (s > 0 ? 1 : 0))) continue;
    const z: [number, number] = s > 0 ? [0.55, 1.6] : [-1.6, -0.55];
    out.push(box(x, x + 0.5, CABIN, CABIN + 0.45, ...z, 'favela_blue'), box(x + 0.5, x + 0.65, CABIN, CABIN + 1.05, ...z, 'favela_blue'));
  }
  return out;
};
const jet = (z: number, x: number, paint: string): Block[] => [
  tube(x, x + 2.2, 1.95, z, 1.7, 1.7, paint, { sides: 12 }), tube(x + 2.2, x + 3.4, 1.95, z, 1.7, 1.7, SKIN, { sides: 12, taper: 0.55 }),
  tube(x - 0.03, x, 1.95, z, 1.35, 1.35, 'ceiling', { sides: 12 }), box(x + 0.6, x + 2.8, 2.7, 3.15, z - 0.15, z + 0.15, SKIN),
];

/** An airliner, 29 m long. Doors: front and back on its +z side, and one over each wing. */
function airliner(livery: string): Block[] {
  return [
    ...cabin(-9, 8, livery, [[1, -7.75, -6.5], [1, 6, 7.25], [1, 0.25, 1.5], [-1, 0.25, 1.5]]),
    tube(-13, -9, 4.65, 0, 3.4, 3.45, SKIN, { taper: 0.34, rise: -0.45, nose: true }), box(-11.35, -10.2, 4.95, 5.5, -1.06, 1.06, DARK),
    box(-9.1, -8.95, CABIN, EAVES + 0.3, -1.7, 1.7, { all: 'favela_cream' }), box(7.95, 8.1, CABIN, EAVES + 0.3, -1.7, 1.7, { all: 'favela_cream' }),
    tube(8, 16.5, 4.65, 0, 3.4, 3.45, SKIN, { taper: 0.22, rise: 1 }),
    ...fin(10.5, 16.5, 3, 6, 11, livery),
    ...[1, -1].flatMap((s) => [
      plate([[-2.5, 1.2], [3.5, 1.2], [6.2, 13], [4.6, 13]], CABIN - 0.85, 0.35, s as 1 | -1), plate([[13, 0.3], [15.8, 0.3], [17, 4.8], [15.8, 4.8]], 5.5, 0.2, s as 1 | -1),
      box(4.6, 6.2, CABIN - 0.5, CABIN + 0.5, s * 13 - 0.06, s * 13 + 0.06, livery),
      box(2, 2.3, 0.6, CABIN - 0.8, s * 2.3 - 0.15, s * 2.3 + 0.15, STEEL), wheel(1.6, s * 2.3, 0.55, 0.9), wheel(2.75, s * 2.3, 0.55, 0.9),
      ...jet(s * 5, -2.6, livery),
    ]),
    box(-9.9, -9.7, 0.5, 3.2, -0.12, 0.12, STEEL), wheel(-9.8, 0.3, 0.42, 0.25), wheel(-9.8, -0.3, 0.42, 0.25),
    ...seats(-5.5, 5.2, [3, 9, 12]),
    // Lockers over the seats, and the galley behind the cockpit.
    ...[1, -1].map((s) => box(-6, 6, LINTEL + 0.15, EAVES + 0.1, s > 0 ? 1.15 : -1.62, s > 0 ? 1.62 : -1.15, 'favela_cream')),
    box(-8.9, -8.2, CABIN, CABIN + 1.9, -1.6, -0.5, { all: STEEL, px: 'aero_louvre' }, { texScale: 1 }),
  ];
}

/** A propeller, its blades standing still. */
const propeller = (x: number, y: number, z: number, r: number): Block[] => [
  tube(x - 0.5, x, y, z, 0.6, 0.6, 'favela_red_cement', { sides: 8, taper: 0.3, nose: true }),
  box(x - 0.2, x - 0.12, y - r, y + r, z - 0.14, z + 0.14, DARK, THIN), box(x - 0.2, x - 0.12, y - 0.14, y + 0.14, z - r, z + r, DARK, THIN),
];
/** Height of the freighter's hold, and where its ramp meets the ground. */
export const HOLD = { y: 1.25, from: -4, to: 7, foot: 11.5 };

/** The Militia's freighter, 24 m long, four propellers and a ramp at the back that is down. */
const freighter: Block[] = (() => {
  const { y, from, to, foot } = HOLD, hull: Tex = { all: 'aero_skin', nz: 'aero_skin' }, top = y + 2.5;
  return [
    box(from, to, 0.5, y, -1.5, 1.5, { all: 'aero_skin', top: 'cidade_plate' }, { texScale: 1 }), ...[1, -1].map((s) => box(from, to, 0.75, top, s > 0 ? 1.5 : -1.75, s > 0 ? 1.75 : -1.5, hull)),
    ...vault(from, to, top, 1.75, 0.65), box(from - 0.15, from, 0.75, top + 0.5, -1.7, 1.7, { all: 'aero_skin', px: 'aero_louvre' }),
    { shape: 'ramp', at: [(to + foot) / 2, 0, 0], yaw: 90, size: [3, y, foot - to], tex: { all: 'aero_skin', top: 'cidade_plate' }, texScale: 1 },
    tube(-8.2, from - 0.1, 2.45, 0, 3.7, 3.5, SKIN, { taper: 0.36, rise: -0.55, nose: true }), box(-6.6, -5.3, 2.85, 3.45, -1.16, 1.16, DARK), box(-5.6, -4.9, 3.3, 3.85, -0.95, 0.95, DARK),
    tube(to, 15.5, top + 0.15, 0, 1, 3.3, SKIN, { taper: 0.3, rise: 0.6 }),
    ...fin(11.5, 15.4, 2.2, top + 0.6, top + 5.4, { all: 'aero_skin' }), box(13.72, 15.42, top + 4, top + 5, -0.17, 0.17, 'favela_red_cement', THIN),
    ...[1, -1].flatMap((s) => [
      plate([[-1.2, 0], [2.6, 0], [2, 14], [0, 14]], top + 0.66, 0.35, s as 1 | -1), plate([[12.8, 0], [15.2, 0], [15, 5], [13.8, 5]], top + 1, 0.2, s as 1 | -1),
      box(-0.5, 4.5, 0.4, 1.75, s > 0 ? 1.75 : -2.4, s > 0 ? 2.4 : -1.75, SKIN), wheel(0.9, s * 2.05, 0.5, 0.5), wheel(3, s * 2.05, 0.5, 0.5),
      ...[4.8, 9].flatMap((z) => [tube(-2.6, 1.4, top + 0.45, s * z, 1.1, 1, SKIN), ...propeller(-2.6, top + 0.45, s * z, 1.9)]),
      // Folding seats along the sides, out of the way.
      box(-3, 3.5, y + 0.4, y + 0.46, s > 0 ? 1.05 : -1.48, s > 0 ? 1.48 : -1.05, 'feira_red', THIN),
    ]),
    box(-6.1, -5.9, 0.4, 1, -0.1, 0.1, STEEL), wheel(-6, 0.25, 0.4, 0.22), wheel(-6, -0.25, 0.4, 0.22),
  ];
})();

/** A bush plane with its wing on top, whole this time. */
const teco: Block[] = [
  box(-1.6, 1.2, 0.7, 1.5, -0.6, 0.6, 'favela_ochre'), box(-1, 0.9, 1.5, 2.1, -0.55, 0.55, { all: DARK, top: 'favela_ochre' }), tube(-3, -1.6, 1.15, 0, 0.95, 1.1, 'favela_ochre', { taper: 0.6, nose: true }),
  ...propeller(-3, 1.15, 0, 0.95), tube(1.2, 5, 1.2, 0, 1, 1.1, 'favela_ochre', { taper: 0.25, rise: 0.25 }), ...fin(3.8, 5.1, 0.7, 1.4, 2.7, 'favela_red_cement'),
  box(-0.9, 0.6, 2.1, 2.25, -5, 5, 'favela_ochre'), box(-0.9, 0.6, 2.09, 2.26, 3.6, 4.1, 'favela_red_cement'), box(-0.9, 0.6, 2.09, 2.26, -4.1, -3.6, 'favela_red_cement'), box(4.1, 5, 1.45, 1.53, -1.7, 1.7, 'favela_ochre'),
  ...[1, -1].flatMap((s) => [wheel(-0.9, s * 0.95, 0.35, 0.2), box(-0.95, -0.85, 0.35, 0.9, s * 0.75 - 0.05, s * 0.75 + 0.05, STEEL)]), wheel(4.7, 0, 0.18, 0.12), box(4.65, 4.75, 0.2, 1, -0.05, 0.05, STEEL),
];

/** An airliner's middle, without wings or wheels, lying on its belly. Both ends are torn open. */
const lifted = (b: Block, y: number): Block => ({ ...b, at: [b.at[0], b.at[1] + y, b.at[2]] });
const wreckage: Block[] = [
  ...cabin(-6, 6, 'favela_coral', [[-1, -1, 1]]), ...seats(-4.5, 5, [1, 4, 5, 10, 13, 14]),
  ...[-6, 5.9].flatMap((x) => [-0.9, 0.2, 1].map((z, i) => box(x - 0.25 + i * 0.1, x + 0.3, EAVES + 0.35, EAVES + 0.5, z - 0.2, z + 0.15, 'centro_rust', THIN))),
].map((b) => lifted(b, 1.1 - CABIN));
const wreckedTail: Block[] = [
  tube(0, 8.5, 1.6, 0, 3.4, 3.45, 'centro_rust', { taper: 0.22, rise: 1 }), ...fin(2.5, 8.5, 3, 3, 8, 'favela_coral'), plate([[5, 0.3], [7.8, 0.3], [9, 4.8], [7.8, 4.8]], 2.5, 0.2, 1, 'centro_rust'),
];

/** A lorry's cab towards -x. */
const cab = (paint: string): Block[] => [box(-3.4, -1.8, 0.45, 1.5, -1, 1, paint), box(-3.1, -1.8, 1.5, 2.3, -0.95, 0.95, { all: DARK, top: paint }), box(-3.5, -3.4, 0.4, 0.7, -1, 1, DARK), ...[1, -1].map((s) => wheel(-2.7, s * 0.9, 0.45, 0.3))];

export const aircraft: Record<string, Block[]> = {
  airliner: airliner('favela_blue'),
  airliner_red: airliner('favela_coral'),
  freighter, teco, wreckage, wreckedTail,
  /** Kerosene on wheels. */
  fuelTruck: [
    ...cab('favela_ochre'), box(-1.8, 3.9, 0.55, 0.8, -0.9, 0.9, DARK), tube(-1.6, 3.8, 1.75, 0, 1.9, 2.1, 'aero_fuel', { sides: 12 }), box(-1, 3.2, 2.68, 2.78, -0.25, 0.25, 'cidade_plate'),
    ...[1.7, 3].flatMap((x) => [1, -1].map((s) => wheel(x, s * 0.9, 0.45, 0.35))), box(3.8, 4, 0.7, 1.4, -0.8, 0.8, 'hazard_stripe', { texScale: 0.7 }),
  ],
  /** Passenger steps on a lorry, 4 m high, for an airliner's door towards +x. */
  steps: [
    { shape: 'stairs', at: [0, 0, 0], yaw: -90, size: [1.6, 4, 4], steps: 16, tex: { all: 'aero_skin', top: 'cidade_plate', pz: 'favela_riser' }, texScale: 1 }, box(2, 3.2, 3.75, 4, -0.8, 0.8, { all: STEEL, top: 'cidade_plate' }, { texScale: 1 }),
    ...[1, -1].flatMap((s) => [box(2, 2.1, 0, 3.75, s * 0.75 - 0.05, s * 0.75 + 0.05, STEEL), box(2, 3.2, 4, 5, s * 0.85 - 0.05, s * 0.85 + 0.05, STEEL, { blocksShots: false })]),
  ],
  /** What pulls the baggage carts, and one of them, loaded. */
  tug: [box(-1.3, 1.3, 0.35, 0.95, -0.7, 0.7, 'favela_ochre'), box(0.2, 0.4, 0.95, 1.5, -0.55, 0.55, DARK), box(-0.5, 0.1, 0.95, 1.1, -0.5, 0.5, DARK), ...[-0.85, 0.85].flatMap((x) => [1, -1].map((s) => wheel(x, s * 0.6, 0.32, 0.22)))],
  cart: [
    box(-1.3, 1.3, 0.4, 0.55, -0.75, 0.75, STEEL), box(-1.3, -1.2, 0.55, 1.9, -0.75, 0.75, STEEL), box(1.2, 1.3, 0.55, 1.9, -0.75, 0.75, STEEL), box(-1.35, 1.35, 1.9, 2, -0.8, 0.8, 'praia_canvas'),
    box(-1.1, -0.3, 0.55, 1.15, -0.55, 0.5, 'favela_coral'), box(-0.2, 0.7, 0.55, 1, -0.5, 0.55, 'favela_boards'), box(-0.9, 0.2, 1.1, 1.5, -0.4, 0.4, 'favela_blue'), ...[-0.9, 0.9].flatMap((x) => [1, -1].map((s) => wheel(x, s * 0.65, 0.22, 0.15))),
  ],
};
