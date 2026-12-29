import { HEALTH } from '../data/health';
import type { DamageSource } from '../core/events';
import { copy3, type Vec3 } from '../core/math';
import type { SimContext } from './types';

/** Player health: plates soak damage first, then health. Health regenerates only up to a cap, after a pause. */
export class Health {
  health = HEALTH.max;
  /** Points left in each worn plate, filled from index 0. */
  plates: number[] = Array(HEALTH.plateSlots).fill(HEALTH.platePoints);
  spare = HEALTH.startSpare;
  sinceHurt = Infinity;
  /** Insertion progress 0..1, or 0 when not inserting. */
  inserting = 0;
  godMode = false;

  get alive() { return this.health > 0; }
  get armor() { return this.plates.reduce((a, b) => a + b, 0); }

  reset() {
    this.health = HEALTH.max;
    this.plates.fill(HEALTH.platePoints);
    this.spare = HEALTH.startSpare;
    this.sinceHurt = Infinity;
    this.inserting = 0;
  }

  /** Returns the points restored. */
  heal(points: number): number {
    const got = this.alive ? Math.min(points, HEALTH.max - this.health) : 0;
    this.health += got;
    return got;
  }

  /** Returns how many spare plates fitted. */
  givePlates(n: number): number {
    const got = Math.min(n, HEALTH.spareMax - this.spare);
    this.spare += got;
    return got;
  }

  hurt(amount: number, from: Vec3 | null, _source: DamageSource, ctx: SimContext) {
    if (!this.alive || amount <= 0 || this.godMode) return;
    this.sinceHurt = 0;
    let left = amount;
    let plate = false;
    let plateBroke = false;
    for (let i = this.plates.length - 1; i >= 0 && left > 0; i--) {
      if (this.plates[i] <= 0) continue;
      const soak = Math.min(this.plates[i], left);
      this.plates[i] -= soak;
      left -= soak;
      plate = true;
      if (this.plates[i] <= 0) plateBroke = true;
    }
    this.health = Math.max(0, this.health - left);
    ctx.emit({ type: 'hurt', damage: amount, from: from && copy3(from), plate, plateBroke, health: this.health });
    ctx.emit({ type: 'sound', name: plateBroke ? 'plate_break' : plate && left <= 0 ? 'plate_hit' : 'player_hurt' });
    if (!this.alive) {
      this.inserting = 0;
      ctx.emit({ type: 'died' });
      ctx.emit({ type: 'sound', name: 'player_death' });
    }
  }

  /** `insert`: the plate button is held. Letting go cancels the insertion and keeps the plate. */
  update(dt: number, insert: boolean, ctx: SimContext) {
    if (!this.alive) return;
    this.sinceHurt += dt;
    if (this.sinceHurt >= HEALTH.regenDelay && this.health < HEALTH.regenCap) {
      this.health = Math.min(HEALTH.regenCap, this.health + HEALTH.regenRate * dt);
    }
    const slot = this.plates.findIndex((p) => p < HEALTH.platePoints);
    if (!insert || slot < 0 || this.spare <= 0) {
      this.inserting = 0;
      return;
    }
    if (this.inserting === 0) ctx.emit({ type: 'sound', name: 'plate_insert' });
    this.inserting += dt / HEALTH.insertTime;
    if (this.inserting >= 1) {
      this.inserting = 0;
      this.plates[slot] = HEALTH.platePoints;
      this.plates.sort((a, b) => b - a);
      this.spare--;
    }
  }
}
