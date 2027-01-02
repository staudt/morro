import { CABIN, cabinBlocks, CABLEWAY as C, PAINTS } from '../data/cableway';
import { copy3, v3, type Vec3 } from '../core/math';
import { rideTime, travelled, type Route } from '../world/cableway';
import { compileMap } from '../world/compile';
import { CollisionWorld, type Mover } from '../world/trace';
import type { Sim } from './sim';

/** How far beyond a cabin's walls, and below its floor, somebody in the air still counts as inside. */
const EDGE = 0.4, UNDER = 0.3;

export interface Cabin extends Mover {
  readonly track: 1 | -1;
  /** Its floor, now and a step ago. */
  readonly pos: Vec3;
  readonly prev: Vec3;
  readonly vel: Vec3;
  /** Metres from the first station. */
  at: number;
}

/**
 * Two cabins that run back and forth on one line, always at opposite ends of it, so they pass each other in the middle.
 *
 * Whoever is in a cabin moves in its frame: the cabin carries them, and their velocity is what they do inside it. Its speed is added
 * when they leave, so jumping out keeps the momentum, and taken off when they get in.
 */
export class CableCars {
  readonly cabins: Cabin[];
  /** The cabin the player is in or on, -1 if none. */
  rider = -1;
  /** Seconds a trip takes, and seconds since both cabins arrived at the ends where they start. */
  readonly ride: number;
  private clock = 0;
  private hum = 0;

  constructor(private readonly sim: Sim, readonly route: Route) {
    this.ride = rideTime(route.length);
    this.cabins = ([1, -1] as const).map((track, i) => {
      const { solids } = compileMap({ blocks: [{ shape: 'prefab', name: 'cabin', at: [0, 0, 0], yaw: (route.yaw * 180) / Math.PI }], prefabs: { cabin: cabinBlocks(track, PAINTS[i]) }, entities: [] });
      return { track, shape: new CollisionWorld(solids), pos: v3(), prev: v3(), vel: v3(), at: 0 };
    });
    sim.world.movers.push(...this.cabins);
    this.restart();
  }

  restart() {
    this.clock = this.hum = 0;
    this.rider = -1;
    this.place();
    for (const c of this.cabins) {
      Object.assign(c.prev, c.pos);
      c.vel.x = c.vel.y = c.vel.z = 0;
    }
  }

  /** Seconds until the doors leave the station, 0 while running. */
  get waiting() { return Math.max(0, C.wait - (this.clock % (C.wait + this.ride))); }

  private place() {
    const { route, clock, ride } = this, trip = C.wait + ride, t = clock % (2 * trip);
    const gone = travelled(route.length, (t % trip) - C.wait), first = t < trip ? gone : route.length - gone;
    this.cabins[0].at = first;
    this.cabins[1].at = route.length - first;
    for (const c of this.cabins) route.floor(c.at, c.track, c.pos);
  }

  /** Before the player moves: runs the cabins and takes along who is in them. */
  move(dt: number) {
    const before = this.waiting, was = this.cabins[0].at;
    this.clock += dt;
    for (const c of this.cabins) Object.assign(c.prev, c.pos);
    this.place();
    for (const { pos, prev, vel } of this.cabins) {
      vel.x = (pos.x - prev.x) / dt;
      vel.y = (pos.y - prev.y) / dt;
      vel.z = (pos.z - prev.z) / dt;
    }
    const { player } = this.sim;
    // Respawned somewhere else in the meantime.
    if (this.rider >= 0 && !this.around(this.cabins[this.rider], player.pos, 2)) this.rider = -1;
    const c = this.cabins[this.rider];
    if (c) player.carry(c.pos.x - c.prev.x, c.pos.y - c.prev.y, c.pos.z - c.prev.z);
    this.sounds(dt, before, was);
  }

  /** After the player moved: are they in a cabin now? */
  settle() {
    const { player: p } = this.sim, { cabins, rider } = this;
    const c = cabins[rider];
    // The ride is part of what they moved this step, for whoever draws it.
    if (c) p.prevPos.set(p.prevPos.x + c.prev.x - c.pos.x, p.prevPos.y + c.prev.y - c.pos.y, p.prevPos.z + c.prev.z - c.pos.z);
    // Docked rides are movers too, after the cabins.
    let next = p.on < cabins.length ? p.on : -1;
    if (!p.grounded && p.state !== 'mantle') {
      next = c && this.around(c, p.pos, 0) ? rider : cabins.findIndex((k) => this.around(k, p.pos, 0));
    }
    if (next === rider) return;
    for (const [k, sign] of [[c, 1], [cabins[next], -1]] as const) {
      if (!k) continue;
      p.vel.x += k.vel.x * sign;
      p.vel.z += k.vel.z * sign;
      // On the ground height follows the ground.
      if (!p.grounded) p.vel.y += k.vel.y * sign;
    }
    this.rider = next;
  }

  /** Is somebody's feet within a cabin, from its floor up to the cable? */
  private around(c: Cabin, p: Vec3, more: number): boolean {
    const { dirX, dirZ } = this.route, x = p.x - c.pos.x, y = p.y - c.pos.y, z = p.z - c.pos.z;
    return Math.abs(x * dirX + z * dirZ) < CABIN.z + EDGE + more && Math.abs(z * dirX - x * dirZ) < CABIN.x + EDGE + more && y > -UNDER - more && y < C.hang + more;
  }

  private sounds(dt: number, before: number, was: number) {
    const now = this.waiting, { sim, route } = this;
    const each = (name: 'cable_bell' | 'cable_run' | 'cable_wheels', volume: number, i: number) => {
      const { pos } = this.cabins[i];
      // For the passenger it is all around. For others it comes from up on the cable.
      if (i === this.rider) sim.emit({ type: 'sound', name, volume: volume * C.inside });
      else sim.emit({ type: 'sound', name, volume, pos: { ...copy3(pos), y: pos.y + C.hang } });
    };
    if (before > C.bell && now <= C.bell) this.cabins.forEach((_, i) => each('cable_bell', 1, i));
    if (now > 0) return;
    this.hum -= dt;
    if (this.hum <= 0) {
      this.hum = C.hum;
      const { vel } = this.cabins[0], fast = Math.hypot(vel.x, vel.y, vel.z) / C.speed;
      this.cabins.forEach((_, i) => each('cable_run', 0.3 + 0.7 * Math.min(1, fast), i));
    }
    const { length } = route, is = this.cabins[0].at;
    for (const { at } of route.pylons) {
      if ((was - at) * (is - at) < 0) each('cable_wheels', 1, 0);
      if ((length - was - at) * (length - is - at) < 0) each('cable_wheels', 1, 1);
    }
  }
}
