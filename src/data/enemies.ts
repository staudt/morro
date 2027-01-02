/**
 * Enemy tuning. Metres, seconds, radians and m/s unless noted. Ported from death-grid, one of its units being 2.7 m.
 * Senses, crowd and body are shared by every kind; ENEMIES holds what makes each one different.
 */

import type { SoundName } from './sounds';

export const ENEMY_KINDS = ['possessed', 'sprinter', 'electrician', 'bruiser', 'scavenger', 'gangster', 'militia'] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];
export type HumanKind = 'scavenger' | 'gangster' | 'militia';
/** Members of different factions fight on sight. What each one does about it is in FOES, in humans.ts. */
export type Faction = 'possessed' | HumanKind;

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

/** Every human. They hold a long gun in these. */
const HUMAN_CLIPS = {
  ...SHARED_CLIPS,
  Alert: { seconds: 0.8 },
  Idle: { seconds: 3, loop: true },
  Run: { seconds: 0.6, loop: true, pace: 4.056 },
  Aim: { seconds: 2, loop: true },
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
  electrician: {
    ...SHARED_CLIPS,
    Idle: { seconds: 2.4, loop: true },
    Walk: { seconds: 1.2, loop: true, pace: 0.78 },
    Run: { seconds: 0.633, loop: true, pace: 3.2 },
    Throw: { seconds: 1.067, hit: 0.533 },
    Shock: { seconds: 0.8, loop: true },
  },
  bruiser: {
    Idle: { seconds: 2.4, loop: true },
    Walk: { seconds: 1.333, loop: true, pace: 0.85 },
    Run: { seconds: 0.8, loop: true, pace: 2.19 },
    SpinUp: { seconds: 0.6 },
    Fire: { seconds: 1, loop: true },
    Lower: { seconds: 0.4 },
    Kick: { seconds: 0.5, hit: 0.2 },
    FlinchL: { seconds: 0.367 },
    FlinchR: { seconds: 0.367 },
    FlinchHead: { seconds: 0.4 },
    LegHit: { seconds: 0.467 },
    Kneel: { seconds: 1.4 },
    DeathBack: { seconds: 0.9 },
    DeathFront: { seconds: 1.1 },
    DeathHead: { seconds: 0.9 },
    Alert: { seconds: 0.9 },
  },
  scavenger: {
    ...HUMAN_CLIPS,
    Walk: { seconds: 1, loop: true, pace: 1 },
    Hide: { seconds: 4, loop: true },
    Sneak: { seconds: 1.133, loop: true, pace: 0.689 },
    Loot: { seconds: 4, loop: true },
    FireBolt: { seconds: 1 },
  },
  gangster: {
    ...HUMAN_CLIPS,
    Walk: { seconds: 0.933, loop: true, pace: 1.25 },
    // The ones starting with Pistol are for the revolver.
    PistolIdle: { seconds: 3, loop: true },
    PistolWalk: { seconds: 0.933, loop: true, pace: 1.25 },
    PistolRun: { seconds: 0.6, loop: true, pace: 4.056 },
    PistolAim: { seconds: 2, loop: true },
    FireAuto: { seconds: 0.6, loop: true },
    FirePump: { seconds: 0.867 },
    PistolFire: { seconds: 0.433 },
  },
  militia: {
    ...HUMAN_CLIPS,
    Alert: { seconds: 0.967 },
    Walk: { seconds: 0.933, loop: true, pace: 1.214 },
    Hide: { seconds: 4, loop: true },
    FireAuto: { seconds: 0.6, loop: true },
    FireSemi: { seconds: 0.4 },
    PistolIdle: { seconds: 3, loop: true },
    PistolWalk: { seconds: 0.933, loop: true, pace: 1.214 },
    PistolRun: { seconds: 0.6, loop: true, pace: 4.056 },
    PistolAim: { seconds: 2, loop: true },
    PistolHide: { seconds: 4, loop: true },
    PistolFire: { seconds: 0.433 },
  },
};

/** Seconds to blend into a reaction or attack, and between loops such as standing and running. */
export const ANIM_FADE = { reaction: 0.07, loop: 0.16 };

/** Bodies the map has to have room for. Each one gets its own navigation grid. */
export const SIZES = {
  man: { halfWidth: 0.3, height: 1.8, climbs: true },
  giant: { halfWidth: 0.42, height: 2.1, climbs: false },
};
export type BodySize = keyof typeof SIZES;

