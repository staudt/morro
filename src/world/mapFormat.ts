import type { Surface } from '../core/events';
import type { EnemyKind } from '../data/enemies';
import type { ContainerKind } from '../data/loot';
import type { ItemId } from '../data/items';
import type { Flora } from '../data/flora';

export type V3 = [number, number, number];

/** Textures by side. `all` is the fallback; x/z sides are in the block's own space, before yaw. */
export interface TexSet {
  all?: string;
  top?: string;
  bottom?: string;
  sides?: string;
  px?: string;
  nx?: string;
  pz?: string;
  nz?: string;
}

interface BlockBase {
  /** Centre of the footprint in x/z and the BOTTOM in y, metres, on a 0.25 grid. */
  at: V3;
  /** Degrees around +Y, counter-clockwise from above. Any angle works; 15 degree steps are the convention. */
  yaw?: number;
  /** Its height counts from the forest's ground at that spot. A prefab follows as one piece. */
  onGround?: boolean;
  tex?: string | TexSet;
  /** Metres per texture repeat. Default 2. */
  texScale?: number;
  /** Turns the pictures on its floors a quarter, for markings that run along x instead of z. */
  texTurn?: boolean;
  /** Default comes from the texture (src/data/textures.ts). */
  surface?: Surface;
  collide?: boolean;
  blocksShots?: boolean;
  /**
   * Open ground: a wide, level slab that joins its neighbours without gaps or overhangs. Navigation then skips its checks
   * wherever nothing else stands, which is what keeps large maps quick to load.
   */
  ground?: boolean;
  /** A barrier that opens while the ride of the exit with this name is docked behind it. */
  gate?: string;
  note?: string;
}

export type Block =
  | (BlockBase & { shape: 'box'; size: V3 })
  /** Rises from y=at.y at its +Z end to full height at its -Z end. */
  | (BlockBase & { shape: 'ramp'; size: V3 })
  /** Same direction as ramp. Each step is a solid box. Collision uses the steps. */
  | (BlockBase & { shape: 'stairs'; size: V3; steps: number })
  /** A box along X with rectangular holes. x is the hole's left edge from the wall's left end, y from its bottom. */
  | (BlockBase & { shape: 'wall'; size: V3; openings: { x: number; y: number; w: number; h: number }[] })
  /** Vertical prism with `sides` faces inscribed in size.x by size.z. */
  | (BlockBase & { shape: 'cylinder'; size: V3; sides?: number; /** Size of its top compared to its bottom, 0 for a point: boulders, dunes, parasols, hipped roofs. */ taper?: number;
      /** It lies along its own x instead: fuselages, engines, wheels. `taper` then narrows its +x end, whose middle is `rise` metres higher than the other's. */
      lying?: boolean; rise?: number })
  /** Vertical extrusion of a convex outline given in x/z around `at`. */
  | (BlockBase & { shape: 'prism'; points: [number, number][]; height: number })
  /** Instance of map.prefabs[name]; its blocks are placed relative to `at` and turned by yaw. */
  | (BlockBase & { shape: 'prefab'; name: string });

export type TargetKind = 'plate' | 'dummy';

/** `onGround`: its height counts from the forest's ground there. */
export type MapEntity = Thing & { onGround?: boolean };

type Thing =
  /** With several, each raid begins at a random one. */
  | { type: 'player_start'; at: V3; yaw?: number }
  /** 'plate': steel range target. 'dummy': standing Possessed body that takes damage and comes back. */
  | { type: 'target'; kind: TargetKind; at: V3; yaw?: number; /** Slides this far along its local X. */ travel?: number }
  /** Practice gun: fires at the player while they stand inside its zone, a box centred on zone.at. */
  | { type: 'turret'; at: V3; yaw?: number; zone: { at: V3; size: V3 } }
  | { type: 'light'; at: V3; color: string; intensity: number; radius: number; flicker?: number; /** An open fire of this size instead of a lamp. 1 is a campfire. */ fire?: number;
      /** Fixed to something that is built, so it brings no bracket or pole. */ bare?: boolean;
      /** Its glow is seen from this many metres away, however thick the mist. */ beacon?: number;
      /** Street lighting: off by day. */ dusk?: boolean }
  /** Stands there, looking along yaw, until it notices the player. They stroll around the place while nothing is going on, or stand still with `still`. */
  | { type: 'nest'; at: V3; emergeAt: V3; routes?: V3[] }
  | { type: 'station'; at: V3; yard: V3; bank: V3; checkpoint: V3 }
  | { type: 'enemy_spawn'; at: V3; yaw?: number; still?: boolean; enemy: EnemyKind;
      /** A daylight sleeper rises and searches this street point at dusk unless disturbed earlier. */
      dormant?: boolean; emergeAt?: V3 }
  /** Comes back a while after being collected. */
  | { type: 'pickup'; at: V3; item: ItemId }
  /** Something to search, standing on `at` with its front towards yaw. The map draws and collides it as an ordinary block. */
  | { type: 'container'; at: V3; yaw?: number; kind: ContainerKind }
  /** Where a raid can be left: a box centred on `at`, standing on it. */
  | { type: 'extraction'; at: V3; size: V3; name: string; signal?: 'fireworks' | 'platform';
      /** Docked boat centre at sea level. One of these landings is active each raid. */
      boat?: V3;
      /** Centre of the metro floor alongside the platform. */
      train?: V3 };

