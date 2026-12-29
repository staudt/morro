import { v3 } from '../core/math';
import { CROWD, VANTAGE as V } from '../data/enemies';
import type { Enemy } from './enemy';
import type { SimContext } from './types';

/** For shooters with no way to the player: a place they can walk to and shoot from, such as across from a window. */
export class EnemyVantage {
  private readonly spot = v3();
  private readonly best = v3();
  private readonly at = v3();
  private readonly eye = v3();
  private found = false;
  private checkIn: number;
  /** Seconds without a way to the player. */
  private cut = 0;
  /** Seconds at the spot without seeing them. */
  private waited = 0;

  constructor(private readonly ctx: SimContext, private readonly me: Enemy) {
    this.checkIn = ctx.rng.range(0, V.every);
  }

  /** Where to go instead of to the player, or null while there is a way to them or no such place is known. */
  update(dt: number) {
    if ((this.checkIn -= dt) <= 0) {
      this.checkIn += V.every;
      this.check();
    }
    return this.found ? this.spot : null;
  }

  private check() {
    const { me: { ways: { nav, field }, pos, guide }, ctx: { player }, spot } = this;
    // In the air, and while standing somewhere off the grid himself, the last answer stands.
    if (player.grounded && field.ready && nav.nodeAt(pos) >= 0) {
      // The place found for the player may be the floor below theirs.
      const goal = nav.nodeAt(player.pos);
      const level = goal >= 0 && Math.abs(nav.position(goal, this.at).y - player.pos.y) < CROWD.above;
      const way = guide.direct || (level && field.distance(pos) !== Infinity);
      this.cut = way ? 0 : this.cut + V.every;
    }
    if (this.cut < V.patience) {
      this.found = false;
      return;
    }
    // Standing there without seeing the player after all: it was a hair's breadth, so try another.
    const there = Math.hypot(spot.x - pos.x, spot.z - pos.z) < V.arrive;
    this.waited = there && !guide.sees ? this.waited + V.every : 0;
    if (this.found && !guide.lost && this.waited < V.patience && this.clear(spot)) return;
    this.waited = 0;
    this.found = this.pick();
  }

  /** The nearest good one among a few random places. */
  private pick(): boolean {
    const { me: { ways: { nav }, pos }, ctx: { player, rng }, spot, best } = this;
    let least = Infinity;
    for (let i = 0; i < V.tries; i++) {
      const node = nav.nodeNear(player.pos, V.farthest, rng);
      if (node < 0) continue;
      nav.position(node, spot);
      const far = Math.hypot(spot.x - player.pos.x, spot.z - player.pos.z);
      if (far < V.nearest || far > V.farthest) continue;
      const walk = Math.hypot(spot.x - pos.x, spot.z - pos.z) + Math.abs(spot.y - pos.y) * 3;
      if (walk >= least || !nav.roomy(node) || !this.clear(spot)) continue;
      least = walk;
      best.x = spot.x;
      best.y = spot.y;
      best.z = spot.z;
    }
    if (least === Infinity) return false;
    spot.x = best.x;
    spot.y = best.y;
    spot.z = best.z;
    this.me.guide.cancelLink();
    return true;
  }

  /** Both his eyes and his gun need a line to the player from there. */
  private clear(from: { x: number; y: number; z: number }): boolean {
    const { at, eye, me, ctx, ctx: { player } } = this;
    at.x = from.x;
    at.z = from.z;
    eye.x = player.pos.x;
    eye.z = player.pos.z;
    at.y = from.y + me.height * 0.9;
    eye.y = player.pos.y + player.eye;
    if (!ctx.sees(at, eye)) return false;
    at.y = from.y + me.def.gun!;
    eye.y = player.pos.y + player.eye * 0.75;
    return ctx.sees(at, eye);
  }
}
