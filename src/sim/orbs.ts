import { copy3, v3, type Vec3 } from '../core/math';
import { VOLT } from '../data/enemies';
import { newHit } from '../world/trace';
import type { Enemy } from './enemy';
import { firstBody, type Struck } from './enemyShot';
import { wound } from './enemyStrike';
import type { SimContext } from './types';

export interface Orb {
  readonly id: number;
  readonly pos: Vec3;
  /** A step ago, for drawing it smoothly. */
  readonly prevPos: Vec3;
  readonly dir: Vec3;
  readonly shooter: Enemy;
  /** Metres left to fly. */
  left: number;
}

/** The Electricians' lightning balls. They fly on when their thrower dies. */
export class Orbs {
  readonly list: Orb[] = [];
  private nextId = 1;
  private readonly half = v3(VOLT.radius, VOLT.radius, VOLT.radius);
  private readonly to = v3();
  private readonly hit = newHit();
  private readonly struck: Struck = { dist: 0, player: false, enemy: null };

  constructor(private readonly ctx: SimContext, private readonly enemies: readonly Enemy[]) {}

  launch(shooter: Enemy, from: Vec3, dir: Vec3) {
    this.list.push({ id: this.nextId++, pos: copy3(from), prevPos: copy3(from), dir: copy3(dir), shooter, left: VOLT.range });
    this.ctx.emit({ type: 'sound', name: 'electric_release', pos: copy3(from), cue: VOLT.cue });
  }

  update(dt: number) {
    const { list, ctx, to, hit, struck } = this;
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i];
      Object.assign(o.prevPos, o.pos);
      const step = Math.min(o.left, VOLT.speed * dt);
      to.x = o.pos.x + o.dir.x * step;
      to.y = o.pos.y + o.dir.y * step;
      to.z = o.pos.z + o.dir.z * step;
      ctx.world.sweep(o.pos, to, this.half, hit);
      const free = step * hit.fraction;
      const body = firstBody(ctx, this.enemies, o.shooter, o.pos, o.dir, free, VOLT.radius, struck);
      const far = body ? struck.dist : free;
      o.pos.x += o.dir.x * far;
      o.pos.y += o.dir.y * far;
      o.pos.z += o.dir.z * far;
      o.left -= far;
      if (!body && !hit.hit && o.left > 0) continue;
      list.splice(i, 1);
      this.burst(o.pos, 1);
      const { damage, push } = o.shooter.def;
      if (struck.enemy) wound(o.shooter, struck.enemy, damage, copy3(o.pos), copy3(o.dir), push);
      else if (struck.player) {
        // From where it came, so the damage marker points at the thrower and not at the ball.
        ctx.hurtPlayer({ amount: damage, from: copy3(o.shooter.pos), kind: 'shock', push });
      }
    }
  }

  /** The bang alone. */
  burst(at: Vec3, power: number) {
    this.ctx.emit({ type: 'spark', pos: copy3(at), power });
    this.ctx.emit({ type: 'sound', name: 'electric_impact', pos: copy3(at), pitch: 1 / Math.sqrt(power) });
    this.ctx.noise(at, VOLT.noise * power, false, undefined, 'possessed');
  }

  clear() { this.list.length = 0; }
}
