import { clamp } from '../core/math';
import { BLADE as B, CROWD, ENEMY_CLIPS } from '../data/enemies';
import { Enemy } from './enemy';

const LEAP = ENEMY_CLIPS.sprinter.Leap.hit!;
const SLASH = ENEMY_CLIPS.sprinter.Slash.hit!;
const EVADE = ENEMY_CLIPS.sprinter.EvadeL.seconds;
/** Seconds from the start of a move to its blow, with the slowed-down wind-ups. */
const LEAP_DELAY = B.takeoff / B.crouchRate + (B.land - B.takeoff) / B.flightRate + LEAP - B.land;
/** Seconds from fixing the bearing to the blow. */
const FLIGHT = LEAP_DELAY - B.commit / B.crouchRate;
const SLASH_DELAY = B.slashCommit / B.slashRate + SLASH - B.slashCommit;

/** Fast, and fragile in the air. Flanks, zigzags in, leaps, slashes, hops away and circles until the next go. */
export class Sprinter extends Enemy {
  private move: 'leap' | 'slash' | 'wait' | 'evade' = 'leap';
  private struck = false;
  /** Speed of the current leap, lunge or hop. */
  private dash = 0;
  /** Slashes left in this attack, or -1 before the first blow. */
  private chain = 0;
  private opener = true;
  private waited = 0;
  /** 1: left, -1: right. */
  private side = this.phase < Math.PI ? 1 : -1;

  protected get flying() {
    return this.state === 'attack' && this.move === 'leap' && this.anim.time > B.takeoff && this.anim.time < B.land;
  }

  protected plan(): number {
    if (!this.level) return 0;
    if (this.dist < B.slashRange) return this.guide.sees ? SLASH_DELAY : 0;
    return this.guide.direct && this.dist >= B.leapFrom && this.dist <= B.leapTo ? LEAP_DELAY : 0;
  }

  protected approach(dt: number) {
    const { guide, dist } = this;
    if (!this.alerted && guide.sees && !this.rival) return this.scream();
    if (!guide.direct) return super.approach(dt);
    // Ready but too close to leap: step in for a slash. Otherwise stay out of reach until it is her turn.
    if (this.cooldown <= 0 && dist < B.leapFrom) {
      if (dist < B.slashRange) return this.jostle(dt);
    } else if (dist < this.def.ring + B.ringEdge) return this.circle(dt);
    let turn = this.detour * CROWD.around;
    if (dist > B.flankBeyond) turn = this.side * B.flank;
    if (dist > B.zigzagStop) turn += Math.sin(this.ctx.time * B.zigzagRate + this.phase) * B.zigzag;
    this.veer(dt, turn);
    this.walkSpread(this.way.x, this.way.z, this.speed * B.rush);
  }

  /** Around the target, looking for the next opening. */
  private circle(dt: number) {
    const { way, guide } = this;
    // Drift in or out to keep the distance.
    const inward = clamp((this.dist - this.def.ring) * 0.7, -1, 1);
    way.x = guide.dirX * inward + guide.dirZ * this.side;
    way.z = guide.dirZ * inward - guide.dirX * this.side;
    const l = Math.hypot(way.x, way.z);
    way.x /= l;
    way.z /= l;
    if (guide.open(dt, way.x, way.z)) return this.walkSpread(way.x, way.z, this.speed * B.circle);
    this.side *= -1;
    this.jostle(dt);
  }

  beginAttack() {
    this.enter('attack');
    this.chain = -1;
    this.opener = true;
    this.say('enemy_attack', CROWD.attackCue, this.def.pitch * this.ctx.rng.range(0.95, 1.05));
    if (this.dist < B.slashRange) return this.slash();
    this.move = 'leap';
    this.struck = false;
    this.play('Leap', B.crouchRate);
  }

  private slash() {
    this.move = 'slash';
    this.struck = false;
    this.play('Slash', this.opener ? B.slashRate : 1);
  }

  private get gap() {
    const p = this.targetPos;
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
  }

  /** Move along the committed facing. */
  private dashOn(speed: number) { this.drive(-Math.sin(this.yaw) * speed, -Math.cos(this.yaw) * speed); }

