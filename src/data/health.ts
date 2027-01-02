export const HEALTH = {
  max: 100,
  /** Regeneration stops here; medkits restore the rest. */
  regenCap: 50,
  regenDelay: 5,
  regenRate: 20,
  plateSlots: 3,
  platePoints: 50,
  startSpare: 3,
  /** Most spare plates carried. */
  spareMax: 3,
};

/**
 * Putting plates in, in seconds of the plate's clip, which one plate after another replays. `seconds` and `insert_s` are copied from
 * plate.glb, and a test compares them. The gun goes down first, by its own SwitchOut, so the first plate is in 1.8 s after the key.
 */
export const PLATING = {
  seconds: 2,
  /** The plate is home: from here on it counts, and is used up. */
  insert_s: 1.6,
  /** When the sound starts, so that its click falls on `insert_s`. */
  sound: 1.2,
  /** Seconds to blend back when it is called off before the gun is out of view. */
  cancelFade: 0.08,
};