/** What it sounds like. */
export type Voice = Record<'groan' | 'alert' | 'hurt' | 'death', SoundName>;
const DEAD_VOICE: Voice = { groan: 'enemy_groan', alert: 'enemy_alert', hurt: 'enemy_hurt', death: 'enemy_death' };
const BRUTE_VOICE: Voice = { groan: 'brute_groan', alert: 'brute_alert', hurt: 'enemy_hurt', death: 'brute_death' };

export interface EnemyDef {
  faction: Faction;
  voice: Voice;
  size: BodySize;
  /** Thickness of the hitboxes, compared to the Possessed. */
  girth: number;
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
  /** Share of the slowdown from being hit that it feels. All of it unless given. */
  slowed?: number;
  /** Leg damage that trips it. */
  tripAt: number;
  /** Share of a weapon's knockdown chance that works on it. */
  topple: number;
  /** Goes down on one knee where others are thrown on their backs. */
  kneels: boolean;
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
  /** How fast the player can shoulder it aside, m/s. */
  yields: number;
  /** Waiting its turn, it steps into the way of a player who tries to leave, this fast. 0: doesn't. */
  bars: number;
  /** Height a shooter shoots from. The others have none. */
  gun?: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  possessed: {
    faction: 'possessed', voice: DEAD_VOICE,
    size: 'man', girth: 1, topple: 1, kneels: false,
    hp: 60, speed: [3, 4.4], searchSpeed: 0.55, wanderSpeed: 0.8, turn: 7, accel: 6,
    damage: 12, push: 2.5, knock: 1, flinchAt: 24, tripAt: 38, hearing: 1, pitch: 1, groan: [3, 8],
    stepCue: 11, stride: 1, direct: 8, climb: 3, ring: 1.7, yields: 1.2, bars: 2.6,
  },
  sprinter: {
    faction: 'possessed', voice: DEAD_VOICE,
    size: 'man', girth: 1, topple: 1, kneels: false,
    hp: 120, speed: [7.6, 8.3], searchSpeed: 0.5, wanderSpeed: 2.6, turn: 10, accel: 7,
    damage: 14, push: 3, knock: 1.15, flinchAt: 20, tripAt: 38, hearing: 1.25, pitch: 1.25, groan: [4, 9],
    stepCue: 14, stride: 1.4, direct: 14, climb: 4.5, ring: 4.5, yields: 1, bars: 0,
  },
  electrician: {
    faction: 'possessed', voice: DEAD_VOICE,
    size: 'man', girth: 1.05, topple: 1, kneels: false,
    hp: 105, speed: [3.7, 4.2], searchSpeed: 0.55, wanderSpeed: 0.75, turn: 7, accel: 7,
    damage: 14, push: 1.5, knock: 0.9, flinchAt: 26, tripAt: 38, hearing: 1.1, pitch: 0.9, groan: [5, 10],
    stepCue: 12, stride: 1, direct: 10, climb: 3, ring: 1.7, yields: 1.2, bars: 0, gun: 1.5,
  },
  // Damage and push are the kick's.
  bruiser: {
    faction: 'possessed', voice: BRUTE_VOICE,
    size: 'giant', girth: 1.45, topple: 0.5, kneels: true,
    hp: 260, speed: [2.6, 2.9], searchSpeed: 0.6, wanderSpeed: 0.8, turn: 5, accel: 5,
    damage: 15, push: 11, knock: 0.25, flinchAt: 70, tripAt: 56, hearing: 0.9, pitch: 0.68, groan: [5, 11],
    stepCue: 18, stride: 0.95, direct: 12, climb: 0, ring: 6, yields: 0.3, bars: 0, gun: 1.05,
  },
  // The humans' damage and push are in HUMAN_GUNS, in humans.ts.
  scavenger: {
    faction: 'scavenger', voice: { groan: 'mask_breath', alert: 'mask_breath', hurt: 'human_hurt', death: 'human_death' },
    // Hard to stop, so that he gets away: faster than the player walks, slower than they sprint.
    size: 'man', girth: 1.1, topple: 0.35, kneels: false,
    hp: 200, speed: [7.2, 7.6], searchSpeed: 0.35, wanderSpeed: 1.5, turn: 9, accel: 8,
    damage: 0, push: 0, knock: 0.6, flinchAt: 60, slowed: 0.35, tripAt: 90, hearing: 1.3, pitch: 0.88, groan: [4, 8],
    stepCue: 9, stride: 1.3, direct: 10, climb: 3, ring: 4, yields: 1.2, bars: 0, gun: 1.35,
  },
  gangster: {
    faction: 'gangster', voice: { groan: 'human_mutter', alert: 'human_alert', hurt: 'human_hurt', death: 'human_death' },
    size: 'man', girth: 1.05, topple: 1, kneels: false,
    hp: 90, speed: [4.3, 5], searchSpeed: 0.6, wanderSpeed: 1.2, turn: 8, accel: 7,
    damage: 0, push: 0, knock: 1, flinchAt: 28, tripAt: 38, hearing: 1, pitch: 1, groan: [5, 14],
    stepCue: 13, stride: 1.3, direct: 12, climb: 3, ring: 4, yields: 1.2, bars: 0, gun: 1.35,
  },
  // Plates and training: takes more than a Gangster, and is harder to stagger or throw over.
  militia: {
    faction: 'militia', voice: { groan: 'human_mutter', alert: 'human_alert', hurt: 'human_hurt', death: 'human_death' },
    size: 'man', girth: 1.1, topple: 0.6, kneels: false,
    hp: 140, speed: [4.9, 5.3], searchSpeed: 0.5, wanderSpeed: 1.2, turn: 9, accel: 8,
    damage: 0, push: 0, knock: 0.75, flinchAt: 45, slowed: 0.7, tripAt: 60, hearing: 1.15, pitch: 0.85, groan: [9, 20],
    stepCue: 15, stride: 1.3, direct: 12, climb: 3, ring: 6, yields: 1, bars: 0, gun: 1.35,
  },
};

