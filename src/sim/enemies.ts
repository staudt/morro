import { v3, wrapAngle, type Vec3 } from '../core/math';
import { BODY, CROWD, ENEMIES, SIZES, type BodySize, type EnemyKind } from '../data/enemies';
import { NAV } from '../data/nav';
import { FlowField, NavGrid, PointFields, type NavData } from '../world/nav';
import { ActorGrid } from './actorGrid';
import type { Enemy, Horde, Ways } from './enemy';
import { Bruiser } from './enemyBruiser';
import { Electrician } from './enemyElectrician';
import { Gangster } from './enemyGangster';
import { Militia } from './enemyMilitia';
import { Possessed } from './enemyPossessed';
import { Scavenger } from './enemyScavenger';
import { AttackSlots } from './enemySlots';
import { Sprinter } from './enemySprinter';
import { Orbs } from './orbs';
import type { SimContext } from './types';
import type { Squad } from './squad';

export interface SpawnOptions {
  /**
   * true: knows where the player is from the start and goes for them. false: stands still, facing `yaw`, until it sees
   * or hears something.
   */
  hunting: boolean;
  /** Not hunting: strolls around the place instead of standing still. */
  roams?: boolean;
  dormant?: boolean;
  emergeAt?: Vec3;
  routes?: readonly Vec3[];
  /** Possessed: where a ride was called. It goes there instead of to `emergeAt`. */
  callTo?: Vec3;
  /** An unseen doorway cannot move a blocked spawn into the street. */
  exact?: boolean;
  /** A dispatched team stays separate from the station guards. Null starts a new team. */
  squad?: Squad | null;
}

const CLASSES = {
  possessed: Possessed, sprinter: Sprinter, electrician: Electrician, bruiser: Bruiser, scavenger: Scavenger, gangster: Gangster, militia: Militia,
} satisfies Record<EnemyKind, unknown>;
/** Enemy ids start here, clear of the map's own actors. */
const FIRST_ID = 1000;

/** Owns every enemy: spawning, updating, shared path fields, attack slots and removing old bodies. */
export class Enemies implements Horde {
  readonly list: Enemy[] = [];
  readonly ways: Record<BodySize, Ways>;
  readonly slots: AttackSlots;
  readonly orbs: Orbs;
  private nextId = FIRST_ID;
  private groanAt = 0;
  private stepAt = 0;
  private goalAt = 0;
  private readonly goal = v3(Infinity);
  private readonly grid = new ActorGrid();
  /** Those right around the player. */
  private readonly close: Enemy[] = [];

  constructor(private readonly ctx: SimContext, giants?: NavData) {
    const ways = (nav: NavGrid): Ways => ({ nav, field: new FlowField(nav), points: new PointFields(nav), near: new PointFields(nav, NAV.near.count, NAV.near.reach) });
    this.ways = { man: ways(ctx.nav), giant: ways(new NavGrid(ctx.world, SIZES.giant, SIZES.giant.climbs, giants)) };
    this.slots = new AttackSlots(ctx);
    this.orbs = new Orbs(ctx, this.list);
  }

  get alive() {
    let n = 0;
    for (const e of this.list) if (e.alive) n++;
    return n;
  }

  /** Null when there is no room for it. */
  spawn(kind: EnemyKind, at: Vec3, yaw: number, options: SpawnOptions): Enemy | null {
    const place = this.freeSpot(at, ENEMIES[kind].size, options.exact);
    if (!place) return null;
    const e: Enemy = kind === 'militia'
      ? new Militia(this.ctx, this, kind, this.nextId++, place, yaw, options.squad)
      : new (CLASSES[kind] as typeof Possessed)(this.ctx, this, kind, this.nextId++, place, yaw);
    if (!e.body.fits(place) && (options.exact || !e.body.unstick())) return null;
    if (!options.hunting) e.stand(options.roams);
    else e.hunt();
    if (e instanceof Possessed) {
      e.routes = options.routes;
      if (options.dormant) e.sleepUntilDusk(options.emergeAt);
      else if (options.callTo) e.answer(options.callTo);
      else if (options.emergeAt) e.emerge(options.emergeAt);
    }
    this.list.push(e);
    this.ctx.actors.push(e);
    return e;
  }

  /** The place itself, or one close by if another enemy stands there. */
  private freeSpot(at: Vec3, size: BodySize, exact = false): Vec3 | null {
    const { nav } = this.ways[size];
    const { halfWidth, height } = SIZES[size];
    const p = v3();
    for (let i = 0; i < (exact ? 1 : 9); i++) {
      p.x = at.x;
      p.y = at.y;
      p.z = at.z;
      if (i > 0) {
        p.x += Math.cos((i * Math.PI) / 4) * halfWidth * 3;
        p.z += Math.sin((i * Math.PI) / 4) * halfWidth * 3;
        const node = nav.nodeAt(p);
        if (node >= 0) nav.position(node, p);
      }
      if (!this.list.some((o) => o.alive && Math.abs(o.pos.y - p.y) < height && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < halfWidth + o.radius)) return p;
    }
    return null;
  }

  update(dt: number) {
    const { list, ctx } = this;
    this.followPlayer();
    this.ways.man.points.update();
    this.ways.giant.points.update();
    this.ways.man.near.update();
    this.ways.giant.near.update();
    for (const n of ctx.noises) for (const e of list) e.hear(n);
    this.crowd(dt);
    let dead = 0;
    for (const e of list) {
      if (!this.sleeps(e)) e.update(dt);
      if (!e.alive) dead++;
    }
    this.slots.grant();
    this.orbs.update(dt);
    while (dead-- > CROWD.corpses) this.removeOldest();
  }

