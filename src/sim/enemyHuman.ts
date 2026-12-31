import type { Vec3 } from '../core/math';
import type { HumanKind } from '../data/enemies';
import { HUMAN_GEAR, HUMAN_GUNS, HUMANS as H, type HumanGun, type HumanGunDef } from '../data/humans';
import { Enemy, type Horde } from './enemy';
import { Aim, friendAhead, shoot } from './enemyShot';
import { newItem } from './inventory';
import type { SimContext } from './types';

/** Somebody with a gun: aims, fires a few shots, moves, does it again. Subclasses decide when to fight at all. */
export abstract class Human extends Enemy {
  protected gunAt = 0;
  private readonly aim = new Aim(this);
  private move: 'aim' | 'fire' | 'after' = 'aim';
  /** Seconds of aiming before the first shot. */
  private windup = 0;
  private shots = 0;
  /** Sounds of the gun already heard after the last shot. */
  private heard = 0;
  /** Seconds without seeing the target during a burst. */
  private blind = 0;
  /** A friend stands in the line of fire. */
  private blocked = false;
  /** Runs to another spot until then. */
  private moveUntil = 0;

  constructor(ctx: SimContext, horde: Horde, kind: HumanKind, id: number, at: Vec3, yaw: number) {
    super(ctx, horde, kind, id, at, yaw);
    const { rng } = ctx, gear = HUMAN_GEAR[kind];
    if (gear.kits) this.dress = { ...gear.kits[0] };
    else {
      const guns = Object.entries(gear.guns!) as [HumanGun, number][];
      let roll = rng.next() * guns.reduce((sum, [, w]) => sum + w, 0);
      this.dress = { gun: (guns.find(([, w]) => (roll -= w) < 0) ?? guns[0])[0], look: rng.int(0, gear.looks! - 1) };
    }
    if (rng.chance(gear.chance)) this.carried.push(newItem(rng.pick(gear.finds)));
  }

  protected get gun(): HumanGunDef { return HUMAN_GUNS[this.dress!.gun]; }
  protected get walks() { return H.walks; }

  protected stance(gait: 'Idle' | 'Walk' | 'Run'): string {
    return this.gun.prefix + (gait === 'Idle' && this.state === 'chase' && this.guide.sees ? 'Aim' : gait);
  }

  shuns(at: Vec3) { return this.possessedNear(at, H.shun); }

  /** Whether any of the possessed is this close to a place, seen or not: he has been around for a while and knows. */
  protected possessedNear(at: Vec3, within: number): boolean {
    return this.horde.list.some((o) => o.alive && o.def.faction === 'possessed'
      && Math.abs(o.pos.y - at.y) < o.height * 1.5 && Math.hypot(o.pos.x - at.x, o.pos.z - at.z) < within);
  }

  protected plan(): number {
    const { gun, dist } = this;
    this.aims = true;
    this.blocked = false;
    if (!this.guide.sees || this.ctx.time < this.gunAt || dist > gun.range || (dist > gun.hold && this.seen < H.patience)) return 0;
    this.blocked = friendAhead(this, gun.muzzle.up);
    return this.blocked ? 0 : gun.aim;
  }

  protected approach(dt: number) {
    if (!this.guide.sees || this.dist > this.gun.hold) return super.approach(dt);
    if ((this.blocked || this.ctx.time < this.moveUntil) && this.strafe(dt, this.dist > this.gun.hold * 0.6)) return;
    this.jostle(dt);
  }

  beginAttack() {
    this.enter('attack');
    this.drive(0, 0);
    this.move = 'aim';
    this.shots = this.heard = this.blind = 0;
    // Whatever interrupts him, he can try again soon.
    this.gunAt = this.ctx.time + H.interrupted;
    this.aim.set(this.gun.muzzle.up);
    this.windup = this.raise();
  }

  /** Gets the gun up. Returns how long it takes. */
  protected raise(): number {
    const { gun } = this;
    this.play(gun.prefix + 'Aim');
    this.say(gun.ready, gun.cue / 2, 1);
    return gun.aim;
  }

  protected attack(dt: number) {
    const { gun, guide, ctx } = this;
    this.drive(0, 0);
    this.watch(dt);
    this.blind = guide.sees ? 0 : this.blind + dt;
    const able = this.blind < H.suppress && (this.rival ? this.rival.alive : ctx.playerAlive);
    // Seconds until the next shot. Shortly before it the aim is fixed, and that is what a sidestep dodges.
    const next = (this.move === 'aim' ? this.windup : this.shots * gun.every) - this.stateTime;
    if (this.move !== 'after' && guide.sees && next > gun.commit) {
      this.aim.follow(dt, gun.muzzle.up, gun.track, H.trackUp, this.move === 'aim' ? this.def.turn : 0);
    }
    if (this.move === 'aim') {
      if (next > 0) return;
      if (!able || friendAhead(this, gun.muzzle.up)) return this.leave();
      this.move = 'fire';
      this.stateTime = 0;
      this.play(gun.clip);
    }
    if (this.move === 'fire') {
      if (able && this.shots < gun.shots) {
        if (this.stateTime < this.shots * gun.every) return;
        if (this.holdsFire) return this.leave();
        this.fire();
        return;
      }
      this.move = 'after';
      this.stateTime = 0;
      // The loop of automatic fire would go on flashing.
      if (this.anim.loop) this.play(gun.prefix + 'Aim');
    }
    const cue = gun.cues?.[this.heard];
    if (cue && this.stateTime >= cue.t) {
      this.heard++;
      this.say(cue.sound, gun.cue / 2, 1);
    }
    if (this.stateTime >= gun.after) this.leave();
  }

  private fire() {
    const { gun } = this;
    if (this.shots++ > 0 && !this.anim.loop) this.play(gun.clip);
    this.say(gun.sound, gun.cue, gun.pitch ?? 1, 1, gun.muzzle.up);
    if (this.shots === 1) this.noise(gun.noise);
    shoot(this, this.aim, { ...gun, force: gun.push });
  }

  /** Stops in the middle of a burst. */
  protected get holdsFire() { return false; }

  /** Done shooting for now. */
  protected leave() {
    const { rng, time } = this.ctx;
    this.gunAt = time + rng.range(...this.gun.rest);
    this.moveUntil = time + rng.range(...H.move);
    this.side = rng.sign();
    this.enter('chase');
  }
}
