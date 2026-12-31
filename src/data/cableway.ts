import type { Block, V3 } from '../world/mapFormat';
import { box, stairs, type Tex } from './maps/kit';

/**
 * The cable car: how it runs, how its line is laid over a map, and what its parts look like. A map only says where the two
 * stations stand (`cableway` in the MapDef). The direction, the height of the cables, the pylons and the trees that have to go
 * all follow from that and from what stands below, so a station can be moved by changing its coordinates.
 */
export const CABLEWAY = {
  /** Cruising speed, m/s. Slower than a sprint: the way over the hill is for the view and for choosing where to get off. */
  speed: 7,
  /** Speeding up and slowing down, m/s per second. */
  accel: 1.1,
  /** Seconds a cabin waits in a station, and how long before leaving the bell rings. */
  wait: 12,
  bell: 2.5,

  /** From the middle of the line to each of its two cables, metres. The platform lies in between. */
  track: 3,
  /** From a cabin's floor up to its cable. Leaves room to stand on the roof below the pylons' arms. */
  hang: 5.4,

  /** Least height of a cabin's floor above whatever it passes over. */
  clearance: 3,
  /** A forest counts as this high, so cabins pass just above most crowns. Trees that reach higher are left out. */
  canopy: 17,
  /** Close to a station that isn't possible: the cabins sink into a cut through the trees, this many metres per metre. */
  sink: 0.42,
  /** Kept free beside a cabin when looking for what it passes. */
  beside: 0.9,
  /** Steepest cable that is accepted, metres per metre. Steeper means the stations stand too close to something high. */
  steepest: 0.6,
  /** How far a cable hangs through between two pylons, as a share of the distance. */
  sag: 0.018,
  /** Its bends at the pylons are rounded over this many metres to either side, so the floor never jolts. */
  bend: 5,

  /** Metres between pylons, roughly. Each stands at the best place within `shift` of its turn. */
  span: 48,
  shift: 15,
  /** Half the width of a pylon's foot, and of the flat ground it would like around it so people can pass. */
  foot: 0.8,
  passage: 2.2,
  /** And from everything else a map places: starts, finds, enemies, lamps. */
  apart: 2.5,

  /** Seconds between two sounds of the running cable, and how much of all its sounds is left for whoever rides along. */
  hum: 1.1,
  inside: 0.55,
  /** Radius of the clearing a station gets in a forest. */
  clearing: 9,
  /** Seen this far away: the lamps in the cabins, and the red ones on the pylons. */
  beacon: { cabin: 110, pylon: 130 },
};

/** Half the size of a cabin's floor: across and along the line. And its height, from the floor to the top of the roof. */
export const CABIN = { x: 1.1, z: 1.7, height: 2.6, lamp: 2.15 };

/** Everything below is in a station's, pylon's or cabin's own space: x across the line, y up, -z along it. */
const STEEL = 'favela_tin', RUST = 'centro_rust', CONCRETE = 'favela_concrete';
const drawn = { collide: false };

/** Cut corners at the front and the back: this far along the ends and the sides. */
const CUT = { x: 0.45, z: 0.5 };
const outline = (grow = 0): [number, number][] => {
  const { x, z } = CABIN, a = x + grow, b = z + grow;
  return [[-a, -b + CUT.z], [-a + CUT.x, -b], [a - CUT.x, -b], [a, -b + CUT.z], [a, b - CUT.z], [a - CUT.x, b], [-a + CUT.x, b], [-a, b - CUT.z]];
};

/**
 * A cabin, open all around: low walls to jump over and a doorway without a door on either side. Its origin is on the floor.
 * `side` is 1 or -1: the arm it hangs from passes the pylons on the outside.
 */
