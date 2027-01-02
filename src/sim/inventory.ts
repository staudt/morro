import type { WeaponId } from '../core/events';
import { aimDir, v3, wrapAngle } from '../core/math';
import { INVENTORY, isAuto, isFind, isGun, stackOf, typeOf, type ItemId } from '../data/items';
import { LOOT, type LootId } from '../data/loot';
import { AMMO, PICKUPS, roundsFor, type AmmoKind } from '../data/pickups';
import { RAID } from '../data/raid';
import type { SoundName } from '../data/sounds';
import { WEAPONS } from '../data/weapons';
import type { Pickup } from './pickups';
import type { Container } from './raid';
import type { Sim } from './sim';
import { BLADE, GUN_SLOTS } from './weapons';

export interface Item {
  readonly id: ItemId;
  /** Rounds, notes or plates in one heap, or how many share the slot, see `stackOf`. */
  n: number;
  /** Rounds in a gun. */
  mag: number;
  /** A gun that was fired and still has the case inside. */
  cased: boolean;
  /** The player put it into the container, so it doesn't come back by itself. */
  put: boolean;
}

/** `n`: other than the usual amount. */
export function newItem(id: ItemId, n?: number): Item {
  return { id, n: n ?? (id in PICKUPS.amount && id !== 'medkit' ? PICKUPS.amount[id as AmmoKind] : 1), mag: id in WEAPONS ? WEAPONS[id as WeaponId].magSize : 0, cased: false, put: false };
}

/** A slot. The guns and the blade are the ones in `Weapons`, 'box' is the open container. */
export interface Place { at: 'gun' | 'melee' | 'pack' | 'box'; i: number }
/** What the player does with the mouse. `quick`: wherever it makes sense, for a click. */
export type Order = { do: 'move'; from: Place; to: Place } | { do: 'quick' | 'drop'; from: Place };

const SOUND: Partial<Record<ItemId, SoundName>> = { plate: 'pickup_armor', cash: 'loot' };

/** What the player carries besides rounds and plates, taking things off the ground, and the open backpack or container. */
export class Inventory {
  readonly pack: (Item | null)[] = Array(INVENTORY.pack).fill(null);
  /** Rolls of notes. */
  cash = 0;
  /** The player is looking into the backpack, and into this container. */
  open = false;
  box: Container | null = null;
  /** What the use key would take off the ground, and whether there is room for it. */
  target: Pickup | null = null;
  fits = false;
  /** The use key was for the inventory this step, so nothing else may react to it. */
  usedKey = false;
  private grabIn = 0;
  private readonly orders: Order[] = [];
  private readonly dir = v3();

  constructor(private readonly sim: Sim) {}

  reset() {
    this.pack.fill(null);
    this.cash = 0;
    this.close();
    this.target = null;
  }

  /** Slots of the backpack in use. */
  get used() {
    let n = 0;
    for (const it of this.pack) if (it) n++;
    return n;
  }

  /** What the finds and the money are worth. */
  get worth() {
    let sum = this.cash * LOOT.cash.value;
    for (const it of this.pack) if (it && isFind(it.id)) sum += LOOT[it.id].value * it.n;
    return sum;
  }

  /** What there is to bring home. */
  haul(): LootId[] {
    return [...this.pack.flatMap((it) => (it && isFind(it.id) ? Array<LootId>(it.n).fill(it.id) : [])), ...Array<LootId>(this.cash).fill('cash')];
  }

  /** Opens a container together with the backpack. */
  look(box: Container) {
    this.open = true;
    this.box = box;
    this.grabIn = INVENTORY.grab.first;
    this.target = null;
  }

  close() {
    this.open = false;
    this.box = null;
    this.orders.length = 0;
  }

  /** Carried out in the next step, so that everything happens in the sim's own time. */
  order(o: Order) { this.orders.push(o); }

