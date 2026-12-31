/**
 * What the player can turn down on a slower computer. Only things with a saving that could be measured are here: particles, marks,
 * stains and low plants cost next to nothing. Add a row when a new effect costs something, with its options from cheap to dear, a
 * column in every preset, and its texts in `TEXT`.
 */
export const GRAPHICS = {
  /** Most pixels drawn per pixel of the page, in each direction. More than 1 only counts on dense screens. */
  resolution: { low: 0.6, reduced: 0.8, normal: 1, full: 1.5 },
  /** Side of the moon's shadow map, 0 for none, how many of the nearest lamps cast shadows, and the side of theirs. */
  shadows: {
    off: { moon: 0, lamps: 0, size: 256 },
    moon: { moon: 1024, lamps: 0, size: 256 },
    some: { moon: 1024, lamps: 1, size: 512 },
    all: { moon: 2048, lamps: 3, size: 1024 },
  },
  /** Lamps lit at once, nearest first, and lights for flashes. The first of those is the muzzle's, so there is always one. */
  lights: {
    few: { lamps: 4, flashes: 1 },
    some: { lamps: 8, flashes: 2 },
    many: { lamps: 12, flashes: 4 },
  },
  /** Walls and floors: dirt on them, and wet shine with patches of ground turned so that the picture doesn't repeat. */
  surface: {
    plain: { dirt: false, shine: false },
    dirt: { dirt: true, shine: false },
    full: { dirt: true, shine: true },
  },
  /** The sea: one layer of open water without glints, or two that shine. Depth, foam and swell are the same. */
  water: { plain: { shine: false }, full: { shine: true } },
  /** The mist never lets the player see farther than this many metres. Not below `SENSES.combatRange`, or enemies could fight unseen. */
  view: { near: 65, middle: 90, far: Infinity },
};

type Rows = typeof GRAPHICS;
export type Graphics = { [K in keyof Rows]: keyof Rows[K] };
export type Preset = 'low' | 'medium' | 'high';

export const PRESETS: Record<Preset, Graphics> = {
  low: { resolution: 'reduced', shadows: 'off', lights: 'few', surface: 'plain', water: 'plain', view: 'near' },
  medium: { resolution: 'normal', shadows: 'some', lights: 'some', surface: 'full', water: 'full', view: 'middle' },
  high: { resolution: 'full', shadows: 'all', lights: 'many', surface: 'full', water: 'full', view: 'far' },
};
