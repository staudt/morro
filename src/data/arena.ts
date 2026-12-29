import type { EnemyKind } from './enemies';

/** Calling enemies in the practice arena. */
export const ARENA = {
  /** Walking distance from the player at which they appear, metres. */
  nearest: 14,
  farthest: 38,
  /** Random places looked at per enemy. */
  tries: 1500,
  /** No more than this many alive at once. */
  maxAlive: 25,
};

/** Keys that call them. `clear` removes everybody. */
export const ARENA_KEYS: Record<string, { kind: EnemyKind; count: number }[] | 'clear'> = {
  Digit5: [{ kind: 'possessed', count: 1 }],
  Digit6: [{ kind: 'sprinter', count: 1 }],
  Digit7: [{ kind: 'electrician', count: 1 }],
  Digit8: [{ kind: 'bruiser', count: 1 }],
  Digit9: [{ kind: 'possessed', count: 5 }, { kind: 'sprinter', count: 2 }, { kind: 'electrician', count: 1 }],
  Digit0: 'clear',
};
