import type { WeaponId } from '../core/events';
import type { EnemyKind } from './enemies';

export const PICKUP_KINDS = ['pistol_ammo', 'smg_ammo', 'shells', 'rifle_ammo', 'plate', 'medkit'] as const;
export type PickupKind = (typeof PICKUP_KINDS)[number];

/** Which gun takes which rounds. */
export const AMMO = { pistol_ammo: 'revolver', smg_ammo: 'smg', shells: 'shotgun', rifle_ammo: 'rifle' } satisfies Partial<Record<PickupKind, WeaponId>>;
export type AmmoKind = keyof typeof AMMO;
export const AMMO_KINDS = Object.keys(AMMO) as AmmoKind[];
/** The rounds that fit a gun. */
export const roundsFor = (gun: WeaponId) => AMMO_KINDS.find((k) => AMMO[k] === gun)!;

export const PICKUPS = {
  /** What each one gives. Ammo in rounds, medkit in health points. */
  amount: { pistol_ammo: 6, smg_ammo: 20, shells: 4, rifle_ammo: 5, plate: 1, medkit: 35 } satisfies Record<PickupKind, number>,
  /** Rounds an enemy leaves behind, at random in this range. Less than what lies in the map and in containers. */
  dropped: { pistol_ammo: [2, 5], smg_ammo: [6, 14], shells: [1, 3], rifle_ammo: [1, 3] } satisfies Record<AmmoKind, readonly [number, number]>,
  /** Walking within this many metres collects it, up to `height` above or below the feet. */
  radius: 1.1,
  height: 1.4,
  /** They float this high above the floor, metres. */
  hover: 0.38,
  /** Seconds before a fresh drop can be collected, so it is seen first. */
  delay: 0.35,
  /** Seconds a drop lies around, and how long it blinks before it goes. In a raid only money, ammo and plates vanish. */
  life: 60,
  blink: 6,
  /** Seconds until one placed in the map comes back. */
  respawn: 20,
  /** Several drops of one enemy lie this far around it. */
  scatter: 0.45,
  /** Oldest drops go when there are more. */
  max: 24,
};

/**
 * Chance that a kill drops something, how many things, and the relative odds of what. Rounds come only for guns the player carries.
 * `loaded`: how full the gun he leaves is, as shares of its magazine. Without it, anything from one round to full.
 */
export const DROPS: Record<EnemyKind, { chance: number; count?: number; loaded?: readonly [number, number]; odds: Record<PickupKind, number> }> = {
  possessed: { chance: 0.7, odds: { pistol_ammo: 3, smg_ammo: 3, shells: 3, rifle_ammo: 2, plate: 2, medkit: 1 } },
  sprinter: { chance: 1, odds: { pistol_ammo: 3, smg_ammo: 3, shells: 3, rifle_ammo: 2, plate: 3, medkit: 2 } },
  electrician: { chance: 1, odds: { pistol_ammo: 3, smg_ammo: 3, shells: 3, rifle_ammo: 2, plate: 3, medkit: 2 } },
  bruiser: { chance: 1, count: 3, odds: { pistol_ammo: 3, smg_ammo: 4, shells: 3, rifle_ammo: 2, plate: 3, medkit: 2 } },
  // On top of the ammo for the gun he carried.
  scavenger: { chance: 0.4, odds: { pistol_ammo: 1, smg_ammo: 1, shells: 1, rifle_ammo: 1, plate: 2, medkit: 3 } },
  gangster: { chance: 0.4, odds: { pistol_ammo: 1, smg_ammo: 1, shells: 1, rifle_ammo: 1, plate: 3, medkit: 1 } },
  militia: { chance: 0.6, loaded: [0.5, 0.75], odds: { pistol_ammo: 1, smg_ammo: 1, shells: 0, rifle_ammo: 1, plate: 4, medkit: 1 } },
};
/** Odds grow by up to this factor with how much the player is missing of that item, and shrink to `full` when they lack none. */
export const DROP_NEED = { most: 2.5, full: 0.25 };
/** After this many kills without a drop, the next one always drops. */
export const DROP_DROUGHT = 2;
