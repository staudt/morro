/** How shots, hits and lamps look. Metres and seconds. Nothing here changes the rules of the game. */
export const FX = {
  tracer: {
    /** Metres per second, and the longest visible streak. */
    speed: 260,
    length: 7,
    /** Shorter paths are not worth drawing. */
    minPath: 1.5,
    /** The line a bullet leaves behind along its whole path: seconds it takes to fade and its opacity at first. */
    trail: 0.32,
    trailAlpha: 0.75,
  },
  impact: {
    /** The bright blink where a bullet lands: size and seconds. Tells the eye where to look before the dust does. */
    flare: 0.16,
    flareTime: 0.13,
    /** Dust, chips and flares grow from this distance on, up to `most` times, or they would be lost across the yard. */
    growFrom: 9,
    most: 2.4,
    /** Sparks on stone. Metal has its own. */
    sparks: 5,
  },
  /** Short-lived lights: colour, intensity, radius and seconds. */
  light: {
    muzzle: { color: 0xffa850, power: 11, radius: 13, time: 0.07 },
    impact: { color: 0xffb870, power: 4, radius: 5, time: 0.14 },
    metal: { color: 0xffc070, power: 6, radius: 6, time: 0.16 },
  },
};
export type LightKind = keyof typeof FX.light;

export const LAMPS = {
  /** How many are lit at once, nearest first, and how many of those cast shadows. */
  lit: { low: 4, medium: 8, high: 12 },
  shadows: { low: 0, medium: 1, high: 3 },
  shadowSize: { low: 256, medium: 512, high: 1024 },
  /** Lamps and shadows fade over this many metres before they lose their place to a nearer one. */
  fade: 4,
  /** Light falls off with this power of the distance. */
  decay: 1.6,
  /** The halo around a visible lamp: metres across, strength, and how fast it follows being covered, per second. */
  halo: { size: 1.7, strength: 0.42, rate: 14 },
  /** A bracket reaches from the lamp to a wall within this distance. */
  bracket: 4,
};
