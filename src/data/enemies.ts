/**
 * Enemy tuning. Metres, seconds, radians and m/s unless noted. Ported from death-grid, one of its units being 2.7 m.
 * Senses, crowd and body are shared by every kind; ENEMIES holds what makes each one different.
 */

/** Enemy kinds that exist in the game. The Electrician and the Bruiser join in round 3. */
export const ENEMY_KINDS = ['possessed', 'sprinter'] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];

const DEG = Math.PI / 180;

export interface EnemyClip {
  seconds: number;
  loop?: boolean;
  /** When the blow lands. */
  hit?: number;
  /** Ground speed at which the feet don't slide, at playback rate 1. */
  pace?: number;
}

/** Reactions, falls and deaths every humanoid shares. */
const SHARED_CLIPS = {
  FlinchL: { seconds: 0.367 },
  FlinchR: { seconds: 0.367 },
  FlinchHead: { seconds: 0.4 },
  LegHit: { seconds: 0.467 },
  KnockBack: { seconds: 0.567 },
  DownIdle: { seconds: 1.2, loop: true },
  GetUp: { seconds: 0.9 },
  DeathBack: { seconds: 0.7 },
  DeathFront: { seconds: 0.9 },
  DeathHead: { seconds: 0.6 },
  Alert: { seconds: 0.6 },
} satisfies Record<string, EnemyClip>;

/** Must match the .glb files: the sim times hits by these numbers. */
export const ENEMY_CLIPS: Record<EnemyKind, Record<string, EnemyClip>> = {
  possessed: {
    ...SHARED_CLIPS,
    Idle: { seconds: 3, loop: true },
    Walk: { seconds: 1.333, loop: true, pace: 0.55 },
    Run: { seconds: 0.633, loop: true, pace: 3.2 },
    Attack: { seconds: 1.067, hit: 0.48 },
  },
  sprinter: {
    ...SHARED_CLIPS,
    Idle: { seconds: 2.4, loop: true },
    Run: { seconds: 0.467, loop: true, pace: 5.97 },
    Slash: { seconds: 0.533, hit: 0.267 },
    Leap: { seconds: 0.8, hit: 0.4 },
    EvadeL: { seconds: 0.5 },
    EvadeR: { seconds: 0.5 },
  },
};

/** Seconds to blend into a reaction or attack, and between loops such as standing and running. */
export const ANIM_FADE = { reaction: 0.07, loop: 0.16 };

export interface EnemyDef {
  hp: number;
  /** Slowest and fastest chase speed. Each enemy rolls its own, so a pack strings out. */
  speed: readonly [number, number];
  /** Share of the chase speed while looking for the player. */
  searchSpeed: number;
  /** Speed while milling around. The Possessed's Walk clip holds up to 0.85. */
  wanderSpeed: number;
  /** How fast it turns, radians per second, and how fast it picks up speed, per second. */
  turn: number;
  accel: number;
  /** Damage and shove per melee hit. */
  damage: number;
  push: number;
  /** Multiplies every shove it takes. */
  knock: number;
  /** Damage taken in quick succession that makes it flinch. Legs always stagger. */
  flinchAt: number;
  /** Leg damage that trips it. */
  tripAt: number;
  /** Hearing range multiplier. */
  hearing: number;
  /** Voice pitch multiplier. */
  pitch: number;
  /** Seconds between groans, at random in this range. */
  groan: readonly [number, number];
  /** Metres its footsteps carry on the awareness ring, and metres between them. */
  stepCue: number;
  stride: number;
  /** Goes straight for a visible target within this distance, if the ground in between allows it. */
  direct: number;
  /** How fast it scrambles up ledges. */
  climb: number;
  /** Where it waits for its turn to attack, metres from the target. */
  ring: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  possessed: {
    hp: 60, speed: [2.4, 3.5], searchSpeed: 0.55, wanderSpeed: 0.8, turn: 7, accel: 6,
    damage: 12, push: 2.5, knock: 1, flinchAt: 24, tripAt: 38, hearing: 1, pitch: 1, groan: [3, 8],
    stepCue: 11, stride: 1, direct: 8, climb: 3, ring: 1.7,
  },
  sprinter: {
    hp: 120, speed: [5.9, 6.5], searchSpeed: 0.5, wanderSpeed: 2.6, turn: 10, accel: 7,
    damage: 8, push: 2, knock: 1.15, flinchAt: 20, tripAt: 38, hearing: 1.25, pitch: 1.25, groan: [4, 9],
    stepCue: 14, stride: 1.4, direct: 14, climb: 4.5, ring: 4.5,
  },
};

