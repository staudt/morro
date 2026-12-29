import type { Surface } from '../core/events';
import type { EnemyKind } from '../data/enemies';
import type { ContainerKind } from '../data/loot';
import type { PickupKind } from '../data/pickups';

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
  tex?: string | TexSet;
  /** Metres per texture repeat. Default 2. */
  texScale?: number;
  /** Default comes from the texture (src/data/textures.ts). */
  surface?: Surface;
  collide?: boolean;
  blocksShots?: boolean;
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
  | (BlockBase & { shape: 'cylinder'; size: V3; sides?: number })
  /** Vertical extrusion of a convex outline given in x/z around `at`. */
  | (BlockBase & { shape: 'prism'; points: [number, number][]; height: number })
  /** Instance of map.prefabs[name]; its blocks are placed relative to `at` and turned by yaw. */
  | (BlockBase & { shape: 'prefab'; name: string });

export type TargetKind = 'plate' | 'dummy';

export type MapEntity =
  /** With several, each raid begins at a random one. */
  | { type: 'player_start'; at: V3; yaw?: number }
  /** 'plate': steel range target. 'dummy': standing Possessed body that takes damage and comes back. */
  | { type: 'target'; kind: TargetKind; at: V3; yaw?: number; /** Slides this far along its local X. */ travel?: number }
  /** Practice gun: fires at the player while they stand inside its zone, a box centred on zone.at. */
  | { type: 'turret'; at: V3; yaw?: number; zone: { at: V3; size: V3 } }
  | { type: 'light'; at: V3; color: string; intensity: number; radius: number; flicker?: number }
  /** Stands there, looking along yaw, until it notices the player. */
  /** They stroll around the place while nothing is going on, or stand still with `still`. */
  | { type: 'enemy_spawn'; at: V3; yaw?: number; still?: boolean; enemy: EnemyKind }
  /** Comes back a while after being collected. */
  | { type: 'pickup'; at: V3; item: PickupKind }
  /** Something to search, standing on `at` with its front towards yaw. The map draws and collides it as an ordinary block. */
  | { type: 'container'; at: V3; yaw?: number; kind: ContainerKind }
  /** Where a raid can be left: a box centred on `at`, standing on it. */
  | { type: 'extraction'; at: V3; size: V3; name: string };

export interface MapDef {
  version: 1;
  name: string;
  sky: string;
  /** Hemisphere light: sky and ground colours. */
  ambient: { sky: string; ground: string; intensity: number };
  /** Moon or sun. dir points from the light into the scene. */
  sun: { color: string; intensity: number; dir: V3 };
  fog: { color: string; near: number; far: number };
  prefabs?: Record<string, Block[]>;
  blocks: Block[];
  entities: MapEntity[];
}
