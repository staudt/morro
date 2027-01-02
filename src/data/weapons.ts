import type { HitZone, WeaponId } from '../core/events';
import type { SoundName } from './sounds';

/** A sound at a moment of a clip, in seconds. */
export interface Cue { t: number; sound: SoundName }

export interface WeaponDef {
  name: string;
  /** Damage per bullet, pellet or blade hit, before falloff and zone. */
  damage: number;
  /** Damage multiplier per hit zone. */
  zone: Record<HitZone, number>;
  /** Rays per shot. */
  pellets: number;
  /** Full damage up to `near` metres, then linear down to `min` (a multiplier) at `far` and beyond. */
  falloff: { near: number; far: number; min: number };
  /** Bullets stop after this many metres. */
  range: number;
  /** Cone half-angles in degrees. */
  spread: {
    /** Standing still, from the hip. */
    hip: number;
    /** Standing still, fully aimed. */
    ads: number;
    /** Added at sprinting speed, in proportion below it. */
    move: number;
    /** Added while airborne or mantling. */
    air: number;
    /** Added while sliding. */
    slide: number;
    /** Multiplies the whole cone while crouched on the ground. */
    crouch: number;
    /** Share of bloom, move, air and slide spread that remains when fully aimed. */
    adsKeep: number;
  };
  /** Each shot adds perShot degrees up to max. It drains at recover degrees per second. */
  bloom: { perShot: number; max: number; recover: number };
  recoil: {
    /**
     * View kick per shot in degrees, [up, left]. Automatic guns walk through the list while the trigger is held and
     * stay on the last entry. Single-shot guns have one entry.
     */
    pattern: readonly (readonly [number, number])[];
    /** Random share on top, plus or minus degrees on each axis. Small, so the pattern can be learned. */
    jitter: number;
    /** Multiplies the kick when fully aimed. */
    ads: number;
    /** How fast the kick reaches the view, per second. High is snappy, low is a push. */
    rise: number;
    /** Seconds after a shot before the aim starts to come back. Must exceed the fire interval of automatic guns. */
    delay: number;
    /** How fast the aim comes back, per second. */
    recover: number;
    /** Seconds without a shot after which the pattern starts over. */
    reset: number;
  };
  /** Seconds between shots. The shotgun's covers the pump, the rifle's the bolt. */
  interval: number;
  /** Keeps firing while the trigger is held. */
  auto: boolean;
  /** Seconds from hip to fully aimed, and back. */
  adsTime: number;
  /** Multiplies the view's FOV when fully aimed. */
  adsZoom: number;
  /** Walk speed multiplier when fully aimed. For the machete: while guarding. */
  adsMove: number;
  /** Walk speed multiplier with this weapon in hand. */
  move: number;
  /** Seconds from sprinting to being able to fire. */
  sprintOut: number;
  /** Metres at which enemies hear a shot or swing in the open. Walls take about half. */
  noise: number;
  magSize: number;
  /** Most spare rounds the player can carry. -1 is unlimited. */
  reserveMax: number;
  /** Spare rounds at the start for whoever carries the gun. */
  reserveStart: number;
  /** 'clip': all at once into an empty gun when the spare rounds fill it, else one by one like 'shells'. */
  reload: 'none' | 'mag' | 'shells' | 'clip';
  /** Push on a light body in m/s, per bullet or pellet at full damage. */
  force: number;
  /** Chance of knocking a light enemy down when everything lands at full damage. Scales with the damage dealt. */
  knockdown: number;
  /** Camera shake per shot, 0..1. */
  shake: number;
  /** Every nth round of a burst (SMG), or the first n pellets of a shell, draws a tracer. */
  tracers: { every: number; perShot: number };
  /** The shot, and what is heard during clips, by clip name. */
  sounds: { fire: SoundName; cues: Readonly<Record<string, readonly Cue[]>> };
}

/** Raycaster zones: legs take 60%. Heads are per weapon. */
const LEG = 0.6;

