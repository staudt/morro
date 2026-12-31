/** What grows in the forest, how large and where. Shapes come from art/forest/build_forest.py. Metres. */

/** trees make the roof, shrubs block the view at eye level, low plants cover the ground. */
export type Layer = 'tree' | 'shrub' | 'low';

export interface Species {
  layer: Layer;
  /** Nodes in forest.glb, one picked for each plant. */
  shapes: readonly string[];
  /** Relative odds of being chosen beside a trail, in the deep forest, and extra near the stream. */
  open: number;
  deep: number;
  wet: number;
  scale: readonly [number, number];
  /** Leans up to this far, in radians. */
  lean: number;
  /** Least distance to others of its layer, compared to the layer's own. */
  room?: number;
  /** What bodies and bullets hit: a post of this radius and height, or a lying box of this length, height and width. */
  solid?: { post: readonly [radius: number, height: number]; stone?: boolean } | { lying: readonly [length: number, height: number, width: number] };
  /** Hides whoever is behind or inside it, and rustles: for each of its shapes the radius, height and thickness (1 is a dense bush). */
  cover?: readonly (readonly [radius: number, height: number, thickness: number])[];
  /** What shades the ground: radius of the crown and its height above the foot. */
  crown?: readonly [radius: number, height: number];
  /** Height of the highest leaves, for plants without a crown that are taller than a person. */
  tall?: number;
}

/** Ferns count as taller than they are drawn: a crouching player's head pokes out, but nobody makes it out at night. */
export const SPECIES = {
  giant: { layer: 'tree', shapes: ['giant'], open: 0.05, deep: 0.13, wet: 0, scale: [0.85, 1.1], lean: 0.02, room: 1.9, solid: { post: [0.9, 13] }, crown: [7.6, 18] },
  mossy: { layer: 'tree', shapes: ['tree_a'], open: 0.6, deep: 1, wet: 0.4, scale: [0.8, 1.15], lean: 0.05, solid: { post: [0.35, 11] }, crown: [4.6, 13] },
  bent: { layer: 'tree', shapes: ['tree_b'], open: 0.8, deep: 0.9, wet: 0, scale: [0.8, 1.15], lean: 0.05, solid: { post: [0.28, 10] }, crown: [4.1, 11.5] },
  slender: { layer: 'tree', shapes: ['tree_c'], open: 0.5, deep: 1.5, wet: 0, scale: [0.75, 1.2], lean: 0.07, room: 0.8, solid: { post: [0.19, 9] }, crown: [3, 10.5] },
  embauba: { layer: 'tree', shapes: ['embauba'], open: 1, deep: 0.1, wet: 0.5, scale: [0.8, 1.15], lean: 0.06, room: 0.8, solid: { post: [0.15, 9.5] }, crown: [2, 10.5] },
  palm: { layer: 'tree', shapes: ['palm'], open: 0.35, deep: 0.55, wet: 0.8, scale: [0.75, 1.15], lean: 0.05, room: 0.8, solid: { post: [0.12, 8.5] }, crown: [2, 9] },

  treefern: { layer: 'shrub', tall: 3.4, shapes: ['treefern'], open: 0.25, deep: 0.5, wet: 1.6, scale: [0.7, 1.15], lean: 0.1, solid: { post: [0.15, 2.7] } },
  bamboo: { layer: 'shrub', tall: 9.3, shapes: ['bamboo'], open: 0.3, deep: 0.08, wet: 0.5, scale: [0.8, 1.1], lean: 0, room: 1.8, solid: { post: [0.55, 4] }, cover: [[1, 4, 1.4]] },
  banana: { layer: 'shrub', tall: 3, shapes: ['banana'], open: 0.35, deep: 0, wet: 0.7, scale: [0.8, 1.2], lean: 0.06, solid: { post: [0.15, 2] }, cover: [[1.1, 2.5, 0.45]] },
  thicket: { layer: 'shrub', shapes: ['bush_a', 'bush_b'], open: 1, deep: 1.3, wet: 0.2, scale: [0.75, 1.2], lean: 0.04, room: 0.8, cover: [[1.05, 1.95, 1], [0.8, 1.2, 1]] },
  sapling: { layer: 'shrub', tall: 3.4, shapes: ['sapling'], open: 0.5, deep: 1, wet: 0, scale: [0.7, 1.4], lean: 0.12, room: 0.7, cover: [[0.7, 2.6, 0.45]] },
  rock: { layer: 'shrub', shapes: ['rock_a'], open: 0.14, deep: 0.16, wet: 1, scale: [0.7, 1.5], lean: 0.08, solid: { post: [0.78, 0.85], stone: true } },
  log: { layer: 'shrub', shapes: ['log'], open: 0.08, deep: 0.2, wet: 0.1, scale: [0.8, 1.15], lean: 0, room: 2.2, solid: { lying: [5, 0.6, 0.6] } },
  stump: { layer: 'shrub', shapes: ['stump'], open: 0.1, deep: 0.08, wet: 0, scale: [0.8, 1.2], lean: 0.04, solid: { post: [0.38, 0.72] } },

  fern: { layer: 'low', shapes: ['fern_a', 'fern_b'], open: 0.8, deep: 1.5, wet: 1, scale: [0.7, 1.35], lean: 0.12, cover: [[0.85, 1.25, 0.5], [0.6, 1.15, 0.5]] },
  broadleaf: { layer: 'low', shapes: ['broadleaf'], open: 0.35, deep: 0.55, wet: 1, scale: [0.7, 1.3], lean: 0.1, cover: [[0.75, 1.25, 0.6]] },
  grass: { layer: 'low', shapes: ['grass'], open: 2.6, deep: 0.12, wet: 0.6, scale: [0.6, 1.2], lean: 0.1, room: 0.7, cover: [[0.45, 0.6, 0.25]] },
  bromeliad: { layer: 'low', shapes: ['bromeliad'], open: 0.12, deep: 0.3, wet: 0.2, scale: [0.7, 1.2], lean: 0.2 },
  pebble: { layer: 'low', shapes: ['rock_b'], open: 0.08, deep: 0.05, wet: 1.2, scale: [0.35, 0.8], lean: 0.2 },
} satisfies Record<string, Species>;
export type Flora = keyof typeof SPECIES;

