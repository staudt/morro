import { CLAW, CROWD, ENEMY_CLIPS } from '../data/enemies';
import { Enemy } from './enemy';
import { RAID } from '../data/raid';
import type { Damage, Noise } from './types';
import { copy3, type Vec3 } from '../core/math';

const HIT = ENEMY_CLIPS.possessed.Attack.hit!;

/** Swarms. Raises both arms, then claws down while stepping in. */
export class Possessed extends Enemy {
  private checkIn = 0;
  private stirringUntil = 0;
  private waking = false;
  private street?: Vec3;
  private shelter?: Vec3;
  routes?: readonly Vec3[];
  private waypoint = -1;
  private moveAt = 0;
  private call: Vec3 | null = null;

  // A distant street patrol still has a job. Its route never overrides a real lead or combat.
  get rests() { return !this.shelter && !this.routes?.length && !this.call && super.rests; }

  protected calm(dt: number) {
    const { ctx, shelter, routes, search } = this;
    // Lost the trail on the way, or nothing there yet: back to where the ride will come.
    if (this.call) return this.investigate(this.call, 0, true);
    if (shelter && (ctx.raid?.time ?? 0) < RAID.clock.dusk) {
      if (this.closeTo(shelter)) return this.sleepUntilDusk(this.street);
      if (ctx.time >= this.moveAt && search.mode !== 'go') {
        search.start(shelter, false, 0);
        this.moveAt = ctx.time + RAID.sleeper.retry;
      }
      return search.update(dt);
    }
    if (routes?.length && ctx.time >= this.moveAt && search.mode !== 'go') {
      this.waypoint = this.waypoint < 0 ? Math.floor(this.roll * routes.length) : (this.waypoint + 1) % routes.length;
      search.start(routes[this.waypoint], false, 0);
      this.moveAt = ctx.time + RAID.nest.patrol;
    }
    super.calm(dt);
  }

  emerge(street: Vec3) {
    this.investigate(street, 0, true);
  }

  /** Heads for a called ride, and keeps returning there until the call is over. Whoever it meets on the way comes first. */
  answer(at: Vec3 | null) {
    this.call = at;
    if (at && this.alive && this.unaware && !this.rival) this.investigate(at, 0, true);
  }

  get answering() { return this.call !== null; }

  sleepUntilDusk(street?: Vec3) {
    this.shelter ??= copy3(this.pos);
    this.street = street;
    this.dormant = true;
    this.checkIn = this.roll * RAID.sleeper.check;
    this.enter('lie');
    this.play('DownIdle', RAID.sleeper.idleRate);
  }

  private wake(at?: Vec3) {
    this.dormant = false;
    this.waking = true;
    this.enter('rise');
    this.play('GetUp');
    this.say(this.def.voice.alert, CROWD.alertCue);
    if (at) this.investigate(at, 0, true);
  }

  private closeTo(at: Vec3) {
    const p = this.pos, x = p.x - at.x, y = p.y - at.y, z = p.z - at.z;
    return x * x + y * y + z * z <= RAID.sleeper.contact ** 2 && this.ctx.world.clear(p, at);
  }

  update(dt: number) {
    if (this.dormant) {
      const { ctx, body } = this, { sleeper, clock } = RAID;
      this.anim.speed = ctx.time < this.stirringUntil ? 1 : sleeper.idleRate;
      this.pose.advance(dt, this.anim);
      if (!body.grounded || body.shoved > 0) body.move(dt);
      if ((ctx.raid?.time ?? 0) >= clock.dusk + this.roll * sleeper.stagger) return this.wake(this.street);
      if ((this.checkIn -= dt) > 0) return;
      this.checkIn += sleeper.check;
      if (ctx.playerAlive && this.closeTo(ctx.player.pos)) return this.wake(ctx.player.pos);
      for (const other of this.horde.list) {
        if (other.alive && other.def.faction !== 'possessed' && this.closeTo(other.pos)) return this.wake(other.pos);
      }
      return;
    }
    // Rising at dusk gives no clue to the player's position. Resume roaming unless disturbed.
    if (this.waking && this.stateTime + dt >= ENEMY_CLIPS.possessed.GetUp.seconds) {
      this.waking = false;
      if (this.state === 'rise' && !this.rival && this.senses.awareness !== 'combat') {
        this.enter(this.senses.awareness === 'alert' ? 'search' : 'idle');
      }
    }
    super.update(dt);
  }

  hear(n: Noise) {
    if (!this.dormant) return super.hear(n);
    const s = RAID.sleeper;
    if (n.radius < s.stir || !this.senses.hears(n, this, this.ways.field)) return;
    if (n.lure || n.radius >= s.wake) return this.wake(n.pos);
    if (this.ctx.time < this.stirringUntil) return;
    this.stirringUntil = this.ctx.time + ENEMY_CLIPS.possessed.DownIdle.seconds;
    this.say(this.def.voice.groan, s.cueRange, this.def.pitch, s.cueVolume, s.cueHeight);
  }

  hurt(d: Damage) {
    const killed = super.hurt(d);
    if (killed) this.dormant = false;
    else if (this.dormant) this.wake(d.attacker?.pos ?? this.ctx.player.pos);
    return killed;
  }

  private struck = false;
  private lunge = 0;

  protected plan(): number {
    // Not through somebody who stands in front.
    return this.dist < CLAW.range && this.detour === 0 && this.level && this.guide.sees ? HIT : 0;
  }

  beginAttack() {
    this.enter('attack');
    this.play('Attack');
    this.struck = false;
    this.lunge = 0;
    this.say('enemy_attack', CROWD.attackCue, this.def.pitch * this.ctx.rng.range(0.95, 1.05));
  }

  protected attack(dt: number) {
    const t = this.stateTime;
    if (t < CLAW.commit) {
      const p = this.targetPos, v = this.targetVel;
      const ahead = CLAW.lead * (HIT - t);
      const x = p.x + v.x * ahead - this.pos.x, z = p.z + v.z * ahead - this.pos.z;
      this.turnTo(Math.atan2(-x, -z), dt, 2);
      const gap = Math.hypot(x, z) - CLAW.stop;
      this.lunge = Math.max(0, Math.min(CLAW.lungeSpeed, gap / (HIT - t)));
    }
    const step = t > CLAW.lungeFrom && t < HIT ? this.lunge : 0;
    this.drive(-Math.sin(this.yaw) * step, -Math.cos(this.yaw) * step);
    if (!this.struck && t >= HIT) {
      this.struck = true;
      this.strike(CLAW.reach, CLAW.width);
    }
    // Being guarded ends the attack early.
    if (this.state !== 'attack' || t < CLAW.end) return;
    this.cooldown = this.ctx.rng.range(...CLAW.cooldown);
    this.enter('chase');
  }
}
