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
    /** An enemy's muzzle, a flying lightning ball (renewed every frame), a jolt of his touch, a ball bursting, and one going off in his hand. */
    gunfire: { color: 0xffa040, power: 9, radius: 10, time: 0.07 },
    orb: { color: 0x58b8ff, power: 7, radius: 8, time: 0.08 },
    jolt: { color: 0x78c8ff, power: 3, radius: 5, time: 0.12 },
    spark: { color: 0x78c8ff, power: 14, radius: 9, time: 0.2 },
    blast: { color: 0x9ad8ff, power: 40, radius: 16, time: 0.35 },
  },
};

/** The Electrician's lightning balls. */
export const ORB = {
  /** Metres across: the white core and the glow, which flickers by up to `flicker` of its size. */
  core: 0.17,
  glow: 0.95,
  flicker: 0.35,
  /** Sparks shed per second. */
  sparks: 45,
  /** Most drawn at once. */
  max: 12,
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