/**
 * Tuned from death-grid, one of its units being 2.7 m. Against a 60 HP Possessed: revolver 2 body shots or 1 head shot
 * (0.34 s), shotgun 1 shell within 10 m from the hip and 14 m aimed, SMG 5 body shots (0.30 s) or 3 to the head, rifle
 * 1 shot to the head or body at any distance, machete 2 swings or 1 charged chop.
 */
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  machete: {
    name: 'MACHETE',
    damage: 46,
    zone: { head: 1, body: 1, leg: 1 },
    pellets: 0,
    falloff: { near: 1, far: 1, min: 1 },
    range: 0,
    spread: { hip: 0, ads: 0, move: 0, air: 0, slide: 0, crouch: 1, adsKeep: 0 },
    bloom: { perShot: 0, max: 0, recover: 0 },
    recoil: { pattern: [[0, 0]], jitter: 0, ads: 1, rise: 40, delay: 0.1, recover: 9, reset: 0.2 },
    interval: 0.42,
    auto: false,
    adsTime: 0.12,
    adsZoom: 1,
    adsMove: 0.7,
    move: 1.05,
    sprintOut: 0,
    noise: 4,
    magSize: 0,
    reserveMax: 0,
    reserveStart: 0,
    reload: 'none',
    force: 4.9,
    knockdown: 0.35,
    shake: 0.16,
    tracers: { every: 1, perShot: 0 },
    sounds: { fire: 'machete_swing', cues: {} },
  },
  revolver: {
    name: '.38 REVOLVER',
    damage: 36,
    zone: { head: 2.5, body: 1, leg: LEG },
    pellets: 1,
    falloff: { near: 30, far: 80, min: 0.6 },
    range: 110,
    spread: { hip: 0.6, ads: 0.05, move: 0.7, air: 1.4, slide: 0.5, crouch: 0.75, adsKeep: 0.25 },
    bloom: { perShot: 0.5, max: 1, recover: 2.4 },
    recoil: { pattern: [[4.4, -0.4]], jitter: 0.4, ads: 0.8, rise: 45, delay: 0.09, recover: 6.5, reset: 0.3 },
    interval: 0.34,
    auto: false,
    adsTime: 0.18,
    adsZoom: 0.8,
    adsMove: 0.8,
    move: 1,
    sprintOut: 0.13,
    noise: 75,
    magSize: 6,
    // Three full loads with the one in the gun.
    reserveMax: 36,
    reserveStart: 12,
    reload: 'mag',
    force: 3.4,
    knockdown: 0.15,
    shake: 0.42,
    tracers: { every: 1, perShot: 1 },
    sounds: {
      fire: 'revolver_fire',
      cues: { Reload: [{ t: 0.1, sound: 'revolver_open' }, { t: 0.9167, sound: 'revolver_load' }, { t: 1.25, sound: 'revolver_close' }] },
    },
  },
  shotgun: {
    name: 'SHOTGUN',
    damage: 17,
    zone: { head: 1.5, body: 1, leg: LEG },
    pellets: 8,
    falloff: { near: 10, far: 40, min: 0.25 },
    range: 80,
    spread: { hip: 5.5, ads: 3.6, move: 0.5, air: 0.8, slide: 0.3, crouch: 0.9, adsKeep: 0.3 },
    bloom: { perShot: 0, max: 0, recover: 1 },
    recoil: { pattern: [[8.5, -0.6]], jitter: 0.8, ads: 0.8, rise: 38, delay: 0.12, recover: 5, reset: 0.3 },
    interval: 0.85,
    auto: false,
    adsTime: 0.24,
    adsZoom: 0.84,
    adsMove: 0.72,
    move: 0.95,
    sprintOut: 0.18,
    noise: 100,
    magSize: 6,
    reserveMax: 48,
    reserveStart: 24,
    reload: 'shells',
    force: 3,
    knockdown: 0.9,
    shake: 0.8,
    tracers: { every: 1, perShot: 99 },
    sounds: { fire: 'shotgun_fire', cues: { Pump: [{ t: 0.06, sound: 'shotgun_pump' }], ReloadInsert: [{ t: 0.2292, sound: 'shell_insert' }] } },
  },
  smg: {
    name: 'SMG',
    damage: 12,
    zone: { head: 2, body: 1, leg: LEG },
    pellets: 1,
    falloff: { near: 20, far: 60, min: 0.45 },
    range: 110,
    spread: { hip: 1.7, ads: 0.4, move: 1.1, air: 1.6, slide: 0.4, crouch: 0.75, adsKeep: 0.2 },
    bloom: { perShot: 0.16, max: 1.8, recover: 5 },
    recoil: {
      // Climbs, pulls right, sweeps left, then corrects to the right. About 30 degrees up over a magazine.
      pattern: [
        [1.2, 0.06], [1.42, -0.06], [1.5, -0.06],
        [1.5, -0.3], [1.42, -0.35], [1.35, -0.35], [1.27, -0.33], [1.2, -0.28], [1.13, -0.22], [1.05, -0.13],
        [0.98, 0.13], [0.98, 0.28], [0.9, 0.38], [0.9, 0.4], [0.9, 0.4], [0.9, 0.4], [0.9, 0.38], [0.87, 0.33],
        [0.87, 0.28], [0.87, 0.2], [0.84, 0.1],
        [0.83, -0.13], [0.83, -0.25], [0.83, -0.3], [0.83, -0.3], [0.83, -0.3], [0.83, -0.25], [0.83, -0.22], [0.83, -0.18], [0.83, -0.13],
      ],
      jitter: 0.12, ads: 0.9, rise: 60, delay: 0.11, recover: 7, reset: 0.18,
    },
    interval: 0.075,
    auto: true,
    adsTime: 0.2,
    adsZoom: 0.82,
    adsMove: 0.82,
    move: 1,
    sprintOut: 0.15,
    noise: 60,
    magSize: 30,
    reserveMax: 180,
    reserveStart: 120,
    reload: 'mag',
    force: 1.2,
    knockdown: 0,
    shake: 0.18,
    tracers: { every: 1, perShot: 1 },
    sounds: {
      fire: 'smg_fire',
      cues: { Reload: [{ t: 0.24, sound: 'smg_mag_out' }, { t: 0.86, sound: 'smg_mag_in' }, { t: 1.235, sound: 'smg_bolt' }] },
    },
  },
  rifle: {
    name: 'MARKSMAN RIFLE',
    // To the body one shot for a Possessed or a Gangster, two for a Sprinter or an Electrician, three for a Scavenger or a
    // Bruiser. One to the head for anybody.
    damage: 95,
    zone: { head: 2.8, body: 1, leg: LEG },
    pellets: 1,
    falloff: { near: 70, far: 160, min: 0.8 },
    range: 220,
    // Hopeless from the hip, exact when aimed. Walking while aimed costs a little, jumping a lot.
    spread: { hip: 3.4, ads: 0.02, move: 1.4, air: 3, slide: 1, crouch: 0.75, adsKeep: 0.3 },
    bloom: { perShot: 0, max: 0, recover: 1 },
    recoil: { pattern: [[6.4, -0.5]], jitter: 0.5, ads: 0.75, rise: 42, delay: 0.12, recover: 5.5, reset: 0.3 },
    interval: 1.2,
    auto: false,
    adsTime: 0.3,
    adsZoom: 0.66,
    adsMove: 0.62,
    move: 0.94,
    sprintOut: 0.22,
    noise: 110,
    magSize: 5,
    reserveMax: 40,
    reserveStart: 20,
    reload: 'clip',
    force: 6,
    knockdown: 0.45,
    shake: 0.65,
    tracers: { every: 1, perShot: 1 },
    sounds: {
      fire: 'rifle_fire',
      cues: {
        Pump: [{ t: 0.08, sound: 'rifle_open' }, { t: 0.36, sound: 'rifle_close' }],
        Reload: [
          { t: 0.23, sound: 'rifle_open' }, { t: 1.05, sound: 'rifle_clip' }, { t: 1.15, sound: 'rifle_press' }, { t: 1.59, sound: 'rifle_close' },
        ],
        ReloadStart: [{ t: 0.21, sound: 'rifle_open' }],
        ReloadInsert: [{ t: 0.26, sound: 'rifle_round' }],
        ReloadEnd: [{ t: 0.17, sound: 'rifle_close' }],
        Inspect: [{ t: 0.54, sound: 'rifle_open' }, { t: 1.04, sound: 'rifle_close' }],
      },
    },
  },
};

