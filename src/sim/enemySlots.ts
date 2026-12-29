import { wrapAngle } from '../core/math';
import { CROWD } from '../data/enemies';
import type { Enemy } from './enemy';
import type { SimContext } from './types';

/**
 * Attack slots: only a few enemies may be attacking the player at once, and no two blows land together. Everybody in reach
 * asks every step, and the best placed one gets to go.
 */
export class AttackSlots {
  private readonly asking: Enemy[] = [];
  private readonly busy: Enemy[] = [];
  private lastBlow = -Infinity;

  constructor(private readonly ctx: SimContext) {}

  /** Would like to attack, landing the blow `delay` seconds after the start. */
  ask(e: Enemy, delay: number) {
    e.blowDelay = delay;
    this.asking.push(e);
  }

  release(e: Enemy) {
    const i = this.busy.indexOf(e);
    if (i < 0) return;
    this.busy.splice(i, 1);
    if (e.blowAt <= this.ctx.time) this.lastBlow = Math.max(this.lastBlow, e.blowAt);
  }

  get count() { return this.busy.length; }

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
    let best: Enemy | null = null;
    let score = Infinity;
    if (busy.length < CROWD.attackers) {
      for (const e of asking) {
        if (!this.clearAt(ctx.time + e.blowDelay, e)) continue;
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

  clear() {
    this.asking.length = this.busy.length = 0;
    this.lastBlow = -Infinity;
  }
}
