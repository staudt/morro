import { wrapAngle, type Vec3 } from '../core/math';
import { INVENTORY } from '../data/items';
import { CONTAINERS, type ContainerKind, type LootId } from '../data/loot';
import { RAID } from '../data/raid';
import type { MapEntity, V3 } from '../world/mapFormat';
import { newItem, type Item } from './inventory';
import type { Sim } from './sim';
import { Dock, type Way } from './dock';
import { Nest } from './nest';
import { Station } from './station';
import { Summons } from './summons';

export interface Container {
  readonly kind: ContainerKind;
  /** Middle of its footprint, on the floor. */
  readonly pos: Vec3;
  /** Which way its front faces. */
  readonly yaw: number;
  readonly items: (Item | null)[];
  /** Something for the player's own needs is in there as well, decided when it is opened. */
  supplies: boolean;
  /** The player has searched it, so it opens at once. */
  opened: boolean;
  /** Nothing is left in it. */
  readonly searched: boolean;
}

/** Takes everything out, as Scavengers do. */
export function emptyOut(c: Container): Item[] {
  const all = c.items.filter((it) => it !== null);
  c.items.fill(null);
  c.supplies = false;
  return all;
}

export interface Exit {
  readonly name: string;
  readonly pos: Vec3;
  readonly size: V3;
  readonly signal: 'fireworks' | 'platform';
  readonly boat?: Vec3;
  readonly train?: Vec3;
  /** What can be stood on while the boat or train is here. */
  readonly dock?: Dock;
  /** The last rescue left here without the player. */
  gone: boolean;
  missedAt: number;
  readyAt: number;
}

/** One trip into a district: searching, the alarm and the way out. Off on maps without an exit. */
export class Raid {
  /** 'out': got away. A dead player leaves it 'on'. */
  state: 'off' | 'on' | 'out' | 'expired' = 'off';
  readonly containers: Container[] = [];
  readonly exits: Exit[] = [];
  private readonly landings: Exit[] = [];
  landing?: Exit;
  /** The exit whose ride the player is on, and for how many seconds without a break. */
  on: Exit | null = null;
  held = 0;
  /** It has left with the player, this many seconds ago. */
  aboard = false;
  passage = 0;
  private readonly nests: Nest[] = [];
  private readonly summons = new Summons(this.nests);

  streetsNear(at: Vec3) {
    let best = Infinity, routes: Vec3[] | undefined;
    for (const nest of this.nests) {
      const d = (nest.at.x - at.x) ** 2 + (nest.at.z - at.z) ** 2;
      if (d < best) {
        best = d;
        routes = nest.routes;
      }
    }
    return routes;
  }
  readonly station?: Station;
  /** Seconds since the raid began. */
  time = 0;
  contract = false;
  logRecovered = false;
  /** The container within reach that still holds something, and how far the search is, 0..1. */
  near: Container | null = null;
  searching = 0;
  /** The exit the player stands in, the one that has been called, and the seconds until arrival or departure. */
  at: Exit | null = null;
  called: Exit | null = null;
  left = 0;
  /** 0..1. */
  alarm = 0;
  /** How many groups the alarm has brought. */
  raised = 0;
  private noiseIn = 0;
  boarding = false;

  finalRescue = false;
  private finalArrived = false;

  get phase() {
    const { clock } = RAID;
    return this.finalRescue ? 'final' : this.time >= clock.night ? 'night' : this.time >= clock.dusk ? 'dusk' : 'day';
  }

  isCalled(exit: Exit) { return this.state === 'on' && ((this.finalRescue && !exit.gone) || this.called === exit); }
  isBoarding(exit: Exit) { return this.isCalled(exit) && (this.finalArrived || (this.called === exit && this.boarding)); }
  arrivalIn(exit: Exit) {
    if (this.isBoarding(exit)) return 0;
    return this.called === exit ? this.left : Math.max(0, RAID.clock.departure - RAID.exit.board - this.time);
  }
  /** Seconds since casting off, including empty vehicles after a miss. */
  outbound(exit: Exit) {
    if (this.aboard && this.on === exit) return this.passage;
    return this.isCalled(exit) ? 0 : this.time - exit.missedAt;
  }

  private extract() {
    this.state = 'out';
    this.sim.emit({ type: 'raid', state: 'out' });
  }