/** What can be in the player's hands on screen: a weapon, or the plate that goes into the vest. */
export type ModelId = WeaponId | 'plate';

/** Every weapon there is. */
export const WEAPON_IDS: readonly WeaponId[] = ['machete', 'revolver', 'shotgun', 'smg', 'rifle'];

/** Handling shared by all weapons. */
export const HANDLING = {
  /** Seconds a click waits for the gun to be ready. */
  fireBuffer: 0.12,
  /**
   * Seconds sprint stays refused after the last shot, so the gun stays up between shots while sprint is latched, and when
   * the player pressed sprint after that shot.
   */
  sprintBlock: 0.36,
  sprintAsked: 0.06,
  /** Seconds of sprinting until the gun is fully lowered. */
  sprintIn: 0.2,
  /** Seconds from interrupting a shell reload to the shot. */
  shellCancel: 0.1,
  /** Metres at which a bullet hitting a wall is heard. */
  impactNoise: 11,
  /** Hits this close behind the first one still count as simultaneous, so a head wins over the shoulder in front of it. */
  headGrace: 0.05,
  /**
   * What the player shoots at is a picture some frames old. Seconds back in time at which moving bodies are tried, in this
   * order, and metres by which a bullet may pass a body and still hit once none of them was hit exactly.
   */
  rewind: [0, 0.02, 0.04] as readonly number[],
  graze: 0.035,
  /** Speed in m/s at which the movement spread is full. */
  moveSpreadSpeed: 8.6,
  /** Tracers shorter than this many metres aren't drawn. */
  tracerMin: 1.5,
  /** Seconds after which a dry trigger clicks again while held. */
  dryRepeat: 0.3,
};

