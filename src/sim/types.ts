import type { Vector3 } from 'three';
import type { DamageSource, GameEvent, HitZone } from '../core/events';
import type { InputFrame } from '../core/input';
import type { Vec3 } from '../core/math';
import type { Rng } from '../core/rng';
import type { CollisionWorld } from '../world/trace';
import type { Player } from './player';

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
}

/** Anything that can be shot: targets, dummies, enemies. */
export interface Actor {
  readonly id: number;
  readonly kind: string;
  /** Feet. */
  readonly pos: Vector3;
  yaw: number;
  readonly radius: number;
  readonly height: number;
  alive: boolean;
  /** Bleeds, or rings like steel. */
  readonly material: 'flesh' | 'metal';
  hitboxes(): readonly Hitbox[];
  /** Returns whether this hit killed it. */
  hurt(d: Damage): boolean;
}

/** Shared services every sim system gets. Implemented by Sim in sim.ts. */
export interface SimContext {
  readonly world: CollisionWorld;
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
  /** Something enemies can hear, radius in metres. */
  noise(pos: Vec3, radius: number, fromPlayer: boolean): void;
  nextAttackId(): number;
}
