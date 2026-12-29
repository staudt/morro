import { v3, type Vec3 } from '../core/math';
import type { EnemyKind } from '../data/enemies';
import { JOINTS, POSES, type PoseTrack } from './enemyPoses';
import type { ActorAnim, Hitbox } from './types';

/** Capsules between joints. Radii in metres, measured on the models with a little to spare. */
const PARTS = [
  { zone: 'head', a: 'head', b: 'head', r: 0.15 },
  { zone: 'body', a: 'chest', b: 'hips', r: 0.21 },
  { zone: 'leg', a: 'hips', b: 'kneeL', r: 0.11 },
  { zone: 'leg', a: 'hips', b: 'kneeR', r: 0.11 },
  { zone: 'leg', a: 'kneeL', b: 'footL', r: 0.09 },
  { zone: 'leg', a: 'kneeR', b: 'footR', r: 0.09 },
] as const;

/** A clip the model doesn't have yet borrows the Possessed's: all humanoids share one skeleton. */
const track = (kind: EnemyKind, clip: string): PoseTrack => POSES[kind][clip] ?? POSES.possessed[clip] ?? POSES[kind].Idle;

/** Follows an ActorAnim the way the renderer does, and lays the hitboxes over the drawn body. */
export class EnemyHitboxes {
  /** Seconds into the clip. */
  time = 0;
  private seq = -1;
  private readonly joints: Record<(typeof JOINTS)[number], Vec3>;
  private readonly boxes: Hitbox[];

  constructor(private readonly kind: EnemyKind) {
    this.joints = Object.fromEntries(JOINTS.map((j) => [j, v3()])) as typeof this.joints;
    // Capsules share the joints' vectors, so placing the joints places them all.
    this.boxes = PARTS.map((p) => ({ zone: p.zone, a: this.joints[p.a], b: this.joints[p.b], r: p.r }));
  }

  advance(dt: number, anim: ActorAnim) {
    if (anim.seq !== this.seq) {
      this.seq = anim.seq;
      this.time = 0;
    }
    this.time += dt * anim.speed;
  }

  /** Places the capsules for a body standing at `pos`. Only called when somebody aims at it. */
  place(pos: Vec3, yaw: number, anim: ActorAnim): readonly Hitbox[] {
    const { step, keys } = track(this.kind, anim.clip);
    const last = keys.length - 1;
    const at = anim.seq === this.seq ? this.time / step : 0;
    const t = anim.loop ? at % last : Math.min(at, last);
    const i = Math.min(Math.floor(t), last - 1);
    const a = keys[i], b = keys[i + 1], u = t - i;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (let j = 0; j < JOINTS.length; j++) {
      const k = j * 3;
      // Centimetres to the left, up and ahead.
      const left = (a[k] + (b[k] - a[k]) * u) / 100;
      const up = (a[k + 1] + (b[k + 1] - a[k + 1]) * u) / 100;
      const ahead = (a[k + 2] + (b[k + 2] - a[k + 2]) * u) / 100;
      const p = this.joints[JOINTS[j]];
      p.x = pos.x - cos * left - sin * ahead;
      p.y = pos.y + up;
      p.z = pos.z + sin * left - cos * ahead;
    }
    return this.boxes;
  }
}
