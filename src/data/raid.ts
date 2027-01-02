import type { EnemyKind } from './enemies';

// First timing pass. Leave enough daylight for a daylight haul and a full night to cross town.
const DEPARTURE = 25 * 60;
/** Seconds until somebody sees the signal, for the ride to get here, and of the last boarding. */
const SIGNAL = 30, TRAVEL = 45, BOARD = 15;

const DUSK = 10 * 60, NIGHT = 15 * 60, FINAL_CALL = DEPARTURE - SIGNAL - TRAVEL - BOARD;

/** The rules of a raid: go in, search, get out alive with what fits in the backpack, see `INVENTORY` in items.ts. */
export const RAID = {
  /** F2 fast-forward multiplier. Last call always runs in real time. */
  debug: { speed: 1 },
  /** Elapsed simulation seconds. Final service leaves time for both arrival and boarding. */
  clock: { dusk: DUSK, night: NIGHT, finalCall: FINAL_CALL, departure: DEPARTURE },
  /** Degrees above the water at spawn and dusk. Set behind the valley before full night. */
  sun: { high: 42, low: 14, set: 0.75, startBearing: 105, endBearing: 124 },
  sleeper: {
    /** Seconds after sunset before the last undisturbed sleeper rises. */
    stagger: 4 * 60,
    /** Seconds before retrying a blocked path back into shade. */
    retry: 3,
    /** A visible living body this close wakes the sleeper. Check every fraction of a second. */
    contact: 1.25,
    check: 0.1,
    /** Noise radius in metres. Crouch steps pass quietly, a drawer stirs, a sprint wakes. */
    stir: 4,
    wake: 14,
    /** Quiet breaths and twitches use the low pose at a fraction of its normal rate. */
    idleRate: 0.08,
    cueHeight: 0.3,
    cueRange: 10,
    cueVolume: 0.45,
  },
  station: {
    /** Seconds between duty checks, to finish a transmission, and to miss a check-in. */
    tick: 0.2,
    radio: 2,
    missing: 35,
    /** Minimum seconds between reports and lifetime of an unconfirmed lead. */
    repeat: 12,
    memory: 75,
    /** Seconds to mobilise, between soldiers, before retrying and between patrols. */
    muster: 6,
    spacing: 3,
    retry: 5,
    cooldown: 60,
    /** Heavy losses justify a full fire team. Only one team may be out at a time. */
    losses: 3,
    pair: 2,
    team: 4,
    /** Metres kept clear at the gate, distance from home to hold, and close defensive range. */
    clearance: 15,
    /** Guards within this many metres of a field post check in there. Others defend the station. */
    postRadius: 10,
    /** Guards that start farther than this from the yard belong to another garrison and have no radio to it. */
    district: 70,
    home: 6,
    defend: 12,
  },
  nest: {
    /** Seconds after full dark, staggered by map order. */
    delay: 15,
    offset: 10,
    /** Seconds from groan to first arrival, between arrivals and between groups. */
    warning: 3,
    spacing: 2,
    interval: 48,
    /** By last call, seconds between groups have fallen to this. */
    lateInterval: 28,
    /** Wait this many seconds before trying a watched, occupied or full entrance again. */
    retry: 8,
    /** Keep the entrance clear of the player even around blind corners, in metres. */
    clearance: 8,
    /** Group size and maximum surviving reinforcements per entrance. */
    group: 2,
    limit: 18,
    /** Minimum seconds between street destinations while roaming. */
    patrol: 12,
    /** Range of the directional sound cue, in metres. */
    cue: 32,
  },
  /** Possessed that come out of the nearest nests to answer a called ride, until it has left. */
  answer: {
    /** Raid times at which the lists below hold, with a smooth change in between: start, dusk, night, last call. */
    at: [0, DUSK, NIGHT, FINAL_CALL],
    /** How many the call keeps busy. Whoever is already coming or fighting there counts, so the nests only send what is missing. */
    wanted: [4, 6, 10, 14],
    /** Seconds between two groups, which limits how fast the killed are replaced. */
    interval: [14, 11, 8, 6],
    /** Most in one group. */
    group: 3,
    /** Seconds from the signal to the first groan, and before looking again when enough are coming or every door is watched. */
    delay: 3,
    retry: 2,
    /** Sent from this many nests in turn, the nearest ones, no farther away than this. */
    nests: 2,
    range: 130,
    /** One that fights or searches this close to the stop counts as coming, in metres. */
    near: 30,
  },
  search: {
    /** Distance to the middle of a container, height difference, and how far off centre the player may look (radians). */
    reach: 2,
    height: 1.3,
    look: 0.9,
    /** Seconds between the noises a search makes. */
    every: 0.45,
  },

  boat: {
    /** Metres offshore when it comes into view. */
    distance: 160,
    /** Metres it gets away in this many seconds after casting off. */
    away: 90,
    sail: 9,
    /** What a body stands on and bumps into, around the docked centre at sea level: half the beam, bow and stern, the deck's height, and the cabin. */
    beam: 1.36,
    bow: -3.5,
    stern: 3.4,
    deck: 0.5,
    cabin: { beam: 0.99, from: -1.6, to: 0.5, roof: 2.35 },
    /** Possessed jump or climb aboard from this many metres away, while fewer than this many are on it. */
    leap: 3.4,
    boarders: 4,
  },
  train: {
    /** Tunnel travel in metres, seconds in the station approach, seconds to close doors. */
    distance: 25,
    /** Half of the open doorway, the carriage's length and width, and its height inside. */
    door: 1,
    length: 8,
    width: 1.3,
    height: 2.38,
    approach: 7,
    doors: 0.65,
  },
  transport: {
    /** Seconds waiting for a passenger, then cooldown after a miss. */
    wait: 40,
    cooldown: 60,
    /** Seconds to stay on board without a break, and fight, before it leaves. Stepping off sends it away empty. */
    countdown: 20,
    /** Seconds of the outbound journey before the results screen. */
    ride: 6,
  },
  exit: {
    /** Seconds until the signal is answered, then until the ride arrives, and both together. */
    signal: SIGNAL,
    travel: TRAVEL,
    time: SIGNAL + TRAVEL,
    /** Seconds available to board, for the last rescue and for exits without a vehicle. */
    board: BOARD,
    /** Seconds before the same stop can be called again after a miss. */
    cooldown: 90,
    /** Reach of the signal in metres. Only nearby possessed investigate it. */
    noise: 65,
  },

  /** Rises while the player is loud. When it is full the hill sends a group that knows where they are. */
  alarm: {
    /** Only sounds that carry this far count: gunshots, not running. */
    from: 40,
    /** Rise per second at a loudness of 100 m. A shotgun shell adds about 0.08, an SMG magazine 0.4. */
    rise: 0.28,
    /** Fall per second. */
    fall: 0.008,
    /** Where it starts again after a group was sent. */
    after: 0.3,
    /** What comes, the first time and later. The last one repeats. */
    squads: [
      ['possessed', 'possessed', 'sprinter'],
      ['possessed', 'possessed', 'sprinter', 'electrician'],
      ['possessed', 'possessed', 'sprinter', 'sprinter', 'electrician'],
      ['possessed', 'possessed', 'sprinter', 'sprinter', 'bruiser'],
    ] as EnemyKind[][],
    /** Nobody is sent while this many are alive. Has to leave room above the number the map starts with. */
    most: 100,
  },
};
