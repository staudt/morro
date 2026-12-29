import type { EnemyKind } from './enemies';

export interface Wave {
  /** Everybody who comes. */
  foes: Partial<Record<EnemyKind, number>>;
  /** No more than this many alive at once: the rest arrive as others fall. */
  alive: number;
  /** Enemies striking at once, if not CROWD.attackers. */
  attackers?: number;
}

/** Every wave has every kind, so each can be tested from the start. After the last one it goes on with growing copies of it. */
export const WAVE_LIST: readonly Wave[] = [
  { foes: { possessed: 6, sprinter: 1, electrician: 1, bruiser: 1 }, alive: 7 },
  { foes: { possessed: 8, sprinter: 2, electrician: 1, bruiser: 1 }, alive: 9 },
  { foes: { possessed: 10, sprinter: 3, electrician: 1, bruiser: 1 }, alive: 10 },
  { foes: { possessed: 10, sprinter: 4, electrician: 2, bruiser: 1 }, alive: 12, attackers: 3 },
  { foes: { possessed: 12, sprinter: 4, electrician: 2, bruiser: 1 }, alive: 13, attackers: 3 },
  { foes: { possessed: 14, sprinter: 5, electrician: 2, bruiser: 2 }, alive: 15, attackers: 3 },
  { foes: { possessed: 14, sprinter: 6, electrician: 3, bruiser: 2 }, alive: 16, attackers: 3 },
  { foes: { possessed: 16, sprinter: 6, electrician: 4, bruiser: 2 }, alive: 18, attackers: 3 },
];

export const WAVES = {
  /** Seconds before the first wave and between two. */
  first: 4,
  rest: 15,
  /** They arrive in groups of this size, together from one side. */
  squad: [3, 5] as readonly [number, number],
  /** Members of a group appear within this many metres of the first. */
  together: 8,
  /** Seconds between groups, and the longest wait while `few` or fewer are alive. */
  every: [3, 6] as readonly [number, number],
  few: 2,
  hurry: 1.2,
  /** Groups come at this share of the pace while the player has less than `weak` of their health and plates. */
  weak: 0.35,
  mercy: 0.5,
  /** Electricians and Bruisers come after this share of the wave. */
  heavyFrom: 0.3,
  /** Growth per wave beyond the list, and the most alive at once then. */
  growth: 0.18,
  most: 24,
};

/** Starts the waves, and skips the rest between two. */
export const WAVE_KEY = 'KeyG';