/** Collision and movement of every human-sized body. */
export const BODY = {
  halfWidth: 0.3,
  height: 1.8,
  /** Highest ledge walked over without climbing. */
  step: 0.45,
  /** Steepest walkable slope, degrees. */
  maxSlope: 46,
  gravity: 24,
  maxFall: 40,
  /** Shoves fade at this rate per second on the ground and in the air: a shove of v carries v / drag metres. */
  knockDrag: 7,
  knockAirDrag: 2.5,
  knockMax: 15,
  /** Bodies closer than this (centre to centre) are pushed apart, at most this fast. */
  apart: 0.62,
  apartSpeed: 2.5,
  /** Closest an enemy gets to the player, and how fast the player shoulders it aside. */
  playerGap: 0.75,
  playerShove: 6,
  /** Below this it has fallen out of the map and goes back to where it last stood. */
  killY: -30,
};

/** Pathing and getting unstuck. */
export const PATHING = {
  /** Seconds between path lookups and between checks of the straight line to the target. */
  every: 0.06,
  directEvery: 0.18,
  /** Feet may differ this much from the ground between two probes of a straight line, probes being `probe` apart. */
  probe: 0.6,
  probeStep: 0.55,
  /** Slower than this share of the wanted speed counts as stuck. Each stage of the recovery lasts this long. */
  stuckShare: 0.2,
  stuckAfter: 0.5,
  sidestep: 0.45,
  /** After this many failed sidesteps it moves to the nearest node by itself, if that is within `rescueReach`. */
  rescueAfter: 3,
  rescueReach: 1.5,
  /** Starts climbing within this distance of the top's centre, or of the wall when it is in the way. */
  climbFrom: 0.8,
  climbWall: 1.7,
  /** Gives up on one drop or climb after this long. */
  linkTime: 3,
  /** A tactical sidestep (zigzag, flank, evade) needs ground this far ahead, at most this much lower. */
  footing: 0.9,
  footingDrop: 0.7,
};

/** Sight and hearing of enemies that aren't hunting. */
export const SENSES = {
  /** Half-angle and range of sight for a calm enemy, then for an alert one. */
  calmCone: 60 * DEG,
  calmRange: 32,
  alertCone: 80 * DEG,
  alertRange: 43,
  /** Looks this far up and down. */
  upDown: 55 * DEG,
  /** Once fighting, it keeps sight of the player in any direction within this range. */
  combatRange: 65,
  /** Seconds between looks. */
  every: 0.2,
  /** Seconds to fill the detection meter with the player centred: within `near` metres, and at full range. */
  near: 10.8,
  spotNear: 0.15,
  spotFar: 1,
  /** The meter at which it comes to look. At 1 it attacks. */
  suspicious: 0.5,
  /** The meter drains at this rate per second. */
  forget: 0.5,
  /** A crouched player beyond `near` looks this much closer to the edge of sight. */
  crouch: 0.6,
  /** Walls muffle sounds: the player's travel this share of their radius along the path, others in a straight line. */
  pathMuffle: 0.6,
  wallMuffle: 0.45,
  /** Keeps following around a corner this long after losing sight. */
  grace: 2.5,
  /** Calm again after this long without new evidence. */
  calmAfter: 25,
  /** Machete damage multiplier against an enemy that hasn't spotted the player. */
  sneak: 2.5,
  /** A body dead for less than this draws attention. */
  corpseFresh: 60,
  /** Metres at which shouts, cries and deaths are heard by other enemies. */
  shout: 27,
  cry: 13.5,
  death: 16,
};