/** How plants are spread. */
export const GROWTH = {
  /** From the edge of a trail or clearing it takes this many metres until the forest is at its deepest. */
  depth: [1.5, 13],
  /** Least distance between neighbours beside a trail and in the deep forest. */
  room: { tree: [5.6, 3.1], shrub: [3.4, 2.3], low: [1.15, 0.85] } as Record<Layer, readonly [number, number]>,
  /** Never less than this between two trunks, bark to bark, so anybody can run through. */
  gap: 2.2,
  /** Kept free beside trails and clearings. */
  verge: { tree: 1.6, shrub: 0.9, low: 0.05 } as Record<Layer, number>,
  /** Kept free around walls, crates and everything else that is built. */
  built: { tree: 1.4, shrub: 0.8, low: 0.15 } as Record<Layer, number>,
  /** Low plants and shrubs stand in groups: the share of the ground they leave bare. */
  bare: { tree: 0, shrub: 0.3, low: 0.26 } as Record<Layer, number>,
  /** This close to the stream counts as wet. */
  bank: 5,
};

/** How undergrowth hides and gives away whoever is in it. */
export const COVER = {
  /** Side of the squares it is kept in. */
  cell: 0.5,
  /** Sight ends after this many metres through leaves of thickness 1. A lone fern hides nobody, a bush does. */
  through: 0.8,
  /** Leaves this close to whoever is looking don't count, so nobody is blind inside a bush. */
  eyes: 1.5,
  /** From this close the player is seen whatever is in between. */
  close: 4,
  /** Nobody sees farther than this share of the distance at which the mist swallows everything where the player is. */
  mist: 0.85,
  /** Undergrowth at least this thick underfoot rustles, and steps then carry this many times as far. Wading does the same. */
  rustles: 0.2,
  loud: 1.7,
};

/** How the forest is drawn. */
export const FOREST = {
  /** Side of the squares that are culled as one, and how far away shrubs and low plants are still drawn. */
  chunk: 24,
  lowRange: { low: 22, medium: 32, high: 42 },
  /** Light that gets through to the ground under a closed roof, from the sky and from the moon. */
  underSky: 0.5,
  underMoon: 0.12,
  /** Bark is this much brighter than its picture, or trunks close by would be black shapes. */
  bark: 1.7,
  /** How much of either one crown stops. */
  crownSky: 0.42,
  crownMoon: 0.72,
  /** Coming from the rest of the map, the mist thickens from this many metres before the forest's edge to this many behind it. */
  seam: [9, 12],
  /** Metres from the player over which the real moon shadows hand over to the baked ones. */
  handover: [17, 24],
  /** Moonbeams through gaps in the roof: one for every this many square metres that are lit, their width, length and strength. */
  beam: { every: 34, width: [0.7, 2.2], length: 14, strength: 0.017 },
  /** Wind: turns of the sway per second, and metres between two trees that move together. */
  windRate: 0.22,
  windWave: 11,
};
