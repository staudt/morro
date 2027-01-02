import type { WeaponId } from '../core/events';
import { copy3, lerp, type Vec3 } from '../core/math';
import type { EnemyKind } from '../data/enemies';
import { HEALTH } from '../data/health';
import { INVENTORY, isAuto } from '../data/items';
import { AMMO, DROP_DROUGHT, DROP_NEED, DROPS, PICKUP_KINDS, PICKUPS, type AmmoKind, type PickupKind } from '../data/pickups';
import { WEAPONS } from '../data/weapons';
import { newHit } from '../world/trace';
import { newItem, type Item } from './inventory';
import type { Sim } from './sim';

export interface Pickup {
  readonly id: number;
  item: Item;
  /** On the floor. */
  readonly pos: Vec3;
  /** Where it popped out, for the little arc to the floor. */
  readonly from: Vec3;
  age: number;
  /** Placed in the map: comes back after a while. */
  readonly placed: boolean;
  /** Lies there until somebody takes it. */
  readonly stays: boolean;
  /** Seconds until a collected one is back: never, in a raid. 0: it is there. */
  away: number;
}

/** Things lying on the ground. Money, ammo and armour are collected by walking over them, the inventory takes the rest. */
export class Pickups {
  readonly items: Pickup[] = [];
  private nextId = 1;
  private drought = 0;
  private readonly hit = newHit();

  constructor(private readonly sim: Sim) {}

  /** `from`: where it pops out, when it doesn't fall straight down. */
  add(item: Item, at: Vec3, placed = false, from: Vec3 = at) {
    const h = this.sim.world.ray({ x: at.x, y: at.y + 0.1, z: at.z }, { x: at.x, y: at.y - 30, z: at.z }, this.hit);
    const pos = h.hit ? copy3(h.end) : copy3(at);
    const stays = placed || (!isAuto(item.id) && this.sim.raid?.state === 'on');
    this.items.push({ id: this.nextId++, item, pos, from: placed ? pos : copy3(from), age: 0, placed, stays, away: 0 });
    let drops = 0, oldest = -1;
    this.items.forEach((i, n) => {
      if (i.stays) return;
      drops++;
      if (oldest < 0) oldest = n;
    });
    if (drops > PICKUPS.max) this.items.splice(oldest, 1);
  }

  /** The player throws something down in front of them. */
  toss(item: Item) {
    const { player, world } = this.sim, from = { x: player.pos.x, y: player.pos.y + 1, z: player.pos.z };
    const to = { x: from.x - Math.sin(player.yaw) * INVENTORY.toss, y: from.y, z: from.z - Math.cos(player.yaw) * INVENTORY.toss };
    this.add(item, world.clear(from, to) ? to : from, false, from);
  }

  /** How much of an item the player lacks, 0..1. Rounds without a gun for them are of no use. */
  private need(kind: PickupKind): number {
    const { weapons, health } = this.sim;
    if (kind === 'plate') return 1 - (health.spare + health.armor / HEALTH.platePoints) / (HEALTH.spareMax + HEALTH.plateSlots);
    if (kind === 'medkit') return 1 - health.health / HEALTH.max;
    return 1 - weapons.reserveOf(AMMO[kind]) / WEAPONS[AMMO[kind]].reserveMax;
  }

  private useless(kind: PickupKind) {
    return kind in AMMO && !this.sim.inventory.owns(AMMO[kind as AmmoKind]);
  }

  /**
   * What a dead enemy leaves behind, in a ring around the body: what it had on it, and something that favours what the player is short of.
   */
  drop(enemy: EnemyKind, at: Vec3, ammo?: PickupKind, carried: readonly Item[] = [], gun?: WeaponId) {
    const { rng } = this.sim, all: Item[] = [...carried];
    const def = DROPS[enemy];
    if (ammo) all.push(this.left(newItem(ammo)));
    if (gun) {
      const { magSize } = WEAPONS[gun], { loaded } = def;
      all.push({ ...newItem(gun), mag: loaded ? rng.int(Math.ceil(magSize * loaded[0]), Math.floor(magSize * loaded[1])) : rng.int(1, magSize) });
    }
    if (rng.chance(def.chance) || this.drought >= DROP_DROUGHT) {
      this.drought = 0;
      for (let n = def.count ?? 1; n > 0; n--) all.push(this.left(this.roll(def.odds)));
    } else this.drought++;
    const body = { x: at.x, y: at.y + 0.9, z: at.z }, r = all.length > 1 ? PICKUPS.scatter * Math.max(1, all.length / 4) : 0;
    all.forEach((item, i) => {
      // Several lie in a ring, or they would hide each other, but not behind a wall.
      const a = (i / all.length) * Math.PI * 2, spot = { x: at.x + Math.cos(a) * r, y: body.y, z: at.z + Math.sin(a) * r };
      this.add(item, this.sim.world.clear(body, spot) ? spot : body, false, body);
    });
  }

  /** Rounds off a body are fewer than a box of them. */
  private left(item: Item): Item {
    if (item.id in AMMO) item.n = this.sim.rng.int(...PICKUPS.dropped[item.id as AmmoKind]);
    return item;
  }

  /** Something useful, at random. */
  roll(chances: Record<PickupKind, number> = DROPS.possessed.odds): Item {
    const { rng } = this.sim;
    const odds = PICKUP_KINDS.map((k) => (this.useless(k) ? 0 : chances[k] * lerp(DROP_NEED.full, DROP_NEED.most, this.need(k))));
    let roll = rng.next() * odds.reduce((a, b) => a + b, 0);
    const i = odds.findIndex((o) => (roll -= o) < 0);
    return newItem(i < 0 ? 'plate' : PICKUP_KINDS[i]);
  }

  update(dt: number) {
    const { player, health, inventory } = this.sim;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.away > 0) {
        it.away = Math.max(0, it.away - dt);
        continue;
      }
      if (!it.stays && it.age > PICKUPS.life) {
        this.items.splice(i, 1);
        continue;
      }
      if (!isAuto(it.item.id) || !health.alive || (!it.placed && it.age < PICKUPS.delay)) continue;
      const dx = it.pos.x - player.pos.x, dz = it.pos.z - player.pos.z;
      if (dx * dx + dz * dz > PICKUPS.radius ** 2 || Math.abs(it.pos.y - player.pos.y) > PICKUPS.height) continue;
      if (inventory.collect(it.item, { pickup: it.id }) && it.item.n <= 0) this.taken(it);
    }
  }

  /** Somebody has it. One of the map's comes back outside raids. */
  taken(it: Pickup) {
    if (it.placed) {
      it.item = newItem(it.item.id);
      it.away = this.sim.raid.state === 'off' ? PICKUPS.respawn : Infinity;
    } else this.items.splice(this.items.indexOf(it), 1);
  }

  /** What the map placed is back at once. */
  restock() {
    for (const i of this.items) if (i.placed) i.away = 0;
  }

  /** Removes drops and restocks what the map placed. */
  reset() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.placed) {
        it.away = 0;
        it.item = newItem(it.item.id);
      } else this.items.splice(i, 1);
    }
    this.drought = 0;
  }
}