/** Machete attacks. Times are seconds of the Swing clip, whose windup_s and contact_s are in CLIPS. */
export const MACHETE = {
  /** Metres from the eye to the target's skin. */
  reach: 2.1,
  /** Full sweep in degrees. */
  arc: 100,
  /** Full sweep of a charged chop. */
  chopArc: 50,
  /** The blade covers this much below and above the aim line, metres. */
  below: 0.55,
  above: 0.25,
  /** A queued swing cuts in at this point of the running one, and starts this far into its own clip. */
  chainAt: 0.42,
  chainStart: 0.04,
  /** Seconds after a swing during which the next one continues the combo. */
  comboWindow: 0.4,
  /** The last hit of the combo is a stronger one. */
  finisher: { force: 1.5, knockdown: 0.25 },
  /** Seconds of holding for a full charge, and the damage it adds. Holding starts to count after the windup. */
  chargeTime: 1,
  chargeDamage: 34,
  /** Walk speed multiplier at full charge. */
  chargeMove: 0.6,
  /** Share of the stamina, which is the tac sprint's charge, that a swing takes, and a fully charged chop. In between by charge. */
  stamina: { swing: 0.4, chop: 0.6 },
  /**
   * Speed of a swing, of charging and of a kick, by the stamina left when it starts: the first row whose `below` is above it counts,
   * and full speed applies over them all. Stamina doesn't refill until the swing is over.
   */
  tired: [{ below: 0.2, pace: 0.45 }, { below: 0.4, pace: 0.7 }] as readonly { below: number; pace: number }[],
  /** Damage added and least knockdown chance in midair, and least chance while sprinting. */
  airDamage: 8,
  airKnockdown: 0.95,
  sprintKnockdown: 0.75,
  /** Freeze on contact in seconds: normal, and for a finisher, charged hit or kill. */
  hitstop: 0.04,
  hitstopHeavy: 0.07,
  /** Metres at which a hit is heard. */
  hitNoise: 8,
  /** Right mouse: melee hits from this many degrees in front keep only this share of their damage and shove. */
  guard: { arc: 140, damage: 0.2, push: 0.4, shake: 0.2 },
};