export function cabinBlocks(side: 1 | -1, paint: string): Block[] {
  const { x, z } = CABIN, { hang } = CABLEWAY, thick = 0.1, wall = 0.78, door = 0.7, top = 2.4;
  const skin: Tex = { all: paint, top: STEEL };
  const slant = Math.hypot(CUT.x, CUT.z), turn = (Math.atan2(CUT.z, CUT.x) * 180) / Math.PI;
  const out = side * (CABLEWAY.beside * 0.5);
  const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx, sz] as const));
  return [
    { shape: 'prism', at: [0, -0.18, 0], points: outline(), height: 0.18, tex: { all: paint, top: 'lab_panel', bottom: STEEL } },
    { shape: 'prism', at: [0, -0.3, 0], points: outline(-0.18), height: 0.12, tex: RUST },
    // Ends, slanted corners, and the sides beside the doorways.
    ...[-1, 1].map((s) => box(-x + CUT.x, x - CUT.x, 0, wall, Math.min(s * z, s * (z - thick)), Math.max(s * z, s * (z - thick)), skin)),
    ...corners.map(([sx, sz]): Block => ({
      shape: 'box', at: [sx * (x - CUT.x / 2 - 0.035), 0, sz * (z - CUT.z / 2 - 0.035)], yaw: sx * sz * turn, size: [slant, wall, thick], tex: skin,
    })),
    ...corners.map(([sx, sz]) => box(Math.min(sx * x, sx * (x - thick)), Math.max(sx * x, sx * (x - thick)), 0, wall, Math.min(sz * door, sz * (z - CUT.z)), Math.max(sz * door, sz * (z - CUT.z)), skin)),
    // A stripe around it, and posts up to the roof.
    ...[-1, 1].map((s) => box(-x + CUT.x, x - CUT.x, 0.4, 0.55, Math.min(s * z, s * (z + 0.015)), Math.max(s * z, s * (z + 0.015)), 'favela_cream', drawn)),
    ...corners.flatMap(([sx, sz]) => [
      box(sx * (x - 0.05) - 0.05, sx * (x - 0.05) + 0.05, 0, top, sz * door - 0.05, sz * door + 0.05, STEEL),
      box(sx * (x - CUT.x) - 0.05, sx * (x - CUT.x) + 0.05, wall, top, sz * (z - 0.05) - 0.05, sz * (z - 0.05) + 0.05, STEEL),
    ]),
    { shape: 'prism', at: [0, top, 0], points: outline(0.06), height: 0.12, tex: { all: paint, top: STEEL, bottom: 'favela_ceiling' } },
    { shape: 'prism', at: [0, top + 0.12, 0], points: outline(-0.3), height: CABIN.height - top - 0.12, tex: { all: 'favela_cream', top: STEEL } },
    { shape: 'box', at: [0, top - 0.06, 0], size: [0.5, 0.06, 0.5], tex: { all: 'favela_ceiling', bottom: 'favela_ceiling_lamp' }, texScale: 0.5, ...drawn },
    // Up past the pylon's arm on the outside, then in to the wheels on the cable.
    box(Math.min(0, out) - 0.09, Math.max(0, out) + 0.09, CABIN.height, CABIN.height + 0.14, -0.12, 0.12, STEEL),
    box(out - 0.07, out + 0.07, CABIN.height + 0.14, hang + 0.25, -0.1, 0.1, STEEL),
    box(Math.min(0, out) - 0.07, Math.max(0, out) + 0.07, hang + 0.25, hang + 0.4, -0.1, 0.1, STEEL),
    // Doesn't tilt with the cable, so it cuts a little into the pylons' rails where that is steep.
    box(-0.06, 0.06, hang + 0.03, hang + 0.25, -0.45, 0.45, RUST, drawn),
  ];
}
/** One colour for each cabin, so they can be told apart from afar. */
export const PAINTS = ['favela_turquoise', 'favela_ochre'] as const;

/** Where a station's parts end, along the line: the platform's tip, the edge of the deck behind the cabins, and its back. */
const TIP = -2.9, DECK = 1.9, BACK = 7.25;
/** Half the width of the deck. */
const WIDE = 5.25;
export const STATION = { tip: TIP, back: BACK, wide: WIDE };

/**
 * A station on level ground, its deck `deck` metres up (a multiple of 0.25). The cabins stop at z = 0 on either side of the
 * platform. Stairs lead up at the back.
 */
