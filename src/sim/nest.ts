import { v3, type Vec3 } from '../core/math';
import { BUDGETS } from '../data/budgets';
import { SIZES } from '../data/enemies';
import { RAID } from '../data/raid';
import type { MapEntity } from '../world/mapFormat';
import type { Enemy } from './enemy';
import { Entrance } from './entrance';
import type { Sim } from './sim';

const N = RAID.nest;

/** A hidden entrance with its own clock at night, which neither gunfire nor signals advance. Summons sends more through it. */
export class Nest {
  readonly at: Vec3;
  readonly routes: Vec3[];
  private readonly street: Vec3;
  private readonly voice: Vec3;
  private readonly entrance: Entrance;
  private readonly walkers: Enemy[] = [];
  private next = 0;
  private remaining = 0;

  constructor(site: Extract<MapEntity, { type: 'nest' }>, private readonly index: number) {
    this.at = v3(...site.at);
    this.routes = site.routes?.map(p => v3(...p)) ?? [];
    this.street = v3(...site.emergeAt);
    this.voice = v3(this.at.x, this.at.y + SIZES.man.height / 2, this.at.z);
    this.entrance = new Entrance(this.at, N.clearance);
  }

  reset() {
    this.next = RAID.clock.night + N.delay + this.index * N.offset;
    this.remaining = this.walkers.length = 0;
  }

  update(sim: Sim, time: number) {
    if (time < this.next) return;
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      if (!this.walkers[i].alive) this.walkers.splice(i, 1);
    }
    // Recheck after the warning and between walkers. A player can cover the door.
    if (this.walkers.length >= N.limit || !this.ready(sim)) {
      return this.defer(time);
    }
    if (!this.remaining) {
      this.warn(sim);
      this.remaining = N.group;
      this.next = time + N.warning;
      return;
    }
    const walker = this.release(sim);
    if (!walker) return this.defer(time);
    this.walkers.push(walker);
    this.next = time + (--this.remaining ? N.spacing : this.interval(time));
  }

  /** Can anybody come out now, without the player seeing them appear? */
  ready(sim: Sim) { return sim.enemies.alive < BUDGETS.step.enemies && !this.entrance.exposed(sim); }

  warn(sim: Sim) { sim.emit({ type: 'sound', name: 'enemy_groan', pos: this.voice, cue: N.cue }); }

  /** Sends one out into the street, or to answer a call. Null while the doorway is taken. */
  release(sim: Sim, callTo?: Vec3) {
    const yaw = Math.atan2(this.at.x - this.street.x, this.at.z - this.street.z);
    return sim.enemies.spawn('possessed', this.at, yaw, {
      hunting: false, roams: true, exact: true, emergeAt: this.street, routes: this.routes, callTo,
    });
  }

  private interval(time: number) {
    const { night, finalCall } = RAID.clock;
    const progress = Math.min(1, (time - night) / (finalCall - night));
    return N.interval + (N.lateInterval - N.interval) * progress;
  }

  private defer(time: number) {
    // Once one walker has left, blocking the second must not buy another group early.
    this.next = time + (this.remaining && this.remaining < N.group ? this.interval(time) : N.retry);
    this.remaining = 0;
  }
}
