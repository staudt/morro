import { v3, type Vec3 } from '../core/math';
import { ANIM_FADE, ENEMIES, type EnemyKind } from '../data/enemies';
import { JOINTS, POSES, type PoseTrack } from './enemyPoses';
import type { ActorAnim, Hitbox } from './types';

/** Capsules between joints. Radii in metres, measured on the models with a little to spare. */
const PARTS = [
  { zone: 'head', a: 'head', b: 'head', r: 0.15 },
  { zone: 'body', a: 'chest', b: 'hips', r: 0.21 },
  { zone: 'body', a: 'shoulderL', b: 'shoulderR', r: 0.11 },
  // Arms count as the body: they hang in front of it, and losing damage to one would look like a miss.
  { zone: 'body', a: 'shoulderL', b: 'elbowL', r: 0.085 },
  { zone: 'body', a: 'shoulderR', b: 'elbowR', r: 0.085 },
  { zone: 'body', a: 'elbowL', b: 'handL', r: 0.075 },
  { zone: 'body', a: 'elbowR', b: 'handR', r: 0.075 },
  { zone: 'leg', a: 'hips', b: 'kneeL', r: 0.125 },
  { zone: 'leg', a: 'hips', b: 'kneeR', r: 0.125 },
  { zone: 'leg', a: 'kneeL', b: 'footL', r: 0.1 },
  { zone: 'leg', a: 'kneeR', b: 'footR', r: 0.1 },
  { zone: 'leg', a: 'footL', b: 'toeL', r: 0.075 },
  { zone: 'leg', a: 'footR', b: 'toeR', r: 0.075 },
] as const;

/** A clip the model doesn't have yet borrows the Possessed's: all humanoids share one skeleton. */
const track = (kind: EnemyKind, clip: string): PoseTrack => POSES[kind][clip] ?? POSES.possessed[clip] ?? POSES[kind].Idle;

/** Runs an ActorAnim's clock and lays the hitboxes over the drawn body, blends between clips included. */
export class EnemyHitboxes {
  private seq = -1;
  private readonly now = { clip: 'Idle', loop: true, time: 0, speed: 1 };
  /** The clip being blended away from, and how much of that is left. */
  private readonly was = { clip: 'Idle', loop: true, time: 0, speed: 1 };
  private fade = 0;
  private fadeLeft = 0;
  private readonly pose = new Float32Array(JOINTS.length * 3);
  private readonly old = new Float32Array(JOINTS.length * 3);
  private readonly joints: Record<(typeof JOINTS)[number], Vec3>;
  private readonly boxes: Hitbox[];

  constructor(private readonly kind: EnemyKind) {
    this.joints = Object.fromEntries(JOINTS.map((j) => [j, v3()])) as typeof this.joints;
    // Capsules share the joints' vectors, so placing the joints places them all.
    this.boxes = PARTS.map((p) => ({ zone: p.zone, a: this.joints[p.a], b: this.joints[p.b], r: p.r * (p.zone === 'head' ? 1 : ENEMIES[kind].girth) }));
  }

  advance(dt: number, anim: ActorAnim) {
    if (anim.seq !== this.seq) {
      if (this.seq >= 0 && anim.clip !== this.now.clip) {
        Object.assign(this.was, this.now);
        this.fade = this.fadeLeft = anim.loop ? ANIM_FADE.loop : ANIM_FADE.reaction;
      }
      this.seq = anim.seq;
      anim.time = 0;
    }
    anim.time += dt * anim.speed;
    this.fadeLeft = Math.max(0, this.fadeLeft - dt);
    this.was.time += dt * this.was.speed;
    this.now.clip = anim.clip;
    this.now.loop = anim.loop;
    this.now.time = anim.time;
    this.now.speed = anim.speed;
  }

  private sample(c: { clip: string; loop: boolean; time: number }, out: Float32Array) {
    const { step, keys } = track(this.kind, c.clip);
    const last = keys.length - 1;
    const t = c.loop ? (c.time / step) % last : Math.min(c.time / step, last);
    const i = Math.min(Math.floor(t), last - 1);
    const a = keys[i], b = keys[i + 1], u = t - i;
    for (let k = 0; k < out.length; k++) out[k] = a[k] + (b[k] - a[k]) * u;
  }

  /** Places the capsules for a body standing at `pos`. Only called when somebody aims at it. */
  place(pos: Vec3, yaw: number): readonly Hitbox[] {
    const { pose, old } = this;
    this.sample(this.now, pose);
    if (this.fadeLeft > 0) {
      this.sample(this.was, old);
      const k = this.fadeLeft / this.fade;
      for (let i = 0; i < pose.length; i++) pose[i] += (old[i] - pose[i]) * k;
    }
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (let j = 0; j < JOINTS.length; j++) {
      // Centimetres to the left, up and ahead.
      const left = pose[j * 3] / 100, up = pose[j * 3 + 1] / 100, ahead = pose[j * 3 + 2] / 100;
      const p = this.joints[JOINTS[j]];
      p.x = pos.x - cos * left - sin * ahead;
      p.y = pos.y + up;
      p.z = pos.z + sin * left - cos * ahead;
    }
    return this.boxes;
  }
}