export function stationBlocks(deck: number): Block[] {
  const { track, hang } = CABLEWAY, edge = track - CABIN.x - 0.07, slab = deck - 0.3, wheel = deck + hang, roof = wheel + 1.3;
  const floor: Tex = { all: CONCRETE, top: 'favela_cement', bottom: 'favela_ceiling' };
  const low: Tex = { all: 'favela_turquoise', top: STEEL };
  const post = (x: number, z: number, y0: number, y1: number, tex: string, half = 0.25) => box(x - half, x + half, y0, y1, z - half, z + half, tex);
  const sides = [-1, 1];
  const span = (s: number, a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
  return [
    box(-edge, edge, slab, deck, TIP, DECK, floor), box(-WIDE, WIDE, slab, deck, DECK, BACK, floor),
    // Going a little into the ground, which need not be perfectly level.
    ...sides.flatMap((s) => [post(s * (WIDE - 0.5), BACK - 0.5, -0.75, slab, CONCRETE), post(s * (WIDE - 0.5), DECK + 0.5, -0.75, slab, CONCRETE), post(s * (edge - 0.4), TIP + 0.4, -0.75, slab, CONCRETE)]),
    stairs('n', 0, BACK + deck / 2, 3, deck),
    // Yellow and black where the platform ends.
    ...sides.map((s) => box(...span(s, edge - 0.25, edge), deck, deck + 0.015, TIP, DECK, 'hazard_stripe', { texScale: 0.5, ...drawn })),
    box(-edge + 0.25, edge - 0.25, deck, deck + 0.015, TIP, TIP + 0.25, 'hazard_stripe', { texScale: 0.5, ...drawn }),
    // Low walls around the deck, open to the stairs.
    ...sides.flatMap((s) => [
      box(...span(s, WIDE - 0.2, WIDE), deck, deck + 1, DECK, BACK, low), box(...span(s, 1.5, WIDE - 0.2), deck, deck + 1, BACK - 0.2, BACK, low),
      box(...span(s, edge + 0.1, WIDE - 0.2), deck, deck + 1, DECK, DECK + 0.2, low),
    ]),
    // The roof, over the cabins too, with its sign towards the stairs and the line.
    ...sides.flatMap((s) => [post(s * (WIDE - 0.5), BACK - 0.5, deck, roof, STEEL, 0.15), post(s * (WIDE - 0.5), DECK + 0.5, deck, roof, STEEL, 0.15), post(s * (edge - 0.4), TIP + 0.4, deck, roof, STEEL, 0.1)]),
    box(-WIDE, WIDE, roof, roof + 0.2, TIP - 0.4, BACK + 0.4, { all: 'favela_red_cement', top: STEEL, bottom: 'favela_rafters' }),
    ...sides.map((s) => box(...span(s, WIDE, WIDE + 0.12), roof - 0.35, roof + 0.3, TIP - 0.4, BACK + 0.4, 'favela_red_cement')),
    ...[TIP - 0.4, BACK + 0.4].map((z, i) => box(-WIDE - 0.12, WIDE + 0.12, roof - 0.35, roof + 0.3, z - (i ? 0 : 0.12), z + (i ? 0.12 : 0), 'favela_red_cement')),
    ...[TIP - 0.52, BACK + 0.52].map((z, i) => box(-1.25, 1.25, roof - 0.35, roof + 2.15, z - (i ? 0 : 0.12), z + (i ? 0.12 : 0), { all: STEEL, [i ? 'pz' : 'nz']: 'teleferico' }, { texScale: 2.5, ...drawn })),
    // What the lamps hang from.
    ...stationLights(deck).map(({ at: [x, y, z] }) => box(x - 0.03, x + 0.03, y + 0.06, roof, z - 0.03, z + 0.03, STEEL, drawn)),
    // The motor on the roof turns the wheel below it.
    box(-1.5, 1.5, roof + 0.2, roof + 1.7, WHEEL_AT - 1.25, WHEEL_AT + 1.25, { all: 'lab_panel', top: STEEL }), box(-0.18, 0.18, wheel + 0.1, roof, WHEEL_AT - 0.18, WHEEL_AT + 0.18, RUST),
    box(1.5, 1.55, roof + 0.4, roof + 1.5, WHEEL_AT - 0.55, WHEEL_AT + 0.55, { all: STEEL, px: 'favela_fan' }, { texScale: 1.1, ...drawn }),
  ];
}
/** Middle of the great wheel that turns the cable around. */
export const WHEEL_AT = 3.75;

/** The wheel, around its own middle. Both cables run off its rim. */
export function wheelBlocks(): Block[] {
  const r = CABLEWAY.track, n = 12, rim = 2 * r * Math.tan(Math.PI / n);
  return [
    ...Array.from({ length: n }, (_, i): Block => {
      const a = (i / n) * 2 * Math.PI, at = r - 0.14;
      return { shape: 'box', at: [Math.cos(a) * at, -0.12, Math.sin(a) * at], yaw: 90 - (a * 180) / Math.PI, size: [rim, 0.24, 0.22], tex: i % 3 ? STEEL : 'favela_ochre' };
    }),
    ...[0, 60, 120].map((yaw): Block => ({ shape: 'box', at: [0, -0.06, 0], yaw, size: [2 * r - 0.4, 0.12, 0.2], tex: STEEL })),
    { shape: 'cylinder', at: [0, -0.18, 0], size: [0.9, 0.36, 0.9], sides: 8, tex: RUST },
  ];
}

/** A pylon standing at y = 0 that carries both cables at `height`. */
export function pylonBlocks(height: number): Block[] {
  const { track, foot } = CABLEWAY, arm = height - 0.75, half = [0.42, 0.34, 0.27], third = arm / 3;
  const rungs = Math.floor((arm - 1) / 0.6);
  return [
    box(-foot, foot, -0.75, 0.45, -foot, foot, CONCRETE),
    ...half.map((h, i) => box(-h, h, i ? i * third : 0.45, (i + 1) * third, -h, h, { all: 'lab_panel', top: STEEL })),
    ...[1, 2].map((i) => box(-half[i - 1] - 0.06, half[i - 1] + 0.06, i * third - 0.1, i * third + 0.02, -half[i - 1] - 0.06, half[i - 1] + 0.06, RUST, drawn)),
    ...Array.from({ length: rungs }, (_, i) => box(-0.2, 0.2, 1 + i * 0.6, 1.05 + i * 0.6, half[0], half[0] + 0.1, RUST, drawn)),
    // Two beams across, joined by short posts, and wheels for the cables at their ends.
    box(-track - 0.1, track + 0.1, arm, arm + 0.3, -0.42, -0.24, STEEL), box(-track - 0.1, track + 0.1, arm, arm + 0.3, 0.24, 0.42, STEEL),
    ...[-2, -1, 0, 1, 2].map((x) => box(x - 0.08, x + 0.08, arm + 0.05, arm + 0.25, -0.24, 0.24, RUST, drawn)),
    ...[-track, track].flatMap((x) => [
      box(x - 0.09, x + 0.09, arm + 0.3, height - 0.22, -0.5, 0.5, STEEL), box(x - 0.07, x + 0.07, height - 0.22, height - 0.04, -0.7, 0.7, RUST, drawn),
    ]),
    box(-0.05, 0.05, arm + 0.3, arm + 1.5, -0.05, 0.05, STEEL),
  ];
}
/** Height of a pylon's red lamp above its cables. */
export const PYLON_LAMP = 0.95;

export type LightSpec = { at: V3; intensity: number; radius: number; color: string; flicker?: number; beacon?: number };
/** Lamps of a station, in its own space. */
export const stationLights = (deck: number): LightSpec[] => [
  { at: [0, deck + 4.2, TIP + 0.9], intensity: 20, radius: 14, color: '#ffcf8a', beacon: 90 },
  { at: [WIDE - 1.1, deck + 3.4, BACK - 1.1], intensity: 16, radius: 13, color: '#ffac55', flicker: 0.15 },
];