  /** Has nothing to do, and nobody could tell. Noises still reach it, and whoever goes to look is awake again. */
  private sleeps(e: Enemy): boolean {
    if (!e.rests) return e.asleep = false;
    const { pos } = this.ctx.player, x = e.pos.x - pos.x, z = e.pos.z - pos.z, far = CROWD.sleep + (e.asleep ? 0 : CROWD.drowsy);
    return e.asleep = x * x + z * z > far * far;
  }

  private followPlayer() {
    const { player, time } = this.ctx;
    // In the air the player's goal stays where they jumped from, for a moment.
    const moved = Math.hypot(player.pos.x - this.goal.x, player.pos.y - this.goal.y, player.pos.z - this.goal.z) > 0.2;
    if (this.list.length && moved && (player.grounded || time - this.goalAt > 0.5)) {
      this.goalAt = time;
      this.goal.x = player.pos.x;
      this.goal.y = player.pos.y;
      this.goal.z = player.pos.z;
      this.ways.man.field.setGoal(player.pos);
      this.ways.giant.field.setGoal(player.pos);
    }
    this.ways.man.field.update();
    // Its work waits until somebody needs it.
    if (this.list.some((e) => e.alive && e.def.size === 'giant')) this.ways.giant.field.update();
  }

  /** Neighbours keep apart, and those behind walk around those in front. */
  private crowd(dt: number) {
    const { list, grid, close: around, ctx: { player } } = this;
    around.length = 0;
    for (const e of list) {
      e.spreadX = e.spreadZ = e.pressX = e.pressZ = e.detour = e.around = 0;
      const x = e.pos.x - player.pos.x, z = e.pos.z - player.pos.z;
      const close = e.standing && !e.rival && x * x + z * z < CROWD.close * CROWD.close && Math.abs(e.pos.y - player.pos.y) < e.height;
      e.bearing = close ? Math.atan2(x, z) : NaN;
      if (close) around.push(e);
    }
    for (let i = 0; i < around.length; i++) {
      for (let j = i + 1; j < around.length; j++) {
        // Around the player, left is where the bearing gets smaller.
        const a = around[i], b = around[j], apart = wrapAngle(a.bearing - b.bearing);
        if (Math.abs(apart) >= CROWD.share) continue;
        const w = (apart < 0 ? 1 : -1) * (1 - Math.abs(apart) / CROWD.share);
        a.around += w;
        b.around -= w;
      }
    }
    grid.fill(list);
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.standing) continue;
      for (let k = 0, n = grid.after(i, CROWD.queue); k < n; k++) {
        const b = list[grid.found[k]];
        if (!b.standing) continue;
        let x = a.pos.x - b.pos.x, z = a.pos.z - b.pos.z;
        const d2 = x * x + z * z;
        if (Math.abs(a.pos.y - b.pos.y) > Math.max(a.height, b.height)) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-3) {
          // In the same spot: any direction will do, as long as it is always the same.
          x = Math.cos(a.id);
          z = Math.sin(a.id);
          d = 1;
        }
        x /= d;
        z /= d;
        if (d2 < CROWD.space * CROWD.space) {
          const w = 1 - Math.sqrt(d2) / CROWD.space;
          a.spreadX += x * w;
          a.spreadZ += z * w;
          b.spreadX -= x * w;
          b.spreadZ -= z * w;
        }
        const room = a.radius + b.radius + BODY.apart;
        if (d2 < room * room) {
          const push = Math.min(BODY.apartSpeed, (room - Math.sqrt(d2)) / dt / 2);
          a.pressX += x * push;
          a.pressZ += z * push;
          b.pressX -= x * push;
          b.pressZ -= z * push;
        }
        // Only the one further from its target gives way.
        if (a.dist > b.dist) giveWay(a, -x * d, -z * d);
        else giveWay(b, x * d, z * d);
      }
    }
  }

  mayGroan(): boolean {
    if (this.ctx.time < this.groanAt) return false;
    this.groanAt = this.ctx.time + CROWD.groanGap;
    return true;
  }

  mayStep(): boolean {
    if (this.ctx.time < this.stepAt) return false;
    this.stepAt = this.ctx.time + CROWD.stepGap;
    return true;
  }

  /** A ride leaves: its pursuers are left behind, and the bodies on it are gone. */
  ashore(ride: { readonly beside: Vec3; holds(p: Vec3): boolean }) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (!ride.holds(e.state === 'climb' ? e.guide.step.to : e.pos)) continue;
      if (e.alive) e.leftBehind(this.freeSpot(ride.beside, e.def.size) ?? ride.beside);
      else this.remove(e);
    }
  }

  private removeOldest() {
    let oldest: Enemy | null = null;
    for (const e of this.list) if (!e.alive && (!oldest || e.diedAt < oldest.diedAt)) oldest = e;
    if (oldest) this.remove(oldest);
  }

  private remove(e: Enemy) {
    this.list.splice(this.list.indexOf(e), 1);
    // ctx.actors is shared with the practice targets.
    const i = this.ctx.actors.indexOf(e);
    if (i >= 0) this.ctx.actors.splice(i, 1);
  }

  clear() {
    while (this.list.length) this.remove(this.list[this.list.length - 1]);
    this.slots.clear();
    this.orbs.clear();
    this.groanAt = this.stepAt = this.goalAt = 0;
    this.goal.x = Infinity;
  }
}

/** Somebody `x`, `z` away: if they stand in the way, pass on the other side. */
function giveWay(e: Enemy, x: number, z: number) {
  const ahead = x * e.guide.dirX + z * e.guide.dirZ;
  // Positive when they are to the left.
  const left = x * e.guide.dirZ - z * e.guide.dirX;
  if (ahead > 0 && Math.abs(left) < CROWD.queueWidth) e.detour = left > 0 ? -1 : 1;
}
