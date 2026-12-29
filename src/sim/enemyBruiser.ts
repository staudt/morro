import { clamp, copy3, v3, wrapAngle } from '../core/math';
import { BOOT, CROWD, ENEMY_CLIPS, ROTARY as G } from '../data/enemies';
import { newHit } from '../world/trace';
import { Enemy } from './enemy';
import { firstBody, type Struck } from './enemyShot';
import { wound } from './enemyStrike';

const CLIPS = ENEMY_CLIPS.bruiser;
const KICK = CLIPS.Kick.hit!;
const SPIN_UP = CLIPS.SpinUp.seconds;

/** Slow and hard to stop. Holds a line of fire with his minigun, which running outpaces, and kicks whoever gets close. */
export class Bruiser extends Enemy {
  private move: 'kick' | 'spin' | 'fire' | 'lower' = 'spin';
  private struck = false;
  private shots = 0;
  /** Seconds without a line of sight during a burst. */
  private blind = 0;
  /** Rise of his aim per metre ahead. */
  private slope = 0;
  /** Distance his aim is set for. */
  private depth = 10;
  private gunAt = 0;
  private kickAt = 0;
  private readonly muzzle = v3();
  private readonly dir = v3();
  private readonly end = v3();
  private readonly hit = newHit();
  private readonly struckBody: Struck = { dist: 0, player: false, enemy: null };

  private get canKick() {
    return this.ctx.time >= this.kickAt && this.gap < BOOT.range && this.level && this.guide.sees;
  }

  private get gap() {
    const p = this.targetPos;
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
  }

  protected plan(): number {
    this.aims = !this.canKick;
    if (!this.aims) return KICK;
    if (!this.guide.sees || this.ctx.time < this.gunAt) return 0;
    return this.dist < G.near || (this.dist < G.far && this.seen > G.patience) ? SPIN_UP : 0;
  }

  beginAttack() {
    this.enter('attack');
    this.drive(0, 0);
    if (!this.aims) return this.kick();
    this.move = 'spin';
    this.shots = this.blind = 0;
    // Whatever interrupts the burst, he can start another one soon.
    this.gunAt = this.ctx.time + G.interrupted;
    this.depth = Math.max(1, this.gap);
    this.slope = this.wantedSlope();
    this.play('SpinUp');
    this.say('minigun_spin', G.cue, 1 / SPIN_UP, 1, G.up);
  }

  private kick() {
    this.move = 'kick';
    this.struck = false;
    this.stateTime = 0;
    this.kickAt = this.ctx.time + BOOT.cooldown;
    this.play('Kick');
    this.say('kick_swing', CROWD.bladeCue, 0.7);
  }

  protected attack(dt: number) {
    this.drive(0, 0);
    this.watch(dt);
    if (this.move === 'kick') return this.updateKick(dt);
    if (this.move === 'lower') {
      if (this.stateTime >= CLIPS.Lower.seconds) this.enter('chase');
      return;
    }
    if (this.canKick && (this.rival || this.horde.slots.clearAt(this.ctx.time + KICK, this))) return this.kick();
    this.follow(dt);
    if (this.move === 'spin') {
      if (this.stateTime < SPIN_UP) return;
      this.move = 'fire';
      this.stateTime = 0;
      this.play('Fire');
    }
    this.blind = this.guide.sees ? 0 : this.blind + dt;
    const able = this.rival ? this.rival.alive : this.ctx.playerAlive;
    if (this.shots >= G.shots || this.blind > G.suppress || !able) return this.lower();
    if (this.stateTime >= this.shots * G.every) this.shoot();
  }

  private lower() {
    this.move = 'lower';
    this.stateTime = 0;
    this.gunAt = this.ctx.time + this.ctx.rng.range(...G.rest);
    this.play('Lower');
  }

