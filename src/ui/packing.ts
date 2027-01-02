import type { Stash } from '../core/stash';
import { KIT_LIMIT, PRICES, type GearId, type Loadout, type PackedItem } from '../data/economy';
import { INVENTORY, stackOf, type ItemId } from '../data/items';
import { LOOT, type LootId } from '../data/loot';

type GunSlot = 'primary' | 'secondary';
type LongGun = NonNullable<Loadout['gun']>;
type SlotItem = { id: ItemId; n: number };

const isGunSlot = (slot: string): slot is GunSlot => slot === 'primary' || slot === 'secondary';
const isLongGun = (id: ItemId): id is LongGun => id === 'shotgun' || id === 'smg' || id === 'rifle';
const isGear = (id: string): id is GearId => Object.hasOwn(PRICES, id);
const isLoot = (id: string): id is LootId => Object.hasOwn(LOOT, id);
const canPack = (id: ItemId): id is PackedItem['id'] => id !== 'cash' && id !== 'plate' && (isGear(id) || isLoot(id));

function storedId(slot: string): GearId | LootId | null {
  if (!slot.startsWith('stored-')) return null;
  const id = slot.slice(7);
  return isGear(id) || isLoot(id) ? id : null;
}

function packIndex(slot: string): number {
  if (!slot.startsWith('pack-')) return -1;
  const index = Number(slot.slice(5));
  return index >= 0 && index < INVENTORY.pack && slot === `pack-${index}` && Number.isInteger(index) ? index : -1;
}

/** Draft gear stays in the stash until a raid actually deploys. */
export class Packing {
  readonly kit: Loadout & { pack: (PackedItem | null)[] } = {
    gun: null, primary: false, plates: 0, medkits: 0, contract: false, pack: Array(INVENTORY.pack).fill(null),
  };

  constructor(public stash: Stash) {}

  available(id: ItemId): number {
    const owned = isGear(id) ? this.stash.gear[id] : isLoot(id) ? this.stash.items[id] : 0;
    const equipped = id === 'plate' ? this.kit.plates : this.kit.gun === id ? 1 : 0;
    const packed = this.kit.pack.reduce((sum, item) => item?.id === id ? sum + item.n : sum, 0);
    return Math.max(0, (owned ?? 0) - equipped - packed);
  }

  item(slot: string): SlotItem | null {
    const id = storedId(slot);
    if (id) {
      const n = this.available(id);
      return n ? { id, n } : null;
    }
    if (isGunSlot(slot)) {
      const longGun = this.kit.primary ? slot === 'primary' : slot === 'secondary';
      const gun = longGun ? this.kit.gun : 'revolver';
      return gun ? { id: gun, n: 1 } : null;
    }
    if (slot === 'melee') return { id: 'machete', n: 1 };
    if (slot === 'plate') return this.kit.plates ? { id: 'plate', n: this.kit.plates } : null;
    const index = packIndex(slot);
    const packed = this.kit.pack[index];
    return packed ? { ...packed } : null;
  }

  /** A quick move handles one item. A drag moves as much of the stack as fits. */
  move(from: string, to?: string): boolean {
    if (from === to) return false;
    const id = storedId(from);
    if (id) return this.moveStored(id, to);
    const index = packIndex(from);
    if (index !== -1) return this.movePacked(index, to);
    if (isGunSlot(from)) return this.moveEquipped(from, to);
    if (from === 'plate' && this.kit.plates && (to === undefined || to === 'stash')) {
      this.kit.plates = to === undefined ? this.kit.plates - 1 : 0;
      return true;
    }
    return false;
  }

  private moveStored(id: GearId | LootId, to?: string) {
    const available = this.available(id);
    if (!available) return false;
    // One of each: the raid doesn't let the player carry two of the same either.
    if (isLongGun(id) && (this.kit.gun === id || this.kit.pack.some((item) => item?.id === id))) return false;
    const amount = to === undefined ? 1 : available;
    if (id === 'plate' && (to === undefined || to === 'plate')) {
      const next = Math.min(KIT_LIMIT.plates, this.kit.plates + amount);
      if (next === this.kit.plates) return false;
      this.kit.plates = next;
      return true;
    }
    if (isLongGun(id) && (to === undefined && !this.kit.gun || to !== undefined && isGunSlot(to))) {
      return this.equip(id, to === 'primary');
    }
    if (!canPack(id)) return false;
    const pack = this.kit.pack;
    let index: number;
    if (to === undefined) {
      const stack = pack.findIndex((item) => item?.id === id && item.n < stackOf(id));
      index = stack === -1 ? pack.indexOf(null) : stack;
    } else {
      index = packIndex(to);
    }
    if (index === -1) return false;
    const target = pack[index], existing = target?.id === id ? target.n : 0;
    const next = Math.min(stackOf(id), existing + amount);
    if (next === existing) return false;
    pack[index] = { id, n: next };
    return true;
  }

  private movePacked(index: number, to?: string) {
    const pack = this.kit.pack, source = pack[index];
    if (!source) return false;
    if (to === undefined || to === 'stash') {
      pack[index] = to === undefined && source.n > 1 ? { id: source.id, n: source.n - 1 } : null;
      return true;
    }
    if (isGunSlot(to) && isLongGun(source.id)) {
      const previous = this.kit.gun;
      if (!this.equip(source.id, to === 'primary')) return false;
      pack[index] = previous ? { id: previous, n: 1 } : null;
      return true;
    }
    const targetIndex = packIndex(to);
    if (targetIndex === -1) return false;
    const target = pack[targetIndex];
    if (target?.id === source.id) {
      const sent = Math.min(source.n, stackOf(source.id) - target.n);
      if (sent <= 0) return false;
      pack[targetIndex] = { id: target.id, n: target.n + sent };
      pack[index] = sent === source.n ? null : { id: source.id, n: source.n - sent };
    } else {
      pack[targetIndex] = source;
      pack[index] = target;
    }
    return true;
  }

  private moveEquipped(from: GunSlot, to?: string) {
    const { gun } = this.kit;
    if (!gun) return false;
    if (to !== undefined && isGunSlot(to)) return this.equip(gun, !this.kit.primary);
    if ((from === 'primary') !== this.kit.primary) return false;
    if (to === undefined || to === 'stash') return this.equip(null, false);
    const index = packIndex(to);
    if (index === -1) return false;
    const target = this.kit.pack[index]?.id ?? null;
    if (target !== null && !isLongGun(target)) return false;
    if (!this.equip(target, target !== null && this.kit.primary === true)) return false;
    this.kit.pack[index] = { id: gun, n: 1 };
    return true;
  }

  private equip(gun: LongGun | null, primary: boolean) {
    if (this.kit.gun === gun && this.kit.primary === primary) return false;
    this.kit.gun = gun;
    this.kit.primary = primary;
    return true;
  }
}