/** Looking for the player. */
export const SEARCH = {
  /** Reaction time to the first clue: base plus up to `far` for a distant one, then to later ones. */
  react: 0.2,
  reactFar: 0.3,
  reactAgain: 0.1,
  /** Turning towards the clue before walking. */
  turn: 0.8,
  /** Seconds spent looking around, how far to either side, and how fast. */
  look: [1.5, 3] as readonly [number, number],
  scan: 70 * DEG,
  scanRate: 1.6,
  /** Wanders this far around the clue. */
  wander: [2.5, 8] as readonly [number, number],
  arrive: 1,
  stuck: 1.2,
  /** Sounds this close to the current clue don't make it start over. */
  same: 5,
};

/** Being hit. */
export const REACTION = {
  /** Damage counts towards a flinch for about this long. */
  memory: 0.5,
  /**
   * After a flinch it can't flinch again for `rest` seconds, plus `restMore` for each one in the last `chain` seconds, so
   * automatic fire can't hold it forever. A single hit of `heavy` damage only waits `heavyRest`.
   */
  rest: 0.5,
  restMore: 0.35,
  chain: 3,
  heavy: 30,
  heavyRest: 0.3,
  /** Every hit slows it to this share of its speed, coming back over `slowTime`. */
  slow: 0.45,
  slowTime: 0.35,
  /** Extra shove per point of damage, up to `shoveMax`, and extra for legs. */
  shove: 0.05,
  shoveMax: 1.5,
  legShove: 1.5,
  /** A leg hit of at least this much damage from this close always trips. */
  tripNear: 4,
  tripDamage: 15,
  /** Shoves above this speed count as being driven back, not as being stuck. */
  pushedBack: 0.5,
  /** A headshot needs this share of the damage to make it flinch. */
  headShare: 0.5,
  /** Dying with this much shove throws it on its back. */
  thrown: 8,
  /** Getting up, it can be knocked down again after this share of the clip. */
  upAgain: 0.65,
  /** Shot out of the air it starts falling from this high. */
  shotDownLift: 0.4,
  /** How fast it turns to face the blow while falling, radians per second. */
  fallTurn: 30,
  /** Lying time before getting up, at random in this range. */
  lie: [0.5, 1] as readonly [number, number],
  /** A falling body with this much shove knocks into bodies within `spillRange`, passing on this share. */
  spill: 4,
  spillRange: 1.6,
  spillShare: 0.6,
  /** A passed-on shove of this much makes the neighbour stagger. */
  spillFlinch: 3,
  /** Guarded by the machete: staggers at this playback rate, thrown back this fast, and waits before attacking again. */
  reelRate: 0.6,
  reelPush: 5,
  reelWait: 1,
  /** Blood drops when another enemy hits it, and how far each sound carries on the awareness ring. */
  blood: 4,
  hurtCue: 15,
  deathCue: 18,
  /** Least time between two cries. */
  cryEvery: 0.25,
};

/** Who may attack, and how a crowd behaves around the player. */
export const CROWD = {
  /** Enemies attacking the player at once, and the least time between two blows. */
  attackers: 2,
  gap: 0.4,
  /** Half-angle of what counts as in front of the player. */
  front: 50 * DEG,
  /** Attackers behind the player queue as if they were this many metres further away. */
  behind: 6,
  /** Waiting this many seconds is worth a metre in the queue. */
  patience: 0.8,
  /** An attacker out of view growls this long before it may start, and the growl counts for `growlLasts`. */
  growl: 0.45,
  growlLasts: 3,
  /** Personal space: neighbours within this distance steer apart, up to this share of their speed. */
  space: 1.15,
  spread: 0.9,
  /** Someone ahead within this distance and this close to the line makes it walk around them, turning by `around`. */
  queue: 1.8,
  queueWidth: 0.6,
  around: 55 * DEG,
  /**
   * Surrounding: within this distance of the player, those closer together than `share` around them move apart, turning by
   * up to `surround` on the way in.
   */
  close: 6,
  share: 75 * DEG,
  surround: 75 * DEG,
  /** Lurching sway: angle and rate. */
  sway: 0.2,
  swayRate: 0.9,
  /** Slack around the waiting ring before it moves again, and how fast it shuffles there. */
  ringSlack: 0.45,
  shuffle: 0.85,
  /** Gathers this close below a player on a perch nobody can climb. */
  perch: 2.4,
  /** Blows reach targets whose feet are this much higher or lower. */
  above: 1.4,
  below: 1.2,
  /** Turns back to the player after fighting another enemy this long. */
  grudge: 8,
  /** Least time between any two groans, and between any two footsteps, of the whole crowd. */
  groanGap: 0.4,
  stepGap: 0.07,
  groanCue: 22,
  alertCue: 32,
  attackCue: 18,
  bladeCue: 14,
  /** Bodies kept before the oldest is removed. */
  corpses: 20,
};

