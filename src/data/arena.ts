import type { EnemyKind } from './enemies';

/** Calling enemies in the practice arena. */
export const ARENA = {
  /** Walking distance from the player at which they appear, metres. */
  nearest: 14,
  farthest: 38,
  /** Random places looked at per call. */
  tries: 600,
  /** No more than this many alive at once. */
  maxAlive: 25,
};

/** Keys that call them. `clear` removes everybody. */
export const ARENA_KEYS: Record<string, { kind: EnemyKind; count: number }[] | 'clear'> = {
  Digit5: [{ kind: 'possessed', count: 1 }],
  Digit6: [{ kind: 'sprinter', count: 1 }],
  Digit7: [{ kind: 'possessed', count: 5 }],
  Digit8: [{ kind: 'possessed', count: 5 }, { kind: 'sprinter', count: 2 }],
  Digit9: 'clear',
};