export const KICK = {
  /** Share of the stamina it takes, like a machete swing. Short of it, kicks slow down by `MACHETE.tired` too. */
  stamina: 0.4,
  damage: 20,
  /** Damage and push while sprinting or airborne. */
  runDamage: 35,
  force: 12,
  runForce: 16,
  knockdown: 1,
  /** Metres from the eye to the target's skin, and degrees either side. */
  reach: 2.1,
  arc: 40,
  /**
   * Seconds from the key to the hit, until the gun is back up and can fire, and until the next kick. The leg's clip lands
   * at `contact` and is over well before `gunDown`. Kicking stops a reload.
   */
  contact: 0.18,
  gunDown: 0.72,
  cooldown: 0.75,
  /** Height of the boot above the feet, metres. */
  height: 0.9,
  hitstop: 0.05,
  shake: 0.25,
  noise: 8,
};

/** What the sim and the viewmodel need to know about a clip. All in seconds. */
export interface ClipDef {
  seconds: number;
  loop?: boolean;
  /** Ammo seats here. */
  insert_s?: number;
  /** The empty shell leaves the gun. */
  eject_s?: number;
  /** The blade is raised, then lands. */
  windup_s?: number;
  contact_s?: number;
}

/** Copied from the metadata in the GLBs. A test compares them. */
export const CLIPS: Record<WeaponId, Record<string, ClipDef>> = {
  machete: {
    Idle: { seconds: 4, loop: true },
    Swing: { seconds: 0.65, windup_s: 0.15, contact_s: 0.24 },
    Charge: { seconds: 1 },
    ChargeHold: { seconds: 0.5, loop: true },
    Guard: { seconds: 4, loop: true },
    GuardHit: { seconds: 0.3 },
    SwitchIn: { seconds: 0.25 },
    SwitchOut: { seconds: 0.2 },
  },
  revolver: {
    Idle: { seconds: 4, loop: true },
    Fire: { seconds: 0.3333 },
    Reload: { seconds: 1.5, insert_s: 0.9167 },
    Inspect: { seconds: 2.3 },
    SwitchIn: { seconds: 0.25 },
    SwitchOut: { seconds: 0.2 },
  },
  shotgun: {
    Idle: { seconds: 4, loop: true },
    Fire: { seconds: 0.2833 },
    Pump: { seconds: 0.5667, eject_s: 0.17 },
    ReloadStart: { seconds: 0.2833 },
    ReloadInsert: { seconds: 0.4167, loop: true, insert_s: 0.2292 },
    ReloadEnd: { seconds: 0.3 },
    Inspect: { seconds: 2.5 },
    SwitchIn: { seconds: 0.3 },
    SwitchOut: { seconds: 0.2 },
  },
  smg: {
    Idle: { seconds: 4, loop: true },
    Fire: { seconds: 0.6, loop: true },
    FireEnd: { seconds: 0.25 },
    Reload: { seconds: 1.5, insert_s: 0.86 },
    Inspect: { seconds: 2.5 },
    SwitchIn: { seconds: 0.25 },
    SwitchOut: { seconds: 0.2 },
  },
  // Pump is the bolt. Reload is the stripper clip, and starts with the bolt closed on a spent case.
  rifle: {
    Idle: { seconds: 4, loop: true },
    Fire: { seconds: 0.3 },
    Pump: { seconds: 0.9, eject_s: 0.255 },
    Reload: { seconds: 2.4, eject_s: 0.4, insert_s: 1.36 },
    ReloadStart: { seconds: 0.5667 },
    ReloadInsert: { seconds: 0.5, loop: true, insert_s: 0.3 },
    ReloadEnd: { seconds: 0.6 },
    Inspect: { seconds: 3 },
    SwitchIn: { seconds: 0.35 },
    SwitchOut: { seconds: 0.2 },
  },
};

/** Clips with an aimed twin of the same length. The viewmodel blends the two by the aim amount. */
export const AIMED_CLIPS: Record<string, string> = { Idle: 'Ads', Fire: 'AdsFire', Pump: 'AdsPump', FireEnd: 'AdsFireEnd' };

