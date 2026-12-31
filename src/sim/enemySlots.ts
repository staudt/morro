import { wrapAngle } from '../core/math';
import { CROWD } from '../data/enemies';
import type { Enemy } from './enemy';
import type { SimContext } from './types';

/**
 * Attack slots: only a few enemies may be attacking the player at once, and no two blows land together. Everybody in reach
 * asks every step, and the best placed one gets to go. Shooters have slots of their own, so they can cover the others.
 */
export class AttackSlots {
  /** How many may strike at once. Waves raise it. */
  attackers = CROWD.attackers;
  private readonly asking: Enemy[] = [];
  private readonly busy: Enemy[] = [];
  private lastBlow = -Infinity;
  private readonly shooting: Enemy[] = [];
  private lastShooter = -Infinity;

  constructor(private readonly ctx: SimContext) {}

  /** Would like to attack, landing the blow `delay` seconds after the start. */
  ask(e: Enemy, delay: number) {
    e.blowDelay = delay;
    this.asking.push(e);
  }

  release(e: Enemy) {
    const s = this.shooting.indexOf(e);
    if (s >= 0) this.shooting.splice(s, 1);
    const i = this.busy.indexOf(e);
    if (i < 0) return;
    this.busy.splice(i, 1);
    if (e.blowAt <= this.ctx.time) this.lastBlow = Math.max(this.lastBlow, e.blowAt);
  }

  get count() { return this.busy.length; }
  get shooters() { return this.shooting.length; }
  /** Room for one more to shoot at the player. */
  get canShoot() { return this.shooting.length < CROWD.shooters; }

  /** No other blow lands around this time. */
  clearAt(time: number, me: Enemy): boolean {
    if (time - this.lastBlow < CROWD.gap) return false;
    for (const e of this.busy) if (e !== me && Math.abs(e.blowAt - time) < CROWD.gap) return false;
    return true;
  }

  /** A blow meant for a rival hit the player instead. */
  landed() { this.lastBlow = this.ctx.time; }

  /** Another blow by an enemy that already has a slot. */
  book(e: Enemy, time: number) {
    if (e.blowAt <= this.ctx.time) this.lastBlow = Math.max(this.lastBlow, e.blowAt);
    e.blowAt = time;
  }

  /** Inside the player's view, more or less. */
  private inFront(e: Enemy): boolean {
    const { pos, yaw } = this.ctx.player;
    return Math.abs(wrapAngle(Math.atan2(pos.x - e.pos.x, pos.z - e.pos.z) - yaw)) <= CROWD.front;
  }

  /** Hands out a free slot. Call once per step, after everybody has asked. */
  grant() {
    const { asking, busy, ctx } = this;
    this.grantShot();
    let best: Enemy | null = null;
    let score = Infinity;
    if (busy.length < this.attackers) {
      for (const e of asking) {
        if (e.aims || !this.clearAt(ctx.time + e.blowDelay, e)) continue;
        const front = this.inFront(e);
        const s = e.dist + (front ? 0 : CROWD.behind) - (ctx.time - e.askedSince) / CROWD.patience;
        if (s >= score) continue;
        // Nobody gets hit in the back without having heard something first.
        if (!front) {
          const since = ctx.time - e.growledAt;
          if (since > CROWD.growlLasts) e.growl();
          if (since > CROWD.growlLasts || since < CROWD.growl) continue;
        }
        best = e;
        score = s;
      }
    }
    asking.length = 0;
    if (!best) return;
    best.blowAt = ctx.time + best.blowDelay;
    busy.push(best);
    best.beginAttack();
  }

  /** One more may start shooting. The sound of it is warning enough, wherever they are. */
  private grantShot() {
    const { shooting, ctx } = this;
    if (shooting.length >= CROWD.shooters || ctx.time - this.lastShooter < CROWD.shooterGap) return;
    let best: Enemy | null = null;
    let score = Infinity;
    for (const e of this.asking) {
      if (!e.aims) continue;
      const s = e.dist + (this.inFront(e) ? 0 : CROWD.behind) - (ctx.time - e.askedSince) / CROWD.patience;
      if (s >= score) continue;
      best = e;
      score = s;
    }
    if (!best) return;
    this.lastShooter = ctx.time;
    shooting.push(best);
    best.beginAttack();
  }

  clear() {
    this.asking.length = this.busy.length = this.shooting.length = 0;
    this.lastBlow = this.lastShooter = -Infinity;
  }
}
