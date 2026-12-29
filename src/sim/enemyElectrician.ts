import { copy3, v3 } from '../core/math';
import { CROWD, ENEMY_CLIPS, SHOCK as S, VOLT as V } from '../data/enemies';
import { Enemy } from './enemy';
import { wound } from './enemyStrike';

const RELEASE = ENEMY_CLIPS.electrician.Throw.hit!;

/** Throws volleys of lightning balls, runs to another spot, throws again. Up close he grabs hold and shocks. */
export class Electrician extends Enemy {
  private move: 'throw' | 'shock' = 'throw';
  /** Balls thrown in this volley, and how many it has. */
  private thrown = 0;
  private volley = 0;
  private released = false;
  private nextTick = 0;
  /** Runs to another spot until then. */
  private moveUntil = 0;
  /** 1: left, -1: right. */
  private side = this.phase < Math.PI ? 1 : -1;
  private readonly hand = v3();
  private readonly dir = v3();

  protected plan(): number {
    if (!this.guide.sees) return 0;
    this.aims = this.dist > S.range || !this.level;
    if (!this.aims) return S.windup;
    if (this.ctx.time < this.moveUntil) return 0;
    return this.dist < V.near || (this.dist < V.far && this.seen > V.patience) ? RELEASE : 0;
  }

  protected approach(dt: number) {
    const { guide, way, ctx } = this;
    if (!guide.sees || this.dist > V.near) return super.approach(dt);
    if (ctx.time >= this.moveUntil) return this.jostle(dt);
    // Mostly sideways, a little closer.
    const inward = this.dist > V.near * 0.6 ? 0.5 : 0;
    const l = Math.hypot(1, inward);
    way.x = (guide.dirX * inward + guide.dirZ * this.side) / l;
    way.z = (guide.dirZ * inward - guide.dirX * this.side) / l;
    if (guide.open(dt, way.x, way.z)) return this.walkSpread(way.x, way.z, this.speed);
    this.side *= -1;
    this.jostle(dt);
  }

  beginAttack() {
    this.enter('attack');
    this.drive(0, 0);
    if (!this.aims) {
      this.move = 'shock';
      this.nextTick = S.windup;
      this.play('Shock');
      this.say('electric_charge', S.cue, 1.3);
      return;
    }
    this.move = 'throw';
    this.thrown = 0;
    this.volley = this.ctx.rng.int(...V.volley);
    this.wind();
  }

  /** Starts a throw. */
  private wind() {
    this.stateTime = 0;
    this.released = false;
    this.play('Throw');
    this.say('electric_charge', V.cue, 1);
  }

  protected attack(dt: number) {
    this.drive(0, 0);
    this.watch(dt);
    if (this.move === 'shock') this.updateShock(dt);
    else this.updateThrow(dt);
  }

  private updateThrow(dt: number) {
    const t = this.stateTime;
    if (t < RELEASE) return this.faceTarget(dt, 2);
    if (!this.released) {
      this.released = true;
      this.throwBall();
      this.thrown++;
    }
    if (t < RELEASE + V.next) return;
    const able = this.rival ? this.rival.alive : this.ctx.playerAlive;
    if (this.thrown < this.volley && able && this.guide.sees) return this.wind();
    this.leave(this.ctx.rng.range(...V.cooldown));
  }

  private leave(cooldown: number) {
    const { rng, time } = this.ctx;
    this.cooldown = cooldown;
    this.moveUntil = time + rng.range(...V.move);
    this.side = rng.sign();
    this.enter('chase');
  }

  /** Where the ball is, from his feet and facing. */
  private get handAt() {
    const { hand, pos, yaw } = this;
    hand.x = pos.x - Math.sin(yaw) * V.ahead;
    hand.y = pos.y + V.up;
    hand.z = pos.z - Math.cos(yaw) * V.ahead;
    return hand;
  }

  private throwBall() {
    const { ctx, dir, targetPos: p, targetVel: v } = this;
    const from = this.handAt;
    // Against a wall the hand is inside it, so the ball starts from the chest.
    dir.x = this.pos.x;
    dir.y = from.y;
    dir.z = this.pos.z;
    if (!ctx.world.clear(dir, from)) Object.assign(from, dir);
    const lead = (V.lead[this.thrown % V.lead.length] * Math.hypot(p.x - from.x, p.z - from.z)) / V.speed;
    dir.x = p.x + v.x * lead - from.x;
    dir.y = p.y + (this.rival ? this.rival.height : ctx.player.eye) * 0.7 - from.y;
    dir.z = p.z + v.z * lead - from.z;
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    dir.x /= l;
    dir.y /= l;
    dir.z /= l;
    this.horde.orbs.launch(this, from, dir);
  }

  private updateShock(dt: number) {
    const { ctx, rival, stateTime: t, targetPos: p } = this;
    this.faceTarget(dt);
    if (t < S.windup) return;
    const x = p.x - this.pos.x, z = p.z - this.pos.z, dist = Math.hypot(x, z);
    const able = rival ? rival.standing : ctx.playerAlive;
    if (!able || t > S.longest + S.windup || dist > S.reach || !this.level || !this.guide.sees) return this.leave(S.cooldown);
    if (t < this.nextTick) return;
    this.nextTick += S.every;
    const at = { x: this.pos.x + x / 2, y: this.pos.y + 1.3, z: this.pos.z + z / 2 };
    ctx.emit({ type: 'spark', pos: at, power: 0.4 });
    ctx.emit({ type: 'sound', name: 'electric_impact', pos: copy3(at), pitch: 1.25, volume: 0.6 });
    if (rival) return void wound(this, rival, S.damage, at, { x: x / (dist || 1), y: 0, z: z / (dist || 1) }, 0);
    // Claws that land at the same moment would be too much.
    this.horde.slots.book(this, ctx.time);
    // No shove: it would push the player out of his grip.
    ctx.hurtPlayer({ amount: S.damage, from: copy3(this.pos), kind: 'shock', push: 0 });
  }

  protected get charged() {
    return this.state === 'attack' && this.move === 'throw' && !this.released && this.stateTime > V.volatileFrom;
  }

  /** The ball in his hand goes off and hurts everybody around him. */
  protected goOff(byPlayer: boolean) {
    const { ctx, horde } = this;
    const at = copy3(this.handAt);
    horde.orbs.burst(at, 2);
    // A copy: those it kills may go off as well.
    for (const o of [...horde.list]) {
      const x = o.pos.x - this.pos.x, z = o.pos.z - this.pos.z, dist = Math.hypot(x, z);
      if (o === this || !o.alive || dist > V.blastRadius || Math.abs(o.pos.y - this.pos.y) > CROWD.above) continue;
      const dir = { x: x / (dist || 1), y: 0, z: z / (dist || 1) };
      const killed = wound(this, o, V.blastDamage, { x: o.pos.x, y: o.pos.y + 1.2, z: o.pos.z }, dir, V.blastPush);
      if (byPlayer) ctx.emit({ type: 'hit', actorId: o.id, zone: 'body', damage: V.blastDamage, killed, source: 'enemy' });
    }
    const { pos } = ctx.player;
    if (Math.hypot(pos.x - this.pos.x, pos.z - this.pos.z) > V.blastRadius || Math.abs(pos.y - this.pos.y) > CROWD.above) return;
    ctx.hurtPlayer({ amount: V.blastPlayer, from: at, kind: 'shock', push: V.blastPush });
  }
}