  protected attack(dt: number) {
    if (this.move === 'leap') this.updateLeap(dt);
    else if (this.move === 'slash') this.updateSlash(dt);
    else if (this.move === 'wait') this.updateWait(dt);
    else this.updateEvade();
  }

  /** The bearing is fixed before she leaves the ground, so a sidestep makes her miss. */
  private updateLeap(dt: number) {
    const t = this.anim.time;
    if (t < B.commit) {
      const p = this.targetPos, v = this.targetVel;
      const lead = B.lead * FLIGHT;
      const x = p.x + v.x * lead - this.pos.x, z = p.z + v.z * lead - this.pos.z;
      this.turnTo(Math.atan2(-x, -z), dt, 3);
      this.dash = (Math.max(0, Math.min(B.leapTo, Math.hypot(x, z)) - B.stop) / (B.land - B.takeoff)) * B.flightRate;
    }
    this.anim.speed = t < B.takeoff ? B.crouchRate : t < B.land ? B.flightRate : 1;
    this.dashOn(t >= B.takeoff && t < B.land ? this.dash : 0);
    if (!this.struck && t >= LEAP) this.cut(B.leapPush, B.leapDamage);
    else if (t >= B.leapEnd) this.next();
  }

  private updateSlash(dt: number) {
    const t = this.anim.time;
    if (t < B.slashCommit) {
      this.faceTarget(dt, 2);
      this.dash = Math.min(B.slashSpeed, Math.max(0, this.gap - B.slashStop) / (SLASH - B.slashCommit));
    }
    this.anim.speed = t < B.slashCommit && this.opener ? B.slashRate : 1;
    this.dashOn(t >= B.slashCommit && t < SLASH ? this.dash : 0);
    if (!this.struck && t >= SLASH) this.cut(this.def.push);
    else if (t >= B.slashEnd) this.next();
  }

  private cut(push: number, power = 1) {
    this.struck = true;
    this.say('machete_swing', CROWD.bladeCue, 1.1);
    const landed = this.strike(B.reach, B.width, push, power);
    // Rolled once per attack, so dodging can't draw it out forever.
    if (this.chain < 0) this.chain = this.ctx.rng.int(...(landed ? B.chainHit : B.chainMiss));
  }

  /** After a blow: another slash as soon as no other enemy's lands at the same time, or away. */
  private next() {
    this.move = 'wait';
    this.waited = 0;
    this.updateWait(0);
  }

  private updateWait(dt: number) {
    const { ctx, horde } = this;
    this.waited += dt;
    this.dashOn(0);
    this.faceTarget(dt, 2);
    const wants = this.chain > 0 && this.level && this.gap < B.chainReach && (this.rival || ctx.playerAlive);
    if (!wants || this.waited > B.chainWait) return this.evade();
    if (!this.rival) {
      const blow = ctx.time + SLASH;
      if (!horde.slots.clearAt(blow, this)) return;
      horde.slots.book(this, blow);
    }
    this.chain--;
    this.opener = false;
    this.slash();
  }

  private evade() {
    this.side *= -1;
    this.cooldown = this.ctx.rng.range(...B.cooldown) + EVADE;
    this.horde.slots.release(this);
    if (!this.hasRoom()) this.side *= -1;
    this.dash = this.hasRoom() ? B.evadeSpeed : 0;
    this.move = 'evade';
    this.play(this.side > 0 ? 'EvadeL' : 'EvadeR');
  }

  /** Aims the hop sideways and a little back, and says whether it can be made. */
  private hasRoom(): boolean {
    const { way } = this;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    way.x = -cos * this.side + sin * B.evadeBack;
    way.z = sin * this.side + cos * B.evadeBack;
    const l = Math.hypot(way.x, way.z);
    way.x /= l;
    way.z /= l;
    return this.guide.room(way.x, way.z, B.evadeRoom);
  }

  private updateEvade() {
    const t = this.anim.time;
    const speed = t >= B.evadeFrom && t < B.evadeTo ? this.dash : 0;
    this.drive(this.way.x * speed, this.way.z * speed);
    if (t >= EVADE) this.enter('chase');
  }
}