/** A pose offset: metres right, up, back, then degrees of pitch (muzzle up), yaw (muzzle left), roll (top leans left). */
export type Pose = readonly [number, number, number, number, number, number];

/** Procedural viewmodel motion, on top of the clips. All of it fades out with aim. */
export const VIEW = {
  /** The gun turns about this point, metres from the eye (right, up, back): roughly the grip. */
  pivot: [0.13, -0.16, -0.38] as const,
  poses: {
    sprint: { machete: [-0.01, -0.03, 0.02, -14, 10, 8], revolver: [-0.02, -0.05, 0.03, -16, 24, 10], shotgun: [-0.02, -0.04, 0.03, -12, 34, 10], smg: [-0.03, -0.04, 0.03, -14, 30, 10], rifle: [-0.02, -0.04, 0.03, -12, 34, 10] } as Record<WeaponId, Pose>,
    tac: { machete: [0.02, 0.02, 0.02, 22, 6, -6], revolver: [0.01, -0.01, 0.05, 42, 6, -8], shotgun: [0.01, -0.03, 0.06, 38, 10, -10], smg: [0.01, -0.03, 0.05, 40, 6, -8], rifle: [0.01, -0.03, 0.06, 38, 10, -10] } as Record<WeaponId, Pose>,
    slide: [-0.03, 0.005, 0.01, 2, 3, 16] as Pose,
    mantle: [0.02, -0.34, 0.06, -34, 12, 10] as Pose,
    crouch: [-0.008, 0.006, 0.012, 0, 1, 2.5] as Pose,
    air: [0, -0.012, 0.004, 2.5, 0, -1] as Pose,
  },
  /** Where the weapon goes during a kick, and the seconds it takes down and back up. The way up ends at KICK.gunDown. */
  kickLower: { gun: [0.05, -0.3, 0.05, -32, 8, -10] as Pose, blade: [0.05, -0.5, 0.05, -20, 0, -10] as Pose, down: 0.135, up: 0.255 },
  /** Spring stiffness (per second) and damping (1 is critical) of the pose layers. */
  poseSpring: { rate: 15, damping: 0.85 },
  /** Look sway: metres and degrees per rad/s of turning, and their limits. */
  sway: { shift: 0.005, turn: 1.5, roll: 1.2, max: 5, rate: 14, damping: 0.65 },
  /** Bob at full strength: metres sideways and up, degrees of roll and yaw. The run values take over while sprinting. */
  bob: { walk: { x: 0.0075, y: 0.006, roll: 1.1, yaw: 0.7 }, run: { x: 0.02, y: 0.014, roll: 3.2, yaw: 2.6 } },
  /** Vertical speed to lift: metres per m/s, limit, and the knock per m/s of landing speed. */
  fall: { lift: 0.0035, max: 0.03, land: 0.05, rate: 13, damping: 0.55 },
  /** Extra push on the recoil spring per shot, on top of the clip: metres/s back, degrees/s up, degrees/s roll. */
  kick: { revolver: [1.5, 330, 70], shotgun: [2.6, 420, 110], smg: [0.65, 65, 60], rifle: [2.3, 380, 90], machete: [0, 0, 0] } as Record<WeaponId, readonly [number, number, number]>,
  /** Share of the upward kick and roll left when fully aimed. The sights jump, then settle before the next shot. */
  kickAimed: 0.3,
  kickSpring: { rate: 26, damping: 0.6 },
  /** Camera punch per shot, which never moves the aim: degrees of roll, metres back, and FOV widening as a fraction. */
  punch: { revolver: [0.9, 0.025, 0.02], shotgun: [2, 0.07, 0.05], smg: [0.45, 0.01, 0.009], rifle: [1.6, 0.055, 0.04], machete: [0, 0, 0] } as Record<WeaponId, readonly [number, number, number]>,
  punchSpring: { rate: 20, damping: 0.6 },
  /** Muzzle light on the gun and hands: seconds and intensity. */
  flash: { time: 0.06, power: 2.2 },
};
