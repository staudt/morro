// CONTRACT STUB. Owned by the movement agent, which replaces the bodies and keeps the public fields.
import { Vector3 } from 'three';
import type { SimContext } from './types';

export type MoveState = 'ground' | 'air' | 'slide' | 'mantle';

export class Player {
  /** Feet. prevPos is the previous step's, for render interpolation. */
  readonly pos = new Vector3();
  readonly prevPos = new Vector3();
  readonly vel = new Vector3();
  /** Final aim including recoil. Recoil offsets are written by the weapons (recoilYaw/recoilPitch). */
  yaw = 0;
  pitch = 0;
  recoilYaw = 0;
  recoilPitch = 0;
  /** Eye height above pos.y, eased through crouch, slide, steps and landings. Same with prev. */
  eye = 1.62;
  prevEye = 1.62;
  state: MoveState = 'ground';
  grounded = true;
  crouching = false;
  sprinting = false;
  tacSprint = false;
  /** Tac sprint charge 0..1. */
  tacCharge = 1;
  /** Seconds in the current state. */
  stateTime = 0;
  /** Horizontal speed, m/s. */
  speed = 0;
  /** 0..1 step cycle phase and strength, for camera and viewmodel bob. */
  bobPhase = 0;
  bobAmount = 0;
  /** Camera roll in radians from strafing and sliding. */
  roll = 0;

  // Written by the weapons each step, read by movement.
  /** Walk speed multiplier (ADS, heavy guns, melee). */
  speedMul = 1;
  /** True while firing, aiming, reloading or swinging: sprint is refused or cancelled. */
  blockSprint = false;

  spawn(_at: { x: number; y: number; z: number }, _yaw: number): void {}
  update(_dt: number, _ctx: SimContext): void {}
  /** External shove in m/s: kicks, explosions, enemy hits. */
  push(_x: number, _y: number, _z: number): void {}
}
