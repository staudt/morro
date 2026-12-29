import { Vector3 } from 'three';
import { TARGETS } from '../data/targets';
import type { Vec3 } from '../core/math';
import type { TargetKind } from '../world/mapFormat';
import type { Actor, Damage, Hitbox, SimContext } from './types';

/** What an actor's body is playing. The renderer follows `seq` to know when to restart a clip. */
export interface ActorAnim {
  clip: string;
  loop: boolean;
  seq: number;
  speed: number;
}

interface Zone { zone: Hitbox['zone']; y0: number; y1: number; r: number }
const ZONES: Record<TargetKind, Zone[]> = {
  plate: [
    { zone: 'head', y0: 1.55, y1: 1.6, r: 0.13 },
    { zone: 'body', y0: 0.95, y1: 1.2, r: 0.26 },
    { zone: 'leg', y0: 0.2, y1: 0.6, r: 0.14 },
  ],
  dummy: [
    { zone: 'head', y0: 1.55, y1: 1.62, r: 0.15 },
    { zone: 'body', y0: 0.95, y1: 1.3, r: 0.25 },
    { zone: 'leg', y0: 0.12, y1: 0.7, r: 0.2 },
  ],
};

/** A range plate that drops and pops back, or a standing body that reacts, dies and comes back. */
export class Target implements Actor {
  readonly pos = new Vector3();
  readonly radius = 0.3;
  readonly height: number;
  readonly material: 'flesh' | 'metal';
  readonly anim: ActorAnim = { clip: 'Idle', loop: true, seq: 0, speed: 1 };
  alive = true;
  hp: number;
  /** Seconds since it died. */
  downFor = 0;
  /** Direction of the last hit, for the fall. */
  readonly hitDir = new Vector3(0, 0, 1);
  private readonly home = new Vector3();
  private readonly axis = new Vector3();
  private readonly boxes: Hitbox[];
  private animLeft = 0;
  private slide = 0;
  private wasHit = false;
  /** Keeps automatic fire from stacking a cry per bullet. */
  private hurtWait = 0;
  private groan: number;

  constructor(readonly id: number, readonly kind: TargetKind, at: Vec3, public yaw: number, private readonly travel = 0) {
    const def = TARGETS[kind];
    this.hp = def.hp;
    this.height = def.height;
    this.material = kind === 'plate' ? 'metal' : 'flesh';
    this.home.set(at.x, at.y, at.z);
    this.pos.copy(this.home);
    this.axis.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this.boxes = ZONES[kind].map((z) => ({ zone: z.zone, r: z.r, a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 } }));
    this.groan = 3 + (id * 2.7) % 9;
    this.place();
  }

  hitboxes() { return this.boxes; }

  hurt(d: Damage) {
    if (!this.alive) return false;
    this.wasHit = true;
    this.hp -= d.amount;
    this.hitDir.set(d.dir.x, 0, d.dir.z).normalize();
    if (this.hp <= 0) {
      this.alive = false;
      this.downFor = 0;
      // Shot in the back falls forward. Forward is (-sin, -cos).
      const front = this.hitDir.x * Math.sin(this.yaw) + this.hitDir.z * Math.cos(this.yaw) < 0;
      this.play(d.zone === 'head' ? 'DeathHead' : front ? 'DeathFront' : 'DeathBack', false);
      return true;
    }
    if (d.zone === 'leg') this.play('LegHit', false, 0.45);
    else if (d.zone === 'head') this.play('FlinchHead', false, 0.4);
    else if (d.amount >= TARGETS.dummy.flinchDamage) this.play(d.attackId % 2 ? 'FlinchL' : 'FlinchR', false, 0.35);
    return false;
  }

  update(dt: number, ctx: SimContext) {
    if (this.wasHit) {
      this.wasHit = false;
      const name = this.kind === 'plate' ? 'target_hit' : this.alive ? 'enemy_hurt' : 'enemy_death';
      if (this.kind === 'plate' || !this.alive || this.hurtWait <= 0) {
        ctx.emit({ type: 'sound', name, pos: { x: this.pos.x, y: this.pos.y + 1.4, z: this.pos.z } });
        this.hurtWait = 0.4;
      }
    }
    this.hurtWait -= dt;
    if (!this.alive) {
      this.downFor += dt;
      if (this.downFor >= TARGETS[this.kind].downTime) {
        this.alive = true;
        this.hp = TARGETS[this.kind].hp;
        this.play('Idle', true);
      }
    } else if (this.animLeft > 0 && (this.animLeft -= dt) <= 0) this.play('Idle', true);
    if (this.travel && this.alive) {
      this.slide += dt * TARGETS.plate.slideSpeed;
      // Ping-pong along the local X axis.
      const t = this.slide % (2 * this.travel);
      this.pos.copy(this.home).addScaledVector(this.axis, t < this.travel ? t : 2 * this.travel - t);
      this.place();
    }
    // Something to locate by ear until real enemies move in.
    if (this.kind === 'dummy' && this.alive && (this.groan -= dt) <= 0) {
      this.groan = ctx.rng.range(7, 14);
      ctx.emit({ type: 'sound', name: 'enemy_groan', pos: { x: this.pos.x, y: this.pos.y + 1.5, z: this.pos.z }, cue: 25 });
    }
  }

  private play(clip: string, loop: boolean, time = 0) {
    this.anim.clip = clip;
    this.anim.loop = loop;
    this.anim.seq++;
    this.animLeft = time;
  }

  private place() {
    ZONES[this.kind].forEach((z, i) => {
      const b = this.boxes[i];
      b.a.x = b.b.x = this.pos.x;
      b.a.z = b.b.z = this.pos.z;
      b.a.y = this.pos.y + z.y0;
      b.b.y = this.pos.y + z.y1;
    });
  }
}
