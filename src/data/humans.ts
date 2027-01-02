/** Tuning of the human factions, on top of what they share with every enemy in enemies.ts. Metres, seconds, radians and m/s. */
import type { WeaponId } from '../core/events';
import type { HumanKind } from './enemies';
import type { LootId } from './loot';
import type { PickupKind } from './pickups';
import type { SoundName } from './sounds';

const DEG = Math.PI / 180;

/** What a human can carry. Each model holds the ones its faction uses and shows one. The last four are the Militia's. */
export type HumanGun = 'smg' | 'shotgun' | 'revolver' | 'rifle' | 'carbine' | 'fal' | 'lmg' | 'pistol';

export interface HumanGunDef {
  /** Clips for holding it start with this, and this one plays when it fires. */
  prefix: '' | 'Pistol';
  clip: string;
  /** What the shot sounds like, and getting ready for one: the player's warning. */
  sound: SoundName;
  ready: SoundName;
  /** Plays the shot higher or lower than the player's gun it was made for. */
  pitch?: number;
  /** Left behind by whoever carried it. */
  ammo?: PickupKind;
  /** The player's version of it, which lies beside him. The Militia's leave no loose rounds with it. The battle rifle has none. */
  drops?: WeaponId;
  /** Comes this close before shooting at leisure, and shoots from up to `range` after having had the target in sight for a while. */
  hold: number;
  range: number;
  /** Shots in a row, seconds between them, pellets in each. */
  shots: number;
  every: number;
  pellets: number;
  /** Per pellet, to the player and to anybody else. */
  damage: number;
  toOthers: number;
  push: number;
  /** Half-angle of the cone, radians. */
  spread: number;
  /** Seconds of aiming before the first shot. For the last `commit` of them the aim stays where it is: this is what a sidestep dodges. */
  aim: number;
  commit: number;
  /** The aim follows sideways at this many m/s at the target. */
  track: number;
  /** Stands there this long after the last shot, and can't shoot again for `rest` seconds, at random in this range. */
  after: number;
  /** Heard while he stands there: seconds after the last shot, and what. Like the hands in the clip. */
  cues?: readonly { t: number; sound: SoundName }[];
  rest: readonly [number, number];
  /** How far it is heard, on the awareness ring and by other enemies. */
  cue: number;
  noise: number;
  /** The muzzle from his feet, metres to the right, up and ahead. Measured on the models. */
  muzzle: { right: number; up: number; ahead: number };
}