/** The mist and the light under the sky in one part of a map. */
export interface Air {
  fog: { color: string; near: number; far: number };
  /** Multiplies the map's ambient light. */
  ambient: number;
}

/**
 * Uneven ground with trails through a forest. Everything on it is planted at random from `seed`, and grows denser the farther
 * it is from trails, clearings and the stream. Distances are metres, points are [x, z].
 */
export interface ForestDef {
  seed: number;
  x: [number, number];
  z: [number, number];
  /** Side of the ground's squares. Has to divide the size of the forest. */
  cell: number;
  /** Heights the ground runs smoothly between: [x, z, y]. */
  heights: V3[];
  /** Height of the random hills on top of that. */
  hills: number;
  trails: { points: [number, number][]; width: number }[];
  /** With a height the ground there is perfectly level, for something built on it. */
  clearings: [x: number, z: number, radius: number, y?: number][];
  /** Plants in chosen places. The others keep their distance. */
  placed?: { kind: string; at: [number, number]; yaw?: number; scale?: number }[];
  /** Its bed lies `depth` below the ground around. */
  stream?: { points: [number, number][]; width: number; depth: number };
  /** A bank along these sides ('n', 'e', 's', 'w'), too high to climb. */
  rim?: { sides: string; height: number; width: number };
  /** Between these x the southern edge has no bank and lies at this height, to walk over from the rest of the map. `depth`: metres until the hills begin. */
  join?: { x: [number, number]; y: number; depth: number };
  /** On the trails and where the forest is deepest. */
  air: { open: Air; deep: Air };
}

/**
 * A cable car between two stations. Everything else about it follows from what stands in between: see src/data/cableway.ts.
 * `at` is the spot between its two cabins, on the ground, `deck` how high the platform is, a multiple of 0.25.
 */
export interface CablewayDef {
  stations: [CableStation, CableStation];
}
export interface CableStation { at: V3; deck: number }

/** Open water beyond a shore that runs along x. The ground below it is made of ordinary blocks. */
export interface SeaDef {
  /** Height of the calm surface. */
  y: number;
  /** Where the ground meets the surface, and how much deeper it gets per metre from there. */
  shore: number;
  slope: number;
  /** How far it is drawn. */
  x: [number, number];
  z: number;
  /** From where to where the shore is sand, which is damp along the water. */
  sand: [number, number];
}

/** A palm planted by hand, or any other `kind` of the forest's plants. `at` is its foot. */
export interface PalmDef { at: V3; yaw?: number; scale?: number; kind?: Flora }

export interface MapDef {
  version: 1;
  name: string;
  sky: string;
  /** Hemisphere light: sky and ground colours. */
  ambient: { sky: string; ground: string; intensity: number };
  /** Moon or sun. dir points from the light into the scene. */
  sun: { color: string; intensity: number; dir: V3 };
  fog: { color: string; near: number; far: number };
  /** Districts with air of their own. It sets in over `fade` metres from their edges, and hides this share of the lower sky. */
  airs?: (Air & { x: [number, number]; z: [number, number]; fade: number; haze: number })[];
  forest?: ForestDef;
  cableway?: CablewayDef;
  sea?: SeaDef;
  palms?: PalmDef[];
  /** The mist by day, where the usual colour doesn't suit the place. */
  dayFog?: { color: string; near: number; far: number };
  prefabs?: Record<string, Block[]>;
  blocks: Block[];
  entities: MapEntity[];
}
