import { clamp, copy3, v3, wrapAngle, type Vec3 } from '../core/math';
import { SENSES as S, type EnemyDef } from '../data/enemies';
import { FOES as F } from '../data/humans';
import type { FlowField } from '../world/nav';
import type { Enemy } from './enemy';
import type { Noise, SimContext } from './types';

/** What a placed enemy knows: nothing, a lead to follow, or the player in sight. */
export type Awareness = 'calm' | 'alert' | 'combat';

/** Eyes and ears of one enemy. It only notices things; the enemy decides what to do about them. */
export class EnemySenses {
  awareness: Awareness = 'calm';
  /** Detection meter: alert at 0.5, combat at 1. */
  spot = 0;
  readonly lastSeen = v3();
  lastSeenAt = -Infinity;
  /** Only direct sightings can be relayed. Squad guesses also write to lastSeen. */
  witness?: { at: Vec3; time: number };
  /** The last body it went to look at, so it doesn't keep returning to it. */
  private checked: Enemy | null = null;
  private lookIn: number;
  private readonly eye = v3();
  private readonly at = v3();

  constructor(private readonly ctx: SimContext, private readonly def: EnemyDef) {
    this.lookIn = ctx.rng.range(0, S.every);
  }

  sawPlayer() {
    const { pos } = this.ctx.player;
    this.lastSeen.x = pos.x;
    this.lastSeen.y = pos.y;
    this.lastSeen.z = pos.z;
    this.lastSeenAt = this.ctx.time;
  }

  /** 'player': spotted for certain. A point: something worth a look. */
  look(dt: number, me: Enemy, others: readonly Enemy[]): 'player' | Vec3 | null {
    if ((this.lookIn -= dt) > 0) return null;
    this.lookIn += S.every;
    const { player, playerAlive } = this.ctx;
    if (!playerAlive) return null;
    const { eye, at } = this;
    eye.x = me.pos.x;
    eye.y = me.pos.y + me.height * 0.9;
    eye.z = me.pos.z;
    at.x = player.pos.x;
    at.y = player.pos.y + player.eye;
    at.z = player.pos.z;
    const dx = at.x - eye.x, dz = at.z - eye.z;
    const dist = Math.hypot(dx, at.y - eye.y, dz);
    if (this.awareness === 'combat') {
      if (dist <= S.combatRange && this.ctx.sees(eye, at)) {
        this.sawPlayer();
        this.recordSight();
      }
      return null;
    }
    const calm = this.awareness === 'calm';
    const cone = calm ? S.calmCone : S.alertCone;
    const range = calm ? S.calmRange : S.alertRange;
    const off = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - me.yaw));
    const steep = Math.abs(Math.asin(clamp((at.y - eye.y) / (dist || 1), -1, 1)));
    const apparent = dist <= S.near || !player.crouching ? dist : S.near + (dist - S.near) / S.crouch;
    if (off > cone || steep > S.upDown || apparent > range || !this.ctx.sees(eye, at)) {
      this.spot = Math.max(0, this.spot - S.every * S.forget);
      return calm ? this.findCorpse(me, others) : null;
    }
    const far = clamp((apparent - S.near) / (range - S.near), 0, 1);
    this.spot += S.every / ((S.spotNear + (S.spotFar - S.spotNear) * far) * (1 + off / cone));
    if (this.spot >= 1) {
      this.recordSight();
      return 'player';
    }
    return this.spot >= S.suspicious && calm ? copy3(player.pos) : null;
  }

  private recordSight() {
    const w = this.witness;
    if (!w) return;
    const p = this.ctx.player.pos;
    w.at.x = p.x;
    w.at.y = p.y;
    w.at.z = p.z;
    w.time = this.ctx.time;
  }

  /** A calm enemy that sees a fresh body nearby goes to look at it, once. */
  private findCorpse(me: Enemy, others: readonly Enemy[]): Vec3 | null {
    const { ctx: { time }, eye, at } = this;
    let best: Enemy | null = null;
    let near = S.calmRange;
    for (const o of others) {
      if (o.alive || o === this.checked || me.hostile(o) || time - o.diedAt > S.corpseFresh) continue;
      const dx = o.pos.x - eye.x, dz = o.pos.z - eye.z;
      const d = Math.hypot(dx, dz);
      if (d >= near || Math.abs(wrapAngle(Math.atan2(-dx, -dz) - me.yaw)) > S.calmCone) continue;
      at.x = o.pos.x;
      at.y = o.pos.y + 0.4;
      at.z = o.pos.z;
      if (!this.ctx.sees(eye, at)) continue;
      near = d;
      best = o;
    }
    if (!best) return null;
    this.checked = best;
    return copy3(best.pos);
  }

  /** The nearest member of another faction in sight that `worth` accepts. */
  findFoe(me: Enemy, others: readonly Enemy[], worth: (foe: Enemy, dist: number) => boolean): Enemy | null {
    const { eye, at } = this;
    const calm = this.awareness === 'calm' && !me.hunting && !me.rival;
    eye.x = me.pos.x;
    eye.y = me.pos.y + me.height * 0.9;
    eye.z = me.pos.z;
    let best: Enemy | null = null, near = calm ? F.calmRange : F.alertRange;
    for (const o of others) {
      if (!o.standing || !me.hostile(o)) continue;
      const dx = o.pos.x - eye.x, dz = o.pos.z - eye.z, d = Math.hypot(dx, dz);
      if (d >= near || (o.low && d > near * F.sneaking) || !worth(o, d)) continue;
      // Whoever it is fighting it keeps track of all around.
      if (o !== me.rival && Math.abs(wrapAngle(Math.atan2(-dx, -dz) - me.yaw)) > (calm ? S.calmCone : S.alertCone)) continue;
      at.x = o.pos.x;
      at.y = o.pos.y + (o.low ? 0.8 : o.height * 0.85);
      at.z = o.pos.z;
      if (!this.ctx.sees(eye, at)) continue;
      near = d;
      best = o;
    }
    return best;
  }

  /** Did this sound get through? `field` leads to the player, so it knows how far their sounds have to travel. */
  hears(n: Noise, me: Enemy, field: FlowField): boolean {
    const { eye } = this;
    const dist = Math.hypot(n.pos.x - me.pos.x, n.pos.y - me.pos.y, n.pos.z - me.pos.z);
    const reach = n.radius * this.def.hearing;
    if (dist > reach) return false;
    if (dist <= reach * S.wallMuffle) return true;
    eye.x = me.pos.x;
    eye.y = me.pos.y + me.height * 0.9;
    eye.z = me.pos.z;
    // Steps are reported at the feet, on the ground.
    this.at.x = n.pos.x;
    this.at.y = n.pos.y + 0.5;
    this.at.z = n.pos.z;
    // A sleeping enemy has the same hearing for both sides of a firefight.
    return this.ctx.world.clear(eye, this.at) || (!me.dormant && n.fromPlayer && field.distance(me.pos) <= reach * S.pathMuffle);
  }
}
