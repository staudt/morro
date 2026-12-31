import { BOOT, CROWD, ENEMY_CLIPS, ROTARY as G } from '../data/enemies';
import { Enemy } from './enemy';
import { Aim, shoot, type Round } from './enemyShot';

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
  private readonly aim = new Aim(this);
  private readonly round: Round = { muzzle: G, spread: 0, pellets: 1, damage: G.damage, toOthers: G.damage, push: 0, force: 0.4, range: G.range };
  private gunAt = 0;
  private kickAt = 0;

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
    this.aim.set(G.up);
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
    // While the barrels spin up he may still turn round quickly. The aim stays where it was while he can't see the target.
    if (this.guide.sees) this.aim.follow(dt, G.up, G.track, G.trackUp, this.move === 'spin' ? this.def.turn : 0);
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

  private shoot() {
    this.round.spread = this.shots++ % 3 === 2 ? G.wide : G.core;
    this.say('minigun_fire', G.cue, 1, 1, G.up);
    if (this.shots % 7 === 1) this.noise(G.noise);
    shoot(this, this.aim, this.round);
  }
}