  ride(dt: number) {
    this.time = Math.min(RAID.clock.departure, this.time + dt);
    if (!this.sim.health.alive) return;
    this.passage += dt;
    if (this.passage >= RAID.transport.ride) this.extract();
  }

  /** Is the player within reach of a place on this exit's ride? Without a vehicle the exit itself counts. */
  private isOn(exit: Exit) {
    return this.isBoarding(exit) && (exit.dock ? exit.dock.holds(this.sim.player.pos) : this.at === exit);
  }

  /** See `SimContext`. */
  way(from: Vec3, out: Vec3): Way | null {
    const dock = this.on?.dock;
    if (!dock) return null;
    const way = dock.way(from, this.sim.player.pos, out);
    return way === 'climb' && !dock.holds(from) && this.crowded(dock) ? null : way;
  }

  private crowded(dock: Dock) {
    let n = 0;
    for (const e of this.sim.enemies.list) if (e.alive && dock.holds(e.state === 'climb' ? e.guide.step.to : e.pos)) n++;
    return n >= RAID.boat.boarders;
  }

  /** Whoever stays on board for the countdown leaves with it. Whoever steps off has missed it. */
  private stay(dt: number) {
    const { sim } = this;
    if (this.on) {
      if (!this.isOn(this.on)) return this.leave(this.on);
    } else {
      // Landing on it counts, flying past doesn't.
      if (!sim.player.grounded) return;
      for (const exit of this.exits) if (this.isOn(exit)) this.on = exit;
      if (!this.on) return;
    }
    this.held += dt;
    if (this.held < RAID.transport.countdown) return;
    sim.inventory.close();
    if (!this.on.dock) return this.extract();
    sim.enemies.ashore(this.on.dock);
    this.aboard = true;
    this.passage = 0;
  }

  /** The ride goes without the player. */
  private leave(exit: Exit) {
    this.on = null;
    this.held = 0;
    exit.missedAt = this.time;
    exit.readyAt = this.time + (exit.dock ? RAID.transport.cooldown : RAID.exit.cooldown);
    exit.gone = this.finalRescue;
    if (this.called === exit) {
      this.called = null;
      this.boarding = false;
      this.left = 0;
    }
    if (exit.dock) this.sim.enemies.ashore(exit.dock);
    exit.dock?.close(this.sim.player);
    this.sim.emit({ type: 'raid', state: 'missed' });
  }

  constructor(private readonly sim: Sim, entities: readonly MapEntity[]) {
    for (const e of entities) {
      if (e.type === 'nest') this.nests.push(new Nest(e, this.nests.length));
      if (e.type === 'station') this.station = new Station(e);
      if (e.type === 'container') {
        this.containers.push({
          kind: e.kind, pos: { x: e.at[0], y: e.at[1], z: e.at[2] }, yaw: ((e.yaw ?? 0) * Math.PI) / 180, items: Array(INVENTORY.box).fill(null), supplies: false, opened: false,
          get searched() { return !this.supplies && this.items.every((it: Item | null) => !it); },
        });
      }
      if (e.type === 'extraction') {
        const boat = e.boat && { x: e.boat[0], y: e.boat[1], z: e.boat[2] };
        const train = e.train && { x: e.train[0], y: e.train[1], z: e.train[2] };
        const stops = boat ? this.landings : this.exits;
        stops.push({ name: e.name, pos: { x: e.at[0], y: e.at[1], z: e.at[2] }, size: e.size,
          signal: e.signal ?? 'fireworks', boat, train, dock: boat || train ? new Dock(sim.world, e.name, { x: e.at[0], y: e.at[1], z: e.at[2] }, boat, train) : undefined,
          gone: false, readyAt: 0, missedAt: -Infinity });
      }
    }
  }