export const HUMAN_GUNS: Record<HumanGun, HumanGunDef> = {
  // Every 0.1 s, like the muzzle flashes in the clip.
  smg: {
    prefix: '', clip: 'FireAuto', sound: 'smg_fire', ready: 'smg_bolt', ammo: 'smg_ammo', drops: 'smg',
    hold: 12, range: 32, shots: 6, every: 0.1, pellets: 1, damage: 6, toOthers: 13, push: 0, spread: 2 * DEG,
    aim: 0.6, commit: 0, track: 4.6, after: 0.25, rest: [1.1, 1.9], cue: 45, noise: 30, muzzle: { right: 0.07, up: 1.36, ahead: 0.7 },
  },
  shotgun: {
    prefix: '', clip: 'FirePump', sound: 'shotgun_fire', ready: 'shotgun_pump', ammo: 'shells', drops: 'shotgun',
    hold: 7, range: 15, shots: 1, every: 0.9, pellets: 8, damage: 6, toOthers: 11, push: 3, spread: 4 * DEG,
    aim: 0.65, commit: 0.2, track: 5.5, after: 0.75, rest: [1.1, 1.8], cue: 50, noise: 34, muzzle: { right: 0.07, up: 1.36, ahead: 0.8 },
  },
  revolver: {
    prefix: 'Pistol', clip: 'PistolFire', sound: 'revolver_fire', ready: 'revolver_close', ammo: 'pistol_ammo', drops: 'revolver',
    hold: 11, range: 30, shots: 2, every: 0.6, pellets: 1, damage: 17, toOthers: 32, push: 1, spread: 1.2 * DEG,
    aim: 0.65, commit: 0.15, track: 5, after: 0.3, rest: [1.2, 2], cue: 45, noise: 32, muzzle: { right: 0.03, up: 1.43, ahead: 0.68 },
  },
  // The player's marksman rifle. One exact shot that hurts, a longer moment in which a sidestep dodges it, and then the bolt.
  // `cue` is that long so that getting ready, heard half as far, still warns somebody he shoots from `PROWL.behind`.
  // The sounds start a little before the hand moves, since each one covers a stroke of it.
  rifle: {
    prefix: '', clip: 'FireBolt', sound: 'rifle_fire', ready: 'rifle_close', ammo: 'rifle_ammo', drops: 'rifle',
    hold: 16, range: 45, shots: 1, every: 1, pellets: 1, damage: 45, toOthers: 95, push: 3, spread: 0.4 * DEG,
    aim: 0.8, commit: 0.25, track: 5, after: 0.85, cues: [{ t: 0.3, sound: 'rifle_open' }, { t: 0.5, sound: 'rifle_close' }],
    rest: [1.4, 2.2], cue: 64, noise: 40, muzzle: { right: 0.15, up: 1.34, ahead: 1.06 },
  },
  // The Militia's. Short controlled bursts.
  carbine: {
    prefix: '', clip: 'FireAuto', sound: 'smg_fire', ready: 'smg_bolt', pitch: 0.8, drops: 'smg',
    hold: 18, range: 40, shots: 4, every: 0.1, pellets: 1, damage: 7, toOthers: 15, push: 0, spread: 1.4 * DEG,
    aim: 0.6, commit: 0, track: 4.8, after: 0.25, rest: [1.2, 2], cue: 48, noise: 32, muzzle: { right: 0.07, up: 1.36, ahead: 0.8 },
  },
  // Few heavy rounds, one by one. The aim stops before the first, so changing direction then dodges it.
  fal: {
    prefix: '', clip: 'FireSemi', sound: 'rifle_fire', ready: 'rifle_close', pitch: 1.15, ammo: 'rifle_ammo',
    hold: 22, range: 50, shots: 2, every: 0.5, pellets: 1, damage: 19, toOthers: 36, push: 1, spread: 0.8 * DEG,
    aim: 0.75, commit: 0.15, track: 4.4, after: 0.35, rest: [1.6, 2.6], cue: 55, noise: 38, muzzle: { right: 0.07, up: 1.36, ahead: 0.9 },
  },
  // Keeps heads down: long bursts that scatter and trail far behind a runner.
  lmg: {
    prefix: '', clip: 'FireAuto', sound: 'smg_fire', ready: 'smg_bolt', pitch: 0.64, drops: 'smg',
    hold: 20, range: 42, shots: 14, every: 0.1, pellets: 1, damage: 5, toOthers: 10, push: 0, spread: 2.6 * DEG,
    aim: 0.8, commit: 0, track: 3.6, after: 0.4, rest: [1.8, 2.8], cue: 52, noise: 36, muzzle: { right: 0.07, up: 1.36, ahead: 0.8 },
  },
  pistol: {
    prefix: 'Pistol', clip: 'PistolFire', sound: 'revolver_fire', ready: 'revolver_close', pitch: 1.3, drops: 'revolver',
    hold: 12, range: 28, shots: 3, every: 0.45, pellets: 1, damage: 10, toOthers: 20, push: 0, spread: 1.3 * DEG,
    aim: 0.55, commit: 0.1, track: 5, after: 0.3, rest: [1, 1.7], cue: 42, noise: 30, muzzle: { right: 0.03, up: 1.43, ahead: 0.62 },
  },
};

/** What the human factions have in common. */
export const HUMANS = {
  /** Shoots from beyond the gun's `hold` after having had the target in sight this long. */
  patience: 1.1,
  /** Turning up and down while aiming, m/s at the target. */
  trackUp: 5,
  /** Stops a burst this long after losing sight. */
  suppress: 0.35,
  /** Seconds until he can aim again after being interrupted. */
  interrupted: 0.7,
  /** Runs to another spot for this long after shooting, at random in this range. */
  move: [0.7, 1.5] as readonly [number, number],
  /** Walks up to this speed, runs above it. */
  walks: 1.7,
  /** Keeps this far from the possessed while strolling around, so as not to set them off. */
  shun: 8,
};

export interface HumanGear {
  /** The chances of each gun, and how many looks the model has. One doesn't depend on the other. */
  guns?: Partial<Record<HumanGun, number>>;
  looks?: number;
  /** Instead: a fixed gun for each look, handed out in this order within a squad. */
  kits?: readonly { gun: HumanGun; look: number }[];
  /** What else he has on him: a find, `chance` of the time. */
  chance: number;
  finds: readonly LootId[];
}

