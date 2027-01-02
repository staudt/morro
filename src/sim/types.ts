import type { Vector3 } from 'three';
import type { DamageSource, GameEvent, HitZone, WeaponId } from '../core/events';
import type { InputFrame } from '../core/input';
import type { Vec3 } from '../core/math';
import type { Rng } from '../core/rng';
import type { EnemyKind, Faction } from '../data/enemies';
import type { HumanGun } from '../data/humans';
import type { PickupKind } from '../data/pickups';
import type { SeaDef } from '../world/mapFormat';
import type { NavGrid } from '../world/nav';
import type { CollisionWorld } from '../world/trace';
import type { Undergrowth } from '../world/undergrowth';
import type { Item } from './inventory';
import type { Player } from './player';
import type { Way } from './dock';
import type { Container } from './raid';

/** What an actor's body is playing. The renderer follows `seq` to know when to restart a clip. */
export interface ActorAnim {
  /** Clip name without the model's prefix, such as 'Run'. */
  clip: string;
  loop: boolean;
  /** Grows with every (re)start. */
  seq: number;
  /** Playback rate. May change while the clip runs, so feet keep up with the ground. */
  speed: number;
  /** Seconds into the clip, growing on in loops. The renderer shows exactly this moment, so hits land where the body is drawn. */
  time: number;
}

/** A sound enemies can hear, radius in metres. */
export interface Noise {
  /** Extraction lures are investigated only by possessed. */
  lure?: boolean;
  pos: Vec3;
  radius: number;
  fromPlayer: boolean;
  /** Where the player was last seen, carried by an enemy's shout. */
  known?: Vec3;
  /** Whose it is, when an enemy made it. */
  by?: Faction;
}

/** Which of the parts in a human's model are shown. */
export interface Dress {
  gun: HumanGun;
  /** Which of the model's paint jobs, from 0. */
  look: number;
}

/** An enemy's attack on the player. */
export interface PlayerHit {
  amount: number;
  /** Where it came from: the attacker's chest or muzzle. */
  from: Vec3;
  /** Only melee can be guarded with the machete. */
  kind: 'melee' | 'bullet' | 'shock';
  /** Shove away from `from`, m/s. */
  push: number;
}

/** World-space capsule used for shots and melee. */
export interface Hitbox {
  zone: HitZone;
  a: Vec3;
  b: Vec3;
  r: number;
}

export interface Damage {
  /** Final damage, after falloff and zone multiplier. */
  amount: number;
  zone: HitZone;
  source: DamageSource;
  /** Where it landed and which way it was travelling (unit). */
  pos: Vec3;
  dir: Vec3;
  /** Push in m/s for a light body. */
  force: number;
  /** Chance or certainty (>= 1) of knocking a light enemy down. */
  knockdown?: number;
  /** All pellets of one shell and all targets of one swing share an id. */
  attackId: number;
  /** The enemy that did it. Absent when it was the player. */
  attacker?: Actor;
}

/** Anything that can be shot: targets, dummies, enemies. */
export interface Actor {
  readonly id: number;
  readonly kind: string;
  /** Feet. */
  readonly pos: Vector3;
  /** Where it was a step ago, for drawing it smoothly and for judging shots at moving targets. */
  readonly prevPos: Vector3;
  yaw: number;
  readonly radius: number;
  readonly height: number;
  alive: boolean;
  hp: number;
  /** Absent for things without a rigged body. */
  readonly anim?: ActorAnim;
  /** Only humans have one. */
  readonly dress?: Dress;
  /** In the player's way, and shouldered aside at this many m/s. Absent or undefined: can be walked through. */
  readonly yields?: number;
  /** Bleeds, or rings like steel. */
  readonly material: 'flesh' | 'metal';
  hitboxes(): readonly Hitbox[];
  /** Returns whether this hit killed it. */
  hurt(d: Damage): boolean;
}

/** Shared services every sim system gets. Implemented by Sim in sim.ts. */
export interface SimContext {
  readonly raid?: {
    readonly time: number;
    /** How somebody at `from` gets to a player on a waiting ride, and where to go next. Null when there is nothing special about it. */
    way(from: Vec3, out: Vec3): Way | null;
  };
  readonly world: CollisionWorld;
  readonly nav: NavGrid;
  /** Leaves that hide and rustle, on maps with a forest. */
  readonly wild?: Undergrowth;
  /** Open water to wade into, on maps with a shore. */
  readonly sea?: SeaDef;
  readonly rng: Rng;
  readonly player: Player;
  readonly actors: Actor[];
  /** Seconds of simulated time. */
  readonly time: number;
  readonly input: InputFrame;
  /** Went down this step. */
  pressed(b: keyof InputFrame): boolean;
  released(b: keyof InputFrame): boolean;
  emit(e: GameEvent): void;
  /** Can eyes at `from` make out something at `to`? Unlike `world.clear` this knows about leaves and mist. */
  sees(from: Vec3, to: Vec3): boolean;
  /** Something enemies can hear, radius in metres. */
  noise(pos: Vec3, radius: number, fromPlayer: boolean, known?: Vec3, by?: Faction): void;
  /** Everything made during the previous step. */
  readonly noises: readonly Noise[];
  readonly playerAlive: boolean;
  /** 'guarded': the machete caught it, so the attacker should reel. 'none': the player is dead. */
  hurtPlayer(hit: PlayerHit): 'hit' | 'guarded' | 'none';
  /** Everything that can be searched on this map. */
  readonly containers?: readonly Container[];
  /** An enemy just died: the owner decides what it drops. The rest is what it had on it. */
  enemyDied(kind: EnemyKind, pos: Vec3, ammo?: PickupKind, carried?: readonly Item[], gun?: WeaponId): void;
  nextAttackId(): number;
}