  /** A fresh raid with new finds. */
  restart() {
    for (const exit of this.exits) exit.dock?.close();
    if (this.landing) this.exits.pop();
    if (this.landings.length) {
      this.landing = this.landings[this.sim.rng.int(0, this.landings.length - 1)];
      this.exits.push(this.landing);
    }
    this.on = null;
    this.aboard = false;
    this.passage = this.held = 0;
    this.state = this.exits.length ? 'on' : 'off';
    this.contract = this.logRecovered = false;
    this.time = this.searching = this.left = this.alarm = this.raised = 0;
    this.boarding = this.finalRescue = this.finalArrived = false;
    for (const exit of this.exits) {
      exit.gone = false;
      exit.readyAt = 0;
      exit.missedAt = -Infinity;
    }
    for (const nest of this.nests) nest.reset();
    this.summons.reset();
    this.near = this.at = this.called = null;
    const { rng } = this.sim;
    for (const c of this.containers) {
      const def = CONTAINERS[c.kind];
      c.opened = false;
      c.supplies = rng.chance(def.supplies);
      c.items.fill(null);
      const odds = Object.entries(def.odds) as [LootId, number][];
      const total = odds.reduce((sum, [, w]) => sum + w, 0);
      for (let i = rng.int(def.finds[0], def.finds[1]) - 1; i >= 0; i--) {
        let roll = rng.next() * total;
        c.items[i] = newItem((odds.find(([, w]) => (roll -= w) < 0) ?? odds[0])[0]);
      }
    }
  }

  advancePickup(dt: number) {
    if (this.state !== 'on') return;
    if (!this.sim.playerAlive) {
      this.near = this.at = this.on = null;
      this.searching = this.held = 0;
      return;
    }
    const { clock } = RAID;
    const before = this.time;
    if (this.finalRescue) RAID.debug.speed = 1;
    this.time += dt * RAID.debug.speed;
    if (RAID.debug.speed > 1 && this.time >= clock.finalCall) {
      this.time = clock.finalCall;
      RAID.debug.speed = 1;
    }
    if (before < clock.dusk && this.time >= clock.dusk) {
      this.sim.emit({ type: 'raid', state: 'dusk' });
      this.sim.emit({ type: 'sound', name: 'cable_bell' });
    }
    if (this.time >= clock.departure) this.time = clock.departure;
    // The last ride doesn't leave under the feet of somebody who got on in time.
    if (this.time >= clock.departure && !this.on) {
      this.state = 'expired';
      this.sim.inventory.close();
      this.sim.emit({ type: 'raid', state: 'expired' });
      return;
    }
    this.locateExit();
    this.schedule(dt);
    this.stay(dt);
  }

  /** Brings the rides here and sends them away again. */
  private schedule(dt: number) {
    const { clock } = RAID;
    if (!this.finalRescue && this.time >= clock.finalCall) {
      this.finalRescue = true;
      this.sim.emit({ type: 'raid', state: 'final' });
      // The last call must be heard even when the closest stop is across town.
      this.sim.emit({ type: 'sound', name: 'cable_bell' });
      for (const exit of this.exits) {
        exit.readyAt = 0;
        if (exit !== this.called) this.signal(exit);
      }
    }
    if (!this.finalArrived && this.time >= clock.departure - RAID.exit.board) {
      this.finalArrived = true;
      for (const exit of this.exits) exit.dock?.open();
    }
    if (!this.called) return;
    // Keep a ride that was already here instead of sending a duplicate.
    if (this.finalRescue && this.boarding) {
      this.left = clock.departure - this.time;
      return;
    }
    // Nobody is left behind while they are getting on.
    if (this.boarding && this.isOn(this.called)) return;
    const answered = this.boarding || this.left <= RAID.exit.travel;
    this.left -= dt;
    if (!answered && this.left <= RAID.exit.travel) this.sim.emit({ type: 'raid', state: 'coming' });
    if (this.left > 0) return;
    if (!this.boarding) {
      this.boarding = true;
      this.left += this.called.dock ? RAID.transport.wait : RAID.exit.board;
      this.called.dock?.open();
      this.sim.emit({ type: 'raid', state: 'arrived' });
    } else this.leave(this.called);
  }

  update(dt: number) {
    const { sim, at } = this;
    if (this.state !== 'on' || !sim.playerAlive) return;
    this.search(dt);
    if (at && !this.near && !sim.inventory.usedKey && !sim.inventory.open && sim.pressed('use')) {
      if (!this.finalRescue && !this.called && this.time >= at.readyAt) {
        this.called = at;
        this.left = RAID.exit.time;
        this.signal(at);
        sim.emit({ type: 'raid', state: 'called' });
      }
    }
    this.station?.update(sim, this.time);
    this.summons.update(sim, this.time, this.aboard ? null : this.called ?? (this.finalRescue ? this.closest() : null));
    if (!this.nests.length && !this.station) this.listen(dt);
    else if (this.time >= RAID.clock.night) {
      for (const nest of this.nests) nest.update(sim, this.time);
    }
  }

