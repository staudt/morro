/** Practice targets for the test arena. */
export const TARGETS = {
  plate: { hp: 50, height: 1.7, downTime: 1.6, slideSpeed: 1.6 },
  /** Same body and health as a Possessed, so time to kill on a dummy is what enemies will feel like. */
  dummy: { hp: 60, height: 1.78, downTime: 2.5, flinchDamage: 20 },
};

/** Practice gun that shoots back, to feel plates, damage direction and cover before real enemies exist. */
export const TURRET = {
  /** Warning between stepping into the zone and the first shot. */
  windup: 0.9,
  shots: 5,
  interval: 0.16,
  pause: 1.8,
  damage: 12,
  /** Half-angle in radians. */
  spread: 0.018,
  /** How fast its aim follows, per second. Strafing across beats it. */
  tracking: 5,
  height: 1.25,
  range: 60,
  /** How far its gunfire carries, metres. */
  noise: 50,
};

/** Spare rounds returned per kill in the practice arena. */
export const ARENA_SUPPLY = { smg: 15, shotgun: 3 };
