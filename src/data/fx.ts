/** How shots, hits and lamps look. Metres and seconds. Nothing here changes the rules of the game. */
export const FX = {
  tracer: {
    /**
     * Bullets hit at once; the streak only shows where they went. It flies this fast, slow enough to be seen, but always lands
     * within `latest` seconds. Dust, holes and blood wait for it.
     */
    speed: 130,
    latest: 0.16,
    /** Speeds differ by up to this share, so pellets don't fly in a row. */
    uneven: 0.14,
    /** The longest visible streak. */
    length: 2.6,
    /** Half the width of the glow, in metres and at least in pixels. The bright core is about a third of it. */
    glow: 0.19,
    glowPixels: 9,
    /** Shorter paths are not worth drawing. */
    minPath: 1.5,
    /** The line a bullet leaves behind along its whole path: seconds it takes to fade and its opacity at first. */
    trail: 0.26,
    trailAlpha: 0.4,
    /** Core and glow of the player's bullets and of everybody else's. The colour grade leaves them alone. */
    player: { core: 0xfff2b8, glow: 0xffa22e },
    enemy: { core: 0xffdcae, glow: 0xff4d1a },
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
  blood: {
    /** Fresh and dark blood. Everything bloody mixes the two. */
    red: 0x9a0808,
    dark: 0x5e0404,
    /** Counts for a plain body hit at full quality. Heads, blades, shells and kills multiply them. */
    mist: 9,
    drops: 42,
    /** Splats thrown at the walls and floor behind, how far they fly, how wide they scatter and how large they are. */
    splats: 5,
    reach: 3.6,
    scatter: 0.42,
    size: [0.3, 0.85],
    /** A kill also throws this many more, chunks of flesh, and leaves a pool that spreads this wide in `poolTime` seconds. */
    killSplats: 7,
    chunks: 12,
    pool: [1.1, 1.9],
    poolTime: 5,
    /** Seconds after the kill before the pool starts: the body has to land first. */
    poolAfter: 0.6,
    /** Chance that a splat on a wall runs down, how far, and for how long. */
    run: 0.6,
    runLength: [0.35, 1.1],
    runTime: 2.5,
    /** Metres per second the splats need to get there. */
    speed: 10,
    /** Splats when the player bleeds, for a hit of 10. */
    own: 2,
    /** Marks kept on screen. The oldest dissolve first. */
    kept: 640,
    /** How bloody an enemy's body is when it dies, 0..1: 0.6 covers about two thirds of it, 0.85 nearly all. Builds up slowly at first. */
    gore: 0.6,
    /** Share of the blood on bodies that is dark, roughly. */
    goreDark: 0.45,
    /** Metres before the blood on a body repeats. Smaller: finer spatter. */
    goreSize: 1,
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

/** Light along the outline of enemies, so they stand out in the dark: colour and strength. */
export const RIM = { color: 0x8fa6c8, power: 0.07 };

/** Dirt on every wall and floor, painted by the map's own materials. It doesn't repeat with the textures under it. */
export const GRIME = {
  /** Metres one repeat of the fine pattern covers, and of the wide one that decides where it is dirty. */
  fine: 5.12,
  wide: 27,
  /** How much is covered on floors, walls and ceilings, 0..1. */
  floor: 0.62,
  wall: 0.5,
  ceiling: 0.55,
  /** Extra in corners and along the foot of walls, where the baked darkness is. */
  corners: 0.55,
  /** What the picture is multiplied by where it is dirtiest. */
  dirt: [0.3, 0.27, 0.22],
  /** Water stains running down walls: strength. */
  streaks: 0.6,
  /** Whole areas are lighter or darker by up to this share. */
  uneven: 0.3,
};

/** Old stains placed on floors and walls when a map opens: blood, cracks, leaks and litter. */
export const STAINS = {
  /** One for every this many square metres of floor, and at most this many. */
  every: 7,
  most: 520,
  /** Share that goes on a wall nearby, looked for within `reach`. */
  walls: 0.55,
  reach: 5,
  /** Share that is dried blood. */
  blood: 0.3,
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

/** Flames of a campfire: width, height and how far below its light they start, metres. Drawn in this many pixels. */
export const FIRE = { width: 0.95, height: 1.15, below: 0.62, pixels: [18, 24] };

export type LightKind = keyof typeof FX.light;

/** Bodies out of view stay as long as they are within this many metres, because their shadows may still fall into view. */
export const SHADOW_REACH = 14;

export const LAMPS = {
  /** Shadows of lamps farther away than this, in metres, stand still. */
  redraw: 32,
  /** Lamps and shadows fade over this many metres before they lose their place to a nearer one. */
  fade: 4,
  /** Light falls off with this power of the distance. */
  decay: 1.6,
  /** The halo around a visible lamp: metres across, strength, and how fast it follows being covered, per second. */
  halo: { size: 1.7, strength: 0.3, rate: 14,
    /** Seen up to this many metres away. */ far: 60,
    /** Beacons are this many times as large. */ beacon: 2.6 },
  /** A bracket reaches from the lamp to a wall within this distance. */
  bracket: 4,
};

/** The glow of a container that still holds something while the player aims at it from up to `range` metres, or could search it right now. */
export const FIND = {
  range: 14,
  color: 0xffb04a,
  strength: 0.3,
  /** Metres it stands out, so that it covers every side. */
  gap: 0.02,
  /** How quickly it comes and goes. */
  fade: 12,
  /** It breathes by this share, this many times a second. */
  breathe: 0.3,
  rate: 1.2,
};

/** The beams over extraction points and the signal that tells the player when transport is on its way. */
export const EXIT_FX = {
  /** Approach markers are tall. Once a vehicle arrives leave only a low ring around the place to stand. */
  dockedHeight: 0.55,
  height: 26,
  /** Green when available, amber while waiting for arrival, blue when boarding and violet during cooldown. */
  idle: { color: 0x3fae5a, opacity: 0.2 },
  called: { color: 0xffb347, opacity: 0.3, pulse: 0.12 },
  boarding: { color: 0x59caff, opacity: 0.52 },
  cooldown: { color: 0xb58cb9, opacity: 0.23 },
  /** Seconds per flash above ground and on a Metro platform. The active platform beam stays within the stop's height. */
  pulsePeriod: 1.05,
  platformPulsePeriod: 0.72,
  /** The signal at outdoor exits. Metres and seconds. */
  fireworks: {
    /** A shell climbs this long, to this height above the exit. */
    rise: 1.4,
    height: 52,
    /** When each goes up, how far from the middle it bursts, its colour, and how large it is. A salvo first, then one at a time until the signal is answered. */
    shells: [
      { at: 0, x: 0, y: 0, z: 0, color: 0xff3a24, size: 1.25 },
      { at: 1.1, x: -15, y: 5, z: 4, color: 0xffc933, size: 1 },
      { at: 1.9, x: 14, y: 2, z: -5, color: 0x39e85c, size: 1 },
      { at: 2.9, x: -6, y: 11, z: -8, color: 0x3f9dff, size: 1.1 },
      { at: 3.6, x: 9, y: 9, z: 8, color: 0xff4fc8, size: 1 },
      { at: 4.8, x: -17, y: -3, z: 0, color: 0xffc933, size: 0.9 },
      { at: 5, x: 17, y: -3, z: 0, color: 0x39e85c, size: 0.9 },
      { at: 5.3, x: 0, y: 14, z: 0, color: 0xff3a24, size: 1.6 },
      { at: 12, x: -7, y: 3, z: 0, color: 0xffc933, size: 1.1 },
      { at: 18.5, x: 7, y: 3, z: 0, color: 0xff3a24, size: 1.1 },
      { at: 25, x: 0, y: 6, z: 0, color: 0x39e85c, size: 1.3 },
    ],
    /** Sparks per shell, each drawn this many times along its streak, which is this many seconds long. */
    sparks: 150,
    trail: 9,
    streak: 0.34,
    /** How fast they fly out, how quickly the air stops them, how they fall, and how long they burn. */
    speed: 34,
    drag: 1.7,
    fall: 1.5,
    life: 2.3,
    /** Their width, and the fewest pixels any point may shrink to. */
    size: 0.85,
    least: 2,
    rocket: { color: 0xffd9a0, size: 1.1, tail: 32 },
    flash: { size: 34, life: 0.35, strength: 0.7 },
    /** What makes them stand out by day. */
    smoke: { puffs: 11, size: 13, spread: 9, life: 5, strength: 0.4 },
    /** Share of the real distance at which they are heard, so that they carry across the map. */
    near: 0.16,
  },
};
