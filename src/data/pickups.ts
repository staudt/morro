import type { EnemyKind } from './enemies';

export const PICKUP_KINDS = ['smg_ammo', 'shells', 'rifle_ammo', 'plate', 'medkit'] as const;
export type PickupKind = (typeof PICKUP_KINDS)[number];

export const PICKUPS = {
  /** What each one gives. Ammo in rounds, medkit in health points. */
  amount: { smg_ammo: 20, shells: 4, rifle_ammo: 5, plate: 1, medkit: 35 } satisfies Record<PickupKind, number>,
  /** Walking within this many metres collects it, up to `height` above or below the feet. */
  radius: 1.1,
  height: 1.4,
  /** Seconds before a fresh drop can be collected, so it is seen first. */
  delay: 0.35,
  /** Seconds a drop lies around, and how long it blinks before it goes. */
  life: 60,
  blink: 6,
  /** Seconds until one placed in the map comes back. */
  respawn: 20,
  /** Several drops of one enemy lie this far around it. */
  scatter: 0.45,
  /** Oldest drops go when there are more. */
  max: 24,
};

/** Chance that a kill drops something, how many things, and the relative odds of what. */
export const DROPS: Record<EnemyKind, { chance: number; count?: number; odds: Record<PickupKind, number> }> = {
  possessed: { chance: 0.7, odds: { smg_ammo: 3, shells: 3, rifle_ammo: 2, plate: 2, medkit: 1 } },
  sprinter: { chance: 1, odds: { smg_ammo: 3, shells: 3, rifle_ammo: 2, plate: 3, medkit: 2 } },
  electrician: { chance: 1, odds: { smg_ammo: 3, shells: 3, rifle_ammo: 2, plate: 3, medkit: 2 } },
  bruiser: { chance: 1, count: 3, odds: { smg_ammo: 4, shells: 3, rifle_ammo: 2, plate: 3, medkit: 2 } },
  // On top of the ammo for the gun he carried.
  scavenger: { chance: 0.4, odds: { smg_ammo: 1, shells: 1, rifle_ammo: 1, plate: 2, medkit: 3 } },
  gangster: { chance: 0.4, odds: { smg_ammo: 1, shells: 1, rifle_ammo: 1, plate: 3, medkit: 1 } },
  militia: { chance: 0.6, odds: { smg_ammo: 1, shells: 0, rifle_ammo: 1, plate: 4, medkit: 1 } },
};
/** Odds grow by up to this factor with how much the player is missing of that item, and shrink to `full` when they lack none. */
export const DROP_NEED = { most: 2.5, full: 0.25 };
/** After this many kills without a drop, the next one always drops. */
export const DROP_DROUGHT = 2;