export const HUMAN_GEAR: Record<HumanKind, HumanGear> = {
  scavenger: { guns: { rifle: 1 }, looks: 1, chance: 1, finds: ['canned_food', 'batteries', 'copper_wire', 'tools', 'medicine'] },
  gangster: { guns: { shotgun: 4, smg: 1, revolver: 1 }, looks: 3, chance: 0.4, finds: ['cash', 'cash', 'phone', 'gold_chain'] },
  // The operator, the breacher in heavy armour, the veteran, and the veteran's deputy with a sidearm.
  militia: {
    kits: [{ gun: 'carbine', look: 0 }, { gun: 'lmg', look: 1 }, { gun: 'fal', look: 2 }, { gun: 'pistol', look: 0 }],
    chance: 0.5, finds: ['radio', 'watch', 'cash', 'police_file'],
  },
};

/** Noticing and choosing enemies of another faction. */
export const FOES = {
  /** Seconds between looks, and how many in a row it takes to notice somebody. */
  every: 0.2,
  looks: 3,
  /** Sees them this far: calm, and already looking for trouble. A Scavenger who isn't running only at this share of it. */
  calmRange: 17,
  alertRange: 30,
  sneaking: 0.35,
  /**
   * Only within this distance of the player. Otherwise the factions would have wiped each other out before anybody gets there.
   */
  nearPlayer: 45,
  /** Leaves the player alone for somebody closer than this share of the distance to them, and the other way round. */
  prefer: 0.7,
  /** Hit by the player, it doesn't look at anybody else for this long. */
  hitByPlayer: 3,
  /** Gangsters let the possessed be until one gets this close, or is on its feet and coming within `awake`. */
  close: 5,
  awake: 14,
};

/** The Militia: moves and fights as a squad. Some keep the target's head down while others run to the next piece of cover. */
export const SQUAD = {
  /** Joins a squad with somebody this close when he appears, up to this many men. */
  near: 14,
  size: 4,

  // On patrol
  /** Places in the formation from the leader, metres to the right and behind him, and which way each one watches. */
  formation: [
    { right: 0, back: 0, watch: 0 }, { right: -1.8, back: 1.7, watch: 70 * DEG }, { right: 1.8, back: 2.3, watch: -70 * DEG }, { right: 0, back: 4, watch: 180 * DEG },
  ] as readonly { right: number; back: number; watch: number }[],
  /** Sets off when this far from his place and stops this close to it. Beyond `behind` he runs to catch up. */
  slack: 1.6,
  inPlace: 0.5,
  behind: 9,
  /** Walks this much faster than the leader, to keep up. */
  keepUp: 1.3,
  /** Goes down on one knee after standing in his place this long. */
  kneel: 1.2,

  // Cover
  /**
   * Looks for it this far away, at this many random places, this often in seconds. Every other place lies within `ahead` metres of
   * where he would like to be: at the best distance from the target, and to the side of it for the one who goes around.
   */
  reach: 15,
  ahead: 7,
  tries: 60,
  every: 0.3,
  /** Never closer to the target than this. */
  nearest: 6,
  /** Best distance from the target, as a share of the gun's `hold`. */
  best: 0.75,
  /** Each metre off that distance counts as this many metres of walking, and as this many while the squad closes in on a spot. */
  off: 1.5,
  offClosing: 3,
  /** Heights of what has to be hidden while he kneels, and of the eyes and the gun when he stands up to shoot. */
  kneeling: 1.05,
  standing: 1.6,
  /** Behind something tall he steps this far out to the side instead. */
  step: 0.9,
  /** Stays out there this long for a chance to shoot, then waits this long before he tries again. */
  out: 1.8,
  back: 1,
  /** Something low to shoot over is worth walking this much farther for than a corner. */
  low: 5,
  /** Two men want this much room between their places. Each metre less counts as `crowded` metres of walking. */
  apart: 3.5,
  crowded: 6,
  /** Avoids running past the target within this distance. */
  past: 5,
  /** Counts as there within this distance. */
  there: 0.35,

  // Fighting as a unit
  /** Share of the squad that may run at once. The others shoot meanwhile. At least one may. */
  movers: 0.5,
  /** Gives up on a run after this long. */
  runTime: 5,
  /** Takes another place when he hasn't been able to shoot from this one for so long. */
  patience: 4,
  /** The same while the squad doesn't see the player: it closes in rather than waits. */
  restless: 1.5,
  /** One man goes around: to this angle from the others, seen from the target, and not before he has been in cover this long. */
  flank: 65 * DEG,
  flankAfter: 2.5,
  /** This share of the angle will do once he is there. */
  wideEnough: 0.8,
  /** Each radian missing to that angle counts as this many metres of walking. */
  flankPull: 14,
  /** Below this share of his health he picks places this much farther back, metres. */
  weak: 0.4,
  fallBack: 8,
  /** Too close for cover: turns and shoots. */
  close: 4.5,
  /** After losing sight the squad keeps shooting at the spot for `pin` seconds while somebody runs, or for a machine gunner always. */
  blind: 0.3,
  pin: 5,
  /** It holds together and closes in this fast (m/s) for this many seconds before it goes and searches the place. */
  press: 9,
  closeIn: 2,
  /** How far the shout is heard when somebody runs, metres, and least time between two. */
  callCue: 20,
  callEvery: 2.5,
  // Holding a post
  /** A guard who hasn't been called away fights from within this many metres of his post. */
  leash: 7,
  /** Random places he looks at there for cover, instead of `tries`: it is a quarter of the area. */
  postTries: 20,
  /** Farther from it than this once things are calm, he walks back, but gives up after `giveUp` seconds. */
  strayed: 3,
  giveUp: 60,
  /**
   * Somebody attacked or killed is a call for help. `men`: how many go for each man who calls, at random in this range. The
   * first sets off after `react` seconds and the others `every` seconds apart. The same man counts again after `forget` quiet seconds.
   */
  help: { men: [1, 2] as readonly [number, number], react: 0.8, every: 2.5, forget: 25 },
  /** Shoots possessed who come this close, or who are after somebody within FOES.awake. */
  clear: 9,
};