  /** At the last call every stop gets a ride, so they come to the one the player can reach first. */
  private closest(): Exit {
    const { pos } = this.sim.player;
    let best = this.exits[0], near = Infinity;
    for (const exit of this.exits) {
      const d = (exit.pos.x - pos.x) ** 2 + (exit.pos.z - pos.z) ** 2;
      if (d >= near) continue;
      near = d;
      best = exit;
    }
    return best;
  }

  private signal(exit: Exit) {
    this.sim.lure(exit.pos, RAID.exit.noise);
    // Fireworks bring their own sounds, see render/fireworks.ts.
    if (exit.signal === 'platform') this.sim.emit({ type: 'sound', name: 'cable_bell', pos: exit.pos });
  }

  private search(dt: number) {
    const { sim } = this;
    const { player, input } = sim;
    const S = RAID.search;
    // Something on the ground comes first, unless there is no room for it.
    if (sim.inventory.usedKey || (sim.inventory.target && sim.inventory.fits)) {
      this.near = null;
      this.searching = 0;
      return;
    }
    let near: Container | null = null, best = S.reach;
    for (const c of this.containers) {
      const x = c.pos.x - player.pos.x, z = c.pos.z - player.pos.z;
      const dist = Math.hypot(x, z);
      if (dist > best || Math.abs(c.pos.y - player.pos.y) > S.height || (c.searched && !this.hasLog(c))) continue;
      // Only from the front, which also rules out the other side of the wall behind it.
      if (x * Math.sin(c.yaw) + z * Math.cos(c.yaw) <= 0) continue;
      if (Math.abs(wrapAngle(Math.atan2(-x, -z) - player.yaw)) > S.look) continue;
      best = dist;
      near = c;
    }
    if (near !== this.near || !input.use || input.fire) this.searching = this.noiseIn = 0;
    this.near = near;
    if (near?.opened && sim.pressed('use')) return this.openUp(near);
    if (!near || near.opened || !input.use || input.fire) return;
    const def = CONTAINERS[near.kind];
    if ((this.noiseIn -= dt) <= 0) {
      this.noiseIn += S.every;
      sim.noise(near.pos, def.noise, true);
      sim.emit({ type: 'sound', name: 'search', pitch: near.kind === 'safe' ? 0.7 : 1 });
    }
    this.searching += dt / def.time;
    if (this.searching < 1) return;
    this.searching = 0;
    this.openUp(near);
  }

  hasLog(c: Container) {
    return this.contract && !this.logRecovered && this.time >= RAID.clock.dusk && c.kind === 'vault';
  }

  /** Shows what is inside. Supplies are chosen now, by what the player lacks. */
  private openUp(c: Container) {
    if (this.hasLog(c)) {
      this.logRecovered = true;
      this.sim.emit({ type: 'raid', state: 'recovered' });
      this.sim.emit({ type: 'sound', name: 'loot' });
      if (c.searched) return;
    }
    if (c.supplies) {
      c.supplies = false;
      c.items[c.items.indexOf(null)] = this.sim.pickups.roll();
    }
    c.opened = true;
    this.near = null;
    this.sim.inventory.look(c);
  }

  private locateExit() {
    const { sim } = this;
    const { pos } = sim.player;
    this.at = null;
    for (const e of this.exits) {
      const [w, h, d] = e.size;
      if (Math.abs(pos.x - e.pos.x) < w / 2 && Math.abs(pos.z - e.pos.z) < d / 2 && pos.y > e.pos.y - 0.5 && pos.y < e.pos.y + h) this.at = e;
    }
  }

  private listen(dt: number) {
    const A = RAID.alarm, { loudness } = this.sim;
    this.alarm = Math.max(0, this.alarm + (loudness >= A.from ? (loudness / 100) * A.rise : -A.fall) * dt);
    if (this.alarm < 1) return;
    this.alarm = A.after;
    this.send(A.squads[Math.min(this.raised, A.squads.length - 1)]);
    this.raised++;
    this.sim.emit({ type: 'raid', state: 'alarm' });
    this.sim.emit({ type: 'sound', name: 'alarm' });
  }

  private send(kinds: EnemyKindList) {
    if (this.sim.enemies.alive < RAID.alarm.most) this.sim.arena.squad(kinds);
  }
}

type EnemyKindList = Parameters<Sim['arena']['squad']>[0];