/** The Possessed's double claw. */
export const CLAW = {
  /** Starts within this distance. */
  range: 1.9,
  /** Follows the target until here, then the bearing is fixed: this is what a sidestep dodges. */
  commit: 0.25,
  /**
   * Share of the target's own movement it allows for when it fixes the bearing. Walking on past it gets the player hit,
   * changing direction in answer to the raised arms doesn't.
   */
  lead: 0.65,
  /** Steps in between these times, up to this fast, to end this far from the target. */
  lungeFrom: 0.12,
  lungeSpeed: 3,
  stop: 1.05,
  /** Reaches this far forward and to either side of its centre line. The arms reach 0.95 m, the player is 0.35 m thick. */
  reach: 1.5,
  width: 0.6,
  /** Seconds after the start at which it moves again. */
  end: 0.95,
  /** Pause before the next one, at random in this range. */
  cooldown: [0.4, 1.1] as readonly [number, number],
};

/** The Sprinter's leap, slashes and retreat. */
export const BLADE = {
  /** Leaps from between these distances. */
  leapFrom: 2.8,
  leapTo: 5,
  /** Playback rates: the crouch is slowed down as a warning, and so is the flight. */
  crouchRate: 0.33,
  flightRate: 0.85,
  /** Clip times of leaving the ground, fixing the bearing, landing and being able to move on. */
  takeoff: 0.13,
  commit: 0.08,
  land: 0.37,
  leapEnd: 0.6,
  /**
   * Share of the target's own movement she allows for when she fixes the bearing. Walking on through the crouch gets the
   * player hit, stepping aside in answer to it doesn't.
   */
  lead: 0.7,
  /** Lands this far from where she expects the target. */
  stop: 1,
  /** Leap and slash reach forward and to either side. */
  reach: 1.65,
  width: 0.7,
  leapPush: 4,
  /** Slashes from within this distance when it is too close to leap. */
  slashRange: 1.9,
  /** An opening slash winds up at this rate until `slashCommit` of the clip. Follow-ups run at full speed. */
  slashRate: 0.45,
  slashCommit: 0.12,
  slashStop: 1.1,
  slashSpeed: 9,
  slashEnd: 0.46,
  /** Further slashes after a hit and after a miss, at random in these ranges. */
  chainHit: [0, 1] as readonly [number, number],
  chainMiss: [1, 2] as readonly [number, number],
  /** Follows up on targets within this distance. */
  chainReach: 3,
  /** Longest wait for a free moment before a follow-up. */
  chainWait: 0.35,
  /** The hop away: speed, share of it that goes backwards, and when it is in the air. */
  evadeSpeed: 6.5,
  evadeBack: 0.55,
  /** Free ground the hop needs. */
  evadeRoom: 1.5,
  evadeFrom: 0.05,
  evadeTo: 0.37,
  /** Circles out of reach this long before the next attack, at this share of its speed. */
  cooldown: [1.3, 2.4] as readonly [number, number],
  circle: 0.62,
  /** Starts circling this far outside her ring. */
  ringEdge: 1.2,
  /** Zigzag while closing in: angle, rate and the distance below which it runs straight. */
  zigzag: 0.55,
  zigzagRate: 5,
  zigzagStop: 5.5,
  /** Approaches from the side beyond this distance, turned by this angle. */
  flankBeyond: 7,
  flank: 32 * DEG,
  /** Speed multiplier once it has a clear run. */
  rush: 1.05,
};