/** The Scavenger: searches containers, hides, runs when he is found, and shoots when it is safe or he has no choice. */
export const PROWL = {
  /** Containers within this distance, one of the `choice` nearest. None with possessed within `danger` of it. */
  reach: 45,
  choice: 3,
  danger: 7,
  /** Containers he empties in one raid, and the slowest kind he bothers with, seconds. */
  most: 3,
  patient: 3,
  /** He takes longer than the player: this many times as long, plus `fumble` seconds. Heard this far. */
  slower: 2,
  fumble: 4,
  noise: 9,
  /** Seconds he strolls around between two containers, at random in this range. */
  rest: [8, 25] as readonly [number, number],
  /** Keeps out of the way of the possessed within this distance, and shoots when one that is after him gets this close. */
  wary: 15,
  cornered: 6,
  /** Speed while creeping up. Within `low` metres he crouches. */
  creep: 1.6,
  low: 14,
  sneak: 1.05,
  /** Hiding places: how far from him, from the target, and the best distance to lie in wait. */
  cover: 14,
  nearest: 5,
  farthest: 28,
  best: 13,
  tries: 45,
  /** Springs from his hiding place on a target this close who hasn't found him. */
  spring: 16,
  /** Shoots from up to this far, hidden or not, at a target who has looked elsewhere for `turned` seconds. */
  behind: 30,
  turned: 0.5,
  /** A player with him in sight within this angle of where they look finds him in `found` seconds. Then he runs. */
  view: 40 * DEG,
  found: 0.7,
  /**
   * Can't avoid a fight with a target that stays this close for `pressed` seconds although he runs, or that has kept him in sight
   * for `chased` seconds of running. Neither counts while he gets away from them by more than `gains` m/s.
   */
  tooClose: 3.5,
  pressed: 0.8,
  gains: 0.4,
  chased: 4,
  /** Running: hiding places up to this far away, and the best distance from the target. */
  bolt: 22,
  clear: 24,
  /** With no hiding place around he runs to a place in the open, if it is this much farther from them. */
  farther: 6,
  /** Has nowhere to run once he has looked for this long, seconds. */
  trapped: 0.5,
  /** Once found he keeps away for this long before he tries to ambush them again. */
  shy: 20,
  /** Lies in wait this long before creeping somewhere else, at random in this range. */
  wait: [6, 11] as readonly [number, number],
  /** Looks this far to either side while he listens, and how fast. */
  scan: 50 * DEG,
  scanRate: 0.7,
  /** Goes back to what he was doing this long after the last sign of the player. */
  calmAfter: 14,
};