  private updateKick(dt: number) {
    const t = this.stateTime;
    if (t < BOOT.commit) this.faceTarget(dt, 2);
    if (!this.struck && t >= KICK) {
      this.struck = true;
      if (this.strike(BOOT.reach, BOOT.width)) this.say('kick_hit', CROWD.bladeCue, 0.7, 1, 1);
    }
    // Being guarded ends the attack early.
    if (this.state === 'attack' && t >= CLIPS.Kick.seconds) this.enter('chase');
  }

  private wantedSlope() {
    const height = this.rival ? this.rival.height * 0.6 : this.ctx.player.eye * 0.75;
    return (this.targetPos.y + height - this.pos.y - G.up) / this.depth;
  }

  /** His aim trails the target at a limited speed, and stays where it was while he can't see them. */
  private follow(dt: number) {
    if (!this.guide.sees) return;
    const p = this.targetPos;
    this.depth = Math.max(1, this.gap);
    const step = (G.track * dt) / this.depth, up = (G.trackUp * dt) / this.depth;
    const off = wrapAngle(Math.atan2(this.pos.x - p.x, this.pos.z - p.z) - this.yaw);
    // While the barrels spin up he may still turn round quickly.
    const turn = this.move === 'spin' ? Math.max(step, this.def.turn * dt) : step;
    this.yaw = wrapAngle(this.yaw + clamp(off, -turn, turn));
    this.slope += clamp(this.wantedSlope() - this.slope, -up, up);
  }

  private shoot() {
    const { ctx, muzzle, dir, end, hit, yaw, pos, struckBody: body } = this;
    const { rng } = ctx;
    const wide = this.shots++ % 3 === 2 ? G.wide : G.core;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    muzzle.x = pos.x + fx * G.ahead - fz * G.right;
    muzzle.y = pos.y + G.up + this.slope * G.ahead;
    muzzle.z = pos.z + fz * G.ahead + fx * G.right;
    // The gun hangs at his hip, so it points a little inwards to meet his aim at the target's distance.
    dir.x = pos.x + fx * this.depth - muzzle.x;
    dir.y = pos.y + G.up + this.slope * this.depth - muzzle.y;
    dir.z = pos.z + fz * this.depth - muzzle.z;
    if (this.depth < G.ahead * 2) {
      dir.x = fx;
      dir.y = this.slope;
      dir.z = fz;
    }
    let l = Math.hypot(dir.x, dir.y, dir.z);
    // Round spread: sideways and up.
    const a = rng.range(0, Math.PI * 2), r = wide * Math.sqrt(rng.next());
    const side = Math.cos(a) * r, up = Math.sin(a) * r;
    dir.x = dir.x / l - fz * side;
    dir.y = dir.y / l + up;
    dir.z = dir.z / l + fx * side;
    l = Math.hypot(dir.x, dir.y, dir.z);
    dir.x /= l;
    dir.y /= l;
    dir.z /= l;
    this.say('minigun_fire', G.cue, 1, 1, G.up);
    if (this.shots % 7 === 1) this.noise(G.noise);
    end.x = pos.x;
    end.y = muzzle.y;
    end.z = pos.z;
    // Pressed against a wall the muzzle is behind it.
    const from = ctx.world.clear(end, muzzle) ? muzzle : end;
    const to = { x: from.x + dir.x * G.range, y: from.y + dir.y * G.range, z: from.z + dir.z * G.range };
    ctx.world.ray(from, to, hit);
    const free = hit.fraction * G.range;
    const struck = firstBody(ctx, this.horde.list, this, from, dir, free, 0, body);
    const far = struck ? body.dist : free;
    to.x = from.x + dir.x * far;
    to.y = from.y + dir.y * far;
    to.z = from.z + dir.z * far;
    ctx.emit({ type: 'tracer', from: copy3(from), to, owner: 'enemy' });
    if (body.enemy) wound(this, body.enemy, G.damage, to, copy3(dir), 0.4);
    else if (body.player) ctx.hurtPlayer({ amount: G.damage, from: copy3(from), kind: 'bullet', push: 0 });
    else if (hit.hit) ctx.emit({ type: 'impact', pos: copy3(to), normal: copy3(hit.normal), surface: hit.surface, kind: 'bullet' });
  }
}