  update(dt: number) {
    const { sim } = this;
    this.usedKey = false;
    if (!sim.playerAlive || sim.raid.state === 'out' || sim.raid.state === 'expired') {
      this.close();
      this.target = null;
      return;
    }
    if (sim.pressed('slot4')) this.heal();
    if (this.open) {
      for (const o of this.orders) this.carryOut(o);
      this.orders.length = 0;
      if (this.box) this.grab(dt);
      const use = sim.pressed('use');
      this.usedKey = true;
      if (use || sim.pressed('bag') || (this.box && this.tooFar(this.box))) this.close();
      return;
    }
    if (sim.pressed('bag')) {
      this.open = true;
      this.target = null;
      return;
    }
    this.aim();
    if (this.target && sim.pressed('use')) {
      this.usedKey = true;
      this.take(this.target);
    }
  }

  private tooFar({ pos }: Container) {
    const { player } = this.sim;
    return Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) > RAID.search.reach + INVENTORY.leash || Math.abs(pos.y - player.pos.y) > RAID.search.height + INVENTORY.leash;
  }

  // ------------------------------------------------------------------ collecting

  /** Money, ammo and armour: as much as the player can use, which is taken off the heap. Returns how much that was. */
  collect(item: Item, from: { pickup?: number; cell?: number }): number {
    const { sim } = this, { id } = item;
    let got = 0;
    if (id === 'cash') {
      got = item.n;
      this.cash += got;
    } else if (id === 'plate') got = sim.health.givePlates(item.n);
    else got = sim.weapons.giveAmmo(AMMO[id as AmmoKind], item.n);
    if (got <= 0) return 0;
    item.n -= got;
    sim.emit({ type: 'sound', name: SOUND[id] ?? 'pickup_ammo' });
    sim.emit({ type: 'pickup', item: id, amount: got, ...from });
    return got;
  }

  /** Is this gun in the hands, on the back or in the backpack? Then another one is only good for its rounds. */
  owns(id: ItemId) {
    return this.sim.weapons.carries(id as WeaponId) || this.pack.some((it) => it?.id === id);
  }

  /** How many of the rounds in a gun the player has room for. */
  spareIn({ id, mag }: Item) {
    const gun = id as WeaponId;
    return Math.min(mag, WEAPONS[gun].reserveMax - this.sim.weapons.reserveOf(gun));
  }

  /** Unloads a gun the player has already. It stays where it is. */
  private strip(item: Item, cell?: number) {
    const got = this.sim.weapons.giveAmmo(item.id as WeaponId, item.mag);
    if (got <= 0) return;
    item.mag -= got;
    this.sim.emit({ type: 'sound', name: 'pickup_ammo' });
    this.sim.emit({ type: 'pickup', item: roundsFor(item.id as WeaponId), amount: got, ...(cell !== undefined && { cell }) });
  }

  /** One thing after the other leaves the open container by itself, so that it can be seen. */
  private grab(dt: number) {
    if ((this.grabIn -= dt) > 0) return;
    const { items } = this.box!;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || !(isAuto(it.id) ? this.collect(it, { cell: i }) : this.topUp(it, i))) continue;
      if (it.n <= 0) items[i] = null;
      this.grabIn = INVENTORY.grab.every;
      return;
    }
  }

  /** Something the player has already, and a slot of it isn't full: that isn't worth a click. */
  private topUp(item: Item, cell: number) {
    if (item.put) return 0;
    for (let to = 0; to < this.pack.length; to++) {
      const got = this.merge(item, this.pack[to], 'pack');
      if (!got) continue;
      this.sim.emit({ type: 'sound', name: 'loot' });
      this.sim.emit({ type: 'pickup', item: item.id, amount: got, cell, to });
      return got;
    }
    return 0;
  }

  /** As many as fit go from one slot into another that holds the same. Returns how many. */
  private merge(item: Item, into: Item | null, at: Place['at']) {
    if (!into || into === item || into.id !== item.id) return 0;
    const got = Math.min(item.n, stackOf(item.id) - into.n);
    if (got <= 0) return 0;
    into.n += got;
    item.n -= got;
    into.put = at === 'box';
    return got;
  }

  /** Finds what lies closest to the middle of the view. */
  private aim() {
    const { sim } = this, { player } = sim;
    aimDir(player.yaw, player.pitch, this.dir);
    this.target = null;
    let best = Math.cos(INVENTORY.look);
    for (const it of sim.pickups.items) {
      if (it.away > 0 || isAuto(it.item.id) || it.age < PICKUPS.delay) continue;
      if (it.item.mag <= 0 && isGun(it.item.id) && this.owns(it.item.id)) continue;
      const x = it.pos.x - player.pos.x, y = it.pos.y + PICKUPS.hover - player.pos.y - player.eye, z = it.pos.z - player.pos.z;
      const far = Math.hypot(x, y, z);
      if (far > INVENTORY.reach) continue;
      let facing = (x * this.dir.x + y * this.dir.y + z * this.dir.z) / far;
      // Or they would have to look at their feet.
      if (Math.hypot(x, z) < INVENTORY.near && Math.abs(wrapAngle(Math.atan2(-x, -z) - player.yaw)) < RAID.search.look) facing = Math.max(facing, Math.cos(INVENTORY.nearLook));
      if (facing <= best) continue;
      best = facing;
      this.target = it;
    }
    this.fits = !!this.target && this.hasRoom(this.target.item);
  }

  /** For at least one of them. */
  private hasRoom(item: Item) {
    const { id } = item;
    if (isGun(id)) return !this.owns(id) || this.spareIn(item) > 0;
    for (const it of this.pack) if (!it || (it.id === id && it.n < stackOf(id))) return true;
    return false;
  }

  /** Off the ground, as many as fit. A gun without a free slot replaces the one in hand, which stays there. One of the same is unloaded. */
  private take(p: Pickup) {
    const { sim } = this, { item } = p;
    if (isGun(item.id) && this.owns(item.id)) {
      this.strip(item);
      // The practice arena's guns come back loaded.
      if (p.placed && item.mag <= 0 && sim.raid.state === 'off') sim.pickups.taken(p);
      return;
    }
    if (!this.fits) return this.full();
    let got = item.n, all = true;
    if (isGun(item.id)) {
      const { slots } = sim.weapons, old = this.replaces();
      const to = old ? this.gunInHand() : slots.indexOf(null);
      slots[to] = item;
      if (old) sim.pickups.toss(old);
    } else {
      const free = this.pack.indexOf(null);
      for (const it of this.pack) this.merge(item, it, 'pack');
      if (item.n > 0 && free >= 0) {
        this.pack[free] = item;
        item.put = false;
      } else {
        got -= item.n;
        all = item.n <= 0;
      }
    }
    if (all) sim.pickups.taken(p);
    sim.emit({ type: 'sound', name: isGun(item.id) ? 'weapon_switch' : 'loot' });
    sim.emit({ type: 'pickup', item: item.id, amount: got, pickup: p.id });
    this.target = null;
  }

  /** The gun that has to go for a new one, if both slots are taken. */
  replaces(): Item | null {
    const { slots } = this.sim.weapons, free = slots.indexOf(null);
    return free >= 0 && free < GUN_SLOTS ? null : slots[this.gunInHand()];
  }

  /** The gun slot that a new gun goes to when both are taken. */
  private gunInHand() {
    const { held } = this.sim.weapons;
    return held < GUN_SLOTS ? held : 0;
  }

  private full() { this.sim.emit({ type: 'full' }); }

  // ------------------------------------------------------------------ moving things

  private list(at: Place['at']): (Item | null)[] {
    return at === 'pack' ? this.pack : at === 'box' ? this.box?.items ?? [] : this.sim.weapons.slots;
  }

  /** What is in a slot. */
  at({ at, i }: Place): Item | null {
    if (at === 'gun' ? i >= GUN_SLOTS : at === 'melee' && i !== BLADE) return null;
    return this.list(at)[i] ?? null;
  }

  private accepts(at: Place['at'], { id }: Item) {
    return at === 'gun' ? isGun(id) : at === 'box' || (at === 'pack' && !isAuto(id));
  }

  private carryOut(o: Order) {
    const item = this.at(o.from);
    // The blade stays until there is another one: the hands are never empty.
    if (!item || o.from.at === 'melee') return;
    // It is on its way already.
    if (isAuto(item.id)) return;
    if (o.do === 'move') this.move(o.from, o.to);
    else if (o.do === 'quick') this.quick(o.from, item);
    else if (o.from.at !== 'box') {
      this.list(o.from.at)[o.from.i] = null;
      this.sim.pickups.toss(item);
      this.sim.emit({ type: 'sound', name: 'loot', pitch: 0.7 });
    }
  }

  /** Adds to what is there if it is the same, or swaps the two slots, if each takes what the other has. */
  private move(from: Place, to: Place) {
    const a = this.list(from.at), b = this.list(to.at), item = a[from.i]!, other = this.at(to);
    if (!(to.i in b) || (to.at === 'gun' && to.i >= GUN_SLOTS) || !this.accepts(to.at, item) || (other && !this.accepts(from.at, other)) || other === item) return;
    // Never two of the same gun.
    if (from.at === 'box' && to.at !== 'box' && this.twin(item, other)) return this.strip(item, from.i);
    if (to.at === 'box' && from.at !== 'box' && other && this.twin(other, item)) return;
    if (this.merge(item, other, to.at)) {
      if (item.n <= 0) a[from.i] = null;
    } else {
      a[from.i] = other;
      b[to.i] = item;
      item.put = to.at === 'box';
      if (other) other.put = from.at === 'box';
    }
    this.sim.emit({ type: 'sound', name: isGun(item.id) ? 'weapon_switch' : 'loot' });
  }

  /** Would taking this gun make two of them, when `gives` goes back in exchange? */
  private twin(gun: Item, gives: Item | null) {
    return isGun(gun.id) && gun.id !== gives?.id && this.owns(gun.id);
  }

  private quick(from: Place, item: Item) {
    if (from.at === 'box' && this.twin(item, null)) return this.strip(item, from.i);
    if (from.at !== 'box' && !this.box && typeOf(item.id) === 'medical') return this.heal();
    const guns = this.sim.weapons.slots, gun = guns.indexOf(null);
    const freeGun: Place | null = isGun(item.id) && gun >= 0 && gun < GUN_SLOTS ? { at: 'gun', i: gun } : null;
    if (from.at === 'box') {
      if (freeGun) this.move(from, freeGun);
      else this.stow(from, item, 'pack');
    } else if (this.box) this.stow(from, item, 'box');
    else if (from.at === 'gun') this.stow(from, item, 'pack');
    else if (isGun(item.id)) this.move(from, freeGun ?? { at: 'gun', i: this.gunInHand() });
  }

  /** Fills up slots with the same in them first, then takes a free one. */
  private stow(from: Place, item: Item, at: 'pack' | 'box') {
    const list = this.list(at);
    let got = 0;
    for (const it of list) got += this.merge(item, it, at);
    if (got) this.sim.emit({ type: 'sound', name: 'loot' });
    if (item.n <= 0) this.list(from.at)[from.i] = null;
    else if (list.includes(null)) this.move(from, { at, i: list.indexOf(null) });
    else this.full();
  }

  /** Uses the first medkit, unless there is nothing to heal. */
  private heal() {
    const i = this.pack.findIndex((it) => it?.id === 'medkit');
    if (i < 0) return;
    const got = this.sim.health.heal(PICKUPS.amount.medkit);
    if (got <= 0) return;
    if (--this.pack[i]!.n <= 0) this.pack[i] = null;
    this.sim.emit({ type: 'sound', name: 'pickup_health' });
    this.sim.emit({ type: 'healed', amount: got });
  }
}
