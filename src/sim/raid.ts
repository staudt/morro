import { wrapAngle, type Vec3 } from '../core/math';
import { CONTAINERS, LOOT, type ContainerKind, type LootId } from '../data/loot';
import { RAID } from '../data/raid';
import type { MapEntity, V3 } from '../world/mapFormat';
import type { Sim } from './sim';

export interface Container {
  readonly kind: ContainerKind;
  /** Middle of its footprint, on the floor. */
  readonly pos: Vec3;
  /** Which way its front faces. */
  readonly yaw: number;
  readonly finds: LootId[];
  supplies: boolean;
  searched: boolean;
}

export interface Exit {
  readonly name: string;
  readonly pos: Vec3;
  readonly size: V3;
}

/** One trip into a district: searching, the backpack, the alarm and the way out. Off on maps without an exit. */
export class Raid {
  /** 'out': got away. A dead player leaves it 'on'. */
  state: 'off' | 'on' | 'out' = 'off';
  readonly containers: Container[] = [];
  readonly exits: Exit[] = [];
  readonly backpack: LootId[] = [];
  /** Seconds since the raid began. */
  time = 0;
  /** The container within reach that can still be searched, and how far the search is, 0..1. */
  near: Container | null = null;
  searching = 0;
  /** The exit the player stands in, the one that has been called, and the seconds until it opens. */
  at: Exit | null = null;
  called: Exit | null = null;
  left = 0;
  /** 0..1. */
  alarm = 0;
  /** How many groups the alarm has brought. */
  raised = 0;
  private noiseIn = 0;
  private hornIn = 0;
  private sent = 0;

  constructor(private readonly sim: Sim, entities: readonly MapEntity[]) {
    for (const e of entities) {
      if (e.type === 'container') {
        this.containers.push({
          kind: e.kind, pos: { x: e.at[0], y: e.at[1], z: e.at[2] }, yaw: ((e.yaw ?? 0) * Math.PI) / 180, finds: [], supplies: false, searched: false,
        });
      }
      if (e.type === 'extraction') this.exits.push({ name: e.name, pos: { x: e.at[0], y: e.at[1], z: e.at[2] }, size: e.size });
    }
  }

  /** What the backpack is worth. */
  get worth() {
    let sum = 0;
    for (const id of this.backpack) sum += LOOT[id].value;
    return sum;
  }

  /** A fresh raid with new finds. */
  restart() {
    this.state = this.exits.length ? 'on' : 'off';
    this.backpack.length = 0;
    this.time = this.searching = this.left = this.alarm = this.raised = this.sent = 0;
    this.near = this.at = this.called = null;
    const { rng } = this.sim;
    for (const c of this.containers) {
      const def = CONTAINERS[c.kind];
      c.searched = false;
      c.supplies = rng.chance(def.supplies);
      c.finds.length = 0;
      const odds = Object.entries(def.odds) as [LootId, number][];
      const total = odds.reduce((sum, [, w]) => sum + w, 0);
      for (let n = rng.int(def.finds[0], def.finds[1]); n > 0; n--) {
        let roll = rng.next() * total;
        c.finds.push((odds.find(([, w]) => (roll -= w) < 0) ?? odds[0])[0]);
      }
    }
  }

  update(dt: number) {
    if (this.state !== 'on') return;
    if (!this.sim.playerAlive) {
      this.near = this.at = null;
      this.searching = 0;
      return;
    }
    this.time += dt;
    this.search(dt);
    this.leave(dt);
    this.listen(dt);
  }

  private search(dt: number) {
    const { sim } = this;
    const { player, input } = sim;
    const S = RAID.search;
    let near: Container | null = null, best = S.reach;
    for (const c of this.containers) {
      if (c.searched) continue;
      const x = c.pos.x - player.pos.x, z = c.pos.z - player.pos.z;
      const dist = Math.hypot(x, z);
      if (dist > best || Math.abs(c.pos.y - player.pos.y) > S.height) continue;
      // Only from the front, which also rules out the other side of the wall behind it.
      if (x * Math.sin(c.yaw) + z * Math.cos(c.yaw) <= 0) continue;
      if (Math.abs(wrapAngle(Math.atan2(-x, -z) - player.yaw)) > S.look) continue;
      best = dist;
      near = c;
    }
    if (near !== this.near || !input.use || input.fire) this.searching = this.noiseIn = 0;
    this.near = near;
    if (!near || !input.use || input.fire) return;
    const def = CONTAINERS[near.kind];
    if ((this.noiseIn -= dt) <= 0) {
      this.noiseIn += S.every;
      sim.noise(near.pos, def.noise, true);
      sim.emit({ type: 'sound', name: 'search', pitch: near.kind === 'safe' ? 0.7 : 1 });
    }
    this.searching += dt / def.time;
    if (this.searching < 1) return;
    this.searching = 0;
    near.searched = true;
    this.near = null;
    for (const id of near.finds) this.take(id);
    if (near.supplies) {
      const { x, y, z } = near.pos;
      sim.pickups.leave({ x: x - Math.sin(near.yaw) * 0.8, y: y + 0.9, z: z - Math.cos(near.yaw) * 0.8 });
    }
  }

  /** Into the backpack. When it is full the cheapest thing stays behind, which may be the new one. */
  take(id: LootId) {
    const { backpack, sim } = this;
    let left: LootId | null = null;
    backpack.push(id);
    if (backpack.length > RAID.slots) {
      let worst = backpack.length - 1;
      for (let i = 0; i < backpack.length; i++) if (LOOT[backpack[i]].value < LOOT[backpack[worst]].value) worst = i;
      left = backpack.splice(worst, 1)[0];
    }
    sim.emit({ type: 'loot', item: id, left });
    if (left !== id) sim.emit({ type: 'sound', name: 'loot' });
  }

  private leave(dt: number) {
    const { sim } = this;
    const { pos } = sim.player;
    const E = RAID.exit;
    this.at = null;
    for (const e of this.exits) {
      const [w, h, d] = e.size;
      if (Math.abs(pos.x - e.pos.x) < w / 2 && Math.abs(pos.z - e.pos.z) < d / 2 && pos.y > e.pos.y - 0.5 && pos.y < e.pos.y + h) this.at = e;
    }
    if (this.at && this.at !== this.called && !this.near && sim.pressed('use')) {
      this.called = this.at;
      this.left = E.time;
      this.hornIn = this.sent = 0;
      sim.emit({ type: 'raid', state: 'called' });
    }
    if (!this.called) return;
    if (this.at !== this.called) {
      this.left += dt;
      if (this.left >= E.time) {
        this.called = null;
        sim.emit({ type: 'raid', state: 'missed' });
      }
      return;
    }
    if ((this.hornIn -= dt) <= 0) {
      this.hornIn += E.every;
      sim.noise(this.called.pos, E.noise, true);
      sim.emit({ type: 'sound', name: 'horn', pos: { x: this.called.pos.x, y: this.called.pos.y + 1.5, z: this.called.pos.z } });
    }
    this.left -= dt;
    while (this.sent < E.squads.length && this.left <= E.squads[this.sent].left * E.time) this.send(E.squads[this.sent++].kinds);
    if (this.left > 0) return;
    this.state = 'out';
    sim.emit({ type: 'raid', state: 'out' });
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
