import type { EnemyKind } from './enemies';

/** The rules of a raid: go in, search, get out alive with what fits in the backpack. */
export const RAID = {
  /** Finds that fit in the backpack. With it full, a better find replaces the cheapest one. */
  slots: 8,

  search: {
    /** Distance to the middle of a container, height difference, and how far off centre the player may look (radians). */
    reach: 2,
    height: 1.3,
    look: 0.9,
    /** Seconds between the noises a search makes. */
    every: 0.45,
  },

  exit: {
    /** Seconds to hold out after calling for a way out. Outside the zone it runs backwards. */
    time: 25,
    /** The horn: how far enemies hear it, and seconds between. */
    noise: 65,
    every: 4,
    /** Groups that come at once, and when this share of the time is left. */
    squads: [
      { left: 1, kinds: ['possessed', 'possessed', 'sprinter'] },
      { left: 0.5, kinds: ['possessed', 'possessed', 'possessed', 'electrician'] },
    ] as { left: number; kinds: EnemyKind[] }[],
  },

  /** Rises while the player is loud. When it is full the hill sends a group that knows where they are. */
  alarm: {
    /** Only sounds that carry this far count: gunshots, not running. */
    from: 40,
    /** Rise per second at a loudness of 100 m. A shotgun shell adds about 0.08, an SMG magazine 0.4. */
    rise: 0.28,
    /** Fall per second. */
    fall: 0.008,
    /** Where it starts again after a group was sent. */
    after: 0.3,
    /** What comes, the first time and later. The last one repeats. */
    squads: [
      ['possessed', 'possessed', 'sprinter'],
      ['possessed', 'possessed', 'sprinter', 'electrician'],
      ['possessed', 'possessed', 'sprinter', 'sprinter', 'electrician'],
      ['possessed', 'possessed', 'sprinter', 'sprinter', 'bruiser'],
    ] as EnemyKind[][],
    /** Nobody is sent while this many are alive. Has to leave room above the number the map starts with. */
    most: 100,
  },
};