/** Collision and movement of every body. Their sizes are in SIZES. */
export const BODY = {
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
  /** Bodies are pushed apart when their centres are closer than both half widths and this, at most this fast. */
  apart: 0.02,
  apartSpeed: 2.5,
  /** Closest an enemy gets to the player, on top of its half width, and how fast it is moved out again when it got closer. */
  playerGap: 0.45,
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
  calmRange: 24,
  alertCone: 80 * DEG,
  alertRange: 38,
  /** Looks this far up and down. */
  upDown: 55 * DEG,
  /** Once fighting, it keeps sight of the player in any direction within this range. */
  combatRange: 65,
  /** Seconds between looks. */
  every: 0.2,
  /** Seconds to fill the detection meter with the player centred: within `near` metres, and at full range. */
  near: 8,
  spotNear: 0.2,
  spotFar: 1.6,
  /** The meter at which it comes to look. At 1 it attacks. */
  suspicious: 0.5,
  /** The meter drains at this rate per second. */
  forget: 0.5,
  /** A crouched player beyond `near` looks this much closer to the edge of sight. */
  crouch: 0.6,
  /** Walls muffle sounds: the player's travel this share of their radius along the path, others in a straight line. */
  pathMuffle: 0.6,
  wallMuffle: 0.45,
  /** Sounds that carry this far, such as gunshots, make them run there instead of walking. */
  loud: 40,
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
  /** Strolling with nothing going on: seconds between walks, and how much less they look around. */
  rest: [3, 11] as readonly [number, number],
  calmScan: 0.4,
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
  /** Seconds after getting up from one knee before it can be brought down again. */
  kneelRest: 3.5,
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
  /**
   * Calm enemies farther than this from the player stand still and cost nothing, until the player comes back or they hear something. Has to be
   * farther than the mist lets anybody see. They fall asleep `drowsy` metres farther out, so nobody flickers at the edge.
   */
  sleep: 140,
  drowsy: 5,
  /** Enemies attacking the player at once, and the least time between two blows. */
  attackers: 2,
  gap: 0.4,
  /** Enemies shooting at the player at once, on top of those, and the least time between two of them starting. */
  shooters: 2,
  shooterGap: 0.9,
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
  /**
   * Getting in the way: a player moving faster than `leaves`, whose path passes within `barReach` of a waiting enemy that isn't
   * behind them, is headed off, until it is within `barClose` of the path.
   */
  leaves: 1.5,
  barReach: 1.7,
  barClose: 0.15,
  /** Gathers this close below a player on a perch nobody can climb. */
  perch: 2.4,
  /** Seconds before it tries again to get onto a boat. */
  leaps: 0.8,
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
  lungeSpeed: 4,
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
  leapTo: 6,
  /** Playback rates: the crouch is slowed down as a warning, and so is the flight. */
  crouchRate: 0.4,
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
  reach: 1.75,
  width: 0.75,
  /** The leap hits harder than a slash: damage multiplier and shove. */
  leapDamage: 1.5,
  leapPush: 5,
  /** Slashes from within this distance when it is too close to leap. */
  slashRange: 1.9,
  /** An opening slash winds up at this rate until `slashCommit` of the clip. Follow-ups run at full speed. */
  slashRate: 0.55,
  slashCommit: 0.12,
  slashStop: 1.1,
  slashSpeed: 11,
  slashEnd: 0.46,
  /** Further slashes after a hit and after a miss, at random in these ranges. */
  chainHit: [1, 2] as readonly [number, number],
  chainMiss: [1, 3] as readonly [number, number],
  /** Follows up on targets within this distance. */
  chainReach: 3,
  /** Longest wait for a free moment before a follow-up. */
  chainWait: 0.35,
  /** The hop away: speed, share of it that goes backwards, and when it is in the air. */
  evadeSpeed: 7.5,
  evadeBack: 0.55,
  /** Free ground the hop needs. */
  evadeRoom: 1.5,
  evadeFrom: 0.05,
  evadeTo: 0.37,
  /** Circles out of reach this long before the next attack, at this share of its speed. */
  cooldown: [0.9, 1.8] as readonly [number, number],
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

/** Who gets in the way of the enemies' bullets and lightning: the player's radius, and height above the eyes. */
export const ENEMY_SHOTS = { playerRadius: 0.32, overEye: 0.12 };

/** The Electrician's lightning balls. */
export const VOLT = {
  /** Throws from within `near` as soon as he has a line of sight, and from up to `far` after having had one for `patience`. */
  near: 15,
  far: 40,
  patience: 1.25,
  /** Balls per volley, at random in this range. */
  volley: [2, 3] as readonly [number, number],
  /** Seconds after a release at which the next throw starts. */
  next: 0.3,
  /**
   * Share of the target's movement each ball of a volley allows for. The first goes where the player is, the second where they
   * are running to, so a volley is dodged by changing direction rather than by running on.
   */
  lead: [0, 0.8, 0.35] as readonly number[],
  /** The ball: m/s, radius, and how far it flies. */
  speed: 18,
  radius: 0.12,
  range: 70,
  /** Seconds a burst is visible, and how far it is heard by enemies. */
  burst: 0.16,
  noise: 9,
  /** Where it leaves the hand: up and ahead of his feet. */
  up: 1.5,
  ahead: 0.7,
  /** Pause after a volley, at random in this range. He runs to another spot for `move` of it. */
  cooldown: [1.7, 2.6] as readonly [number, number],
  move: [0.7, 1.4] as readonly [number, number],
  /** The charge is heard this far. */
  cue: 26,
  /** Killed or knocked over while the ball grows in his hand, from this time on, it goes off and hurts everybody around. */
  volatileFrom: 0.15,
  blastRadius: 3.2,
  blastDamage: 45,
  blastPlayer: 12,
  blastPush: 6,
};

/** Shooters with no way to the player look for a place to shoot from. */
export const VANTAGE = {
  /** Seconds between checks, and without a way to the player before looking for one. */
  every: 0.3,
  patience: 0.9,
  /** This close to the place counts as being there. */
  arrive: 0.35,
  /** Metres from the player. */
  nearest: 4,
  farthest: 24,
  /** Random places looked at per check. */
  tries: 60,
};

/** His touch: holds on and hurts in quick ticks until the target gets away. */
export const SHOCK = {
  range: 2.1,
  /** Lets go beyond this distance. */
  reach: 2.7,
  windup: 0.3,
  every: 0.15,
  damage: 4,
  /** Lets go by himself after this long, and waits before the next one. */
  longest: 1.2,
  cooldown: 1.1,
  cue: 18,
};

/** The Bruiser's minigun. */
export const ROTARY = {
  /** Opens fire from within `near` on sight, and from up to `far` after having had a line of sight for `patience`. */
  near: 14,
  far: 60,
  patience: 0.7,
  /** Rounds per burst and seconds between them. */
  shots: 48,
  every: 1 / 14,
  damage: 3,
  /** Spread in radians: every third round flies wide. */
  core: 0.9 * DEG,
  wide: 4.2 * DEG,
  /** His aim follows sideways at this many m/s at the target. Strafing nearly keeps up with it, running leaves it behind. */
  track: 5.2,
  /** Up and down. */
  trackUp: 5,
  /** Keeps firing at the last bearing this long after losing sight. */
  suppress: 0.8,
  /** Where the bullets start, from his feet: right, up and ahead. */
  right: 0.29,
  up: 1.05,
  ahead: 0.95,
  range: 80,
  /** Seconds until he can fire again, after a whole burst and after being interrupted. */
  rest: [1.6, 2.4] as readonly [number, number],
  interrupted: 0.8,
  /** How far it is heard, on the awareness ring and by other enemies. */
  cue: 50,
  noise: 40,
};

/** His kick, for anybody who comes too close. Uses his `damage` and `push`. */
export const BOOT = {
  range: 2.1,
  reach: 2.3,
  width: 0.75,
  /** Turns after the target until this time. */
  commit: 0.12,
  cooldown: 1.9,
};
