import { LOOT, type LootId } from '../data/loot';
import { BONUS, KIT_LIMIT, PRICES, TROPHIES, validPack, type Gear, type GearId, type Loadout } from '../data/economy';
import { isFind } from '../data/items';
export { BONUS, KIT_LIMIT, PRICES, type Gear, type GearId, type Loadout };

const gearIds = Object.keys(PRICES) as GearId[];
const finds = Object.keys(LOOT) as LootId[];
const tradeable = finds.filter((id) => !TROPHIES.includes(id));

/** What the player has brought home, kept between visits. */
export interface Stash {
  version: 2;
  gear: Gear;
  credit: number;
  items: Partial<Record<LootId, number>>;
  /** Raids begun and raids survived. */
  raids: number;
  out: number;
  /** Most brought home from one raid. */
  best: number;
}

const KEY = 'morro.stash';
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Reads a save, dropping whatever this version doesn't know. A later format gets its own case here. */
export function parseStash(text: string | null): Stash {
  const stash: Stash = { version: 2, items: {}, gear: {}, credit: 0, raids: 0, out: 0, best: 0 };
  let raw: (Partial<Omit<Stash, 'version'>> & { version: number }) | null = null;
  try { raw = JSON.parse(text ?? 'null'); } catch { /* damaged: start over */ }
  if (raw?.version !== 1 && raw?.version !== 2) return stash;
  if (raw.version === 2) {
    stash.credit = count(raw.credit);
    for (const id of gearIds) {
      const n = count(raw.gear?.[id]);
      if (n) stash.gear[id] = n;
    }
  }
  for (const id of finds) {
    const n = count(raw.items?.[id]);
    if (n) stash.items[id] = n;
  }
  stash.raids = count(raw.raids);
  stash.out = count(raw.out);
  stash.best = count(raw.best);
  return stash;
}

export function stashWorth(stash: Stash) {
  return finds.reduce((sum, id) => sum + LOOT[id].value * (stash.items[id] ?? 0), stash.credit)
    + gearIds.reduce((sum, id) => sum + PRICES[id] * (stash.gear[id] ?? 0), 0);
}

function reserved(pack: Loadout['pack'], id: LootId) {
  return pack?.reduce((total, item) => total + (item?.id === id ? item.n : 0), 0) ?? 0;
}

export function saleValue(stash: Stash, pack?: Loadout['pack']) {
  return tradeable.reduce((sum, id) => sum + LOOT[id].value * Math.max(0, (stash.items[id] ?? 0) - reserved(pack, id)), 0);
}

export function trade(stash: Stash, item: GearId | 'sell', pack?: Loadout['pack']) {
  if (item === 'sell') {
    const value = saleValue(stash, pack);
    if (!value) return false;
    stash.credit += value;
    for (const id of tradeable) {
      const keep = Math.min(stash.items[id] ?? 0, reserved(pack, id));
      if (keep) stash.items[id] = keep;
      else delete stash.items[id];
    }
  } else {
    if (!gearIds.includes(item) || stash.credit < PRICES[item]) return false;
    stash.credit -= PRICES[item];
    stash.gear[item] = (stash.gear[item] ?? 0) + 1;
  }
  return true;
}

/** Charge before the first tick. Closing the browser leaves the deployed gear spent. */
export function deploy(stash: Stash, kit: Loadout) {
  if (kit.gun !== null && !['smg', 'rifle', 'shotgun'].includes(kit.gun)) return null;
  if (kit.medkits > KIT_LIMIT.medkits || kit.plates > KIT_LIMIT.plates) return null;
  const take: Gear = { medkit: kit.medkits, plate: kit.plates };
  if (kit.gun) take[kit.gun] = 1;
  if (kit.pack) {
    if (kit.medkits !== 0 || !validPack(kit.pack)) return null;
    for (const item of kit.pack) {
      if (item && !isFind(item.id)) take[item.id] = (take[item.id] ?? 0) + item.n;
    }
    for (const id of finds) if (reserved(kit.pack, id) > (stash.items[id] ?? 0)) return null;
  }
  for (const id of gearIds) {
    const n = take[id] ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > (stash.gear[id] ?? 0)) return null;
  }
  if (kit.pack) for (const id of finds) {
    const left = (stash.items[id] ?? 0) - reserved(kit.pack, id);
    if (left) stash.items[id] = left;
    else delete stash.items[id];
  }
  for (const id of gearIds) {
    const left = (stash.gear[id] ?? 0) - (take[id] ?? 0);
    if (left) stash.gear[id] = left;
    else delete stash.gear[id];
  }
  const raid = ++stash.raids;
  let settled = false;
  const contract = kit.contract;
  return (items: readonly LootId[], gear: Gear, logRecovered: boolean) => {
    if (settled || raid !== stash.raids) return;
    settled = true;
    bringHome(stash, items);
    for (const id of gearIds) {
      const n = gear[id];
      if (n) stash.gear[id] = (stash.gear[id] ?? 0) + n;
    }
    if (contract && logRecovered) stash.credit += BONUS;
  };
}

export function bringHome(stash: Stash, items: readonly LootId[]) {
  for (const id of items) stash.items[id] = (stash.items[id] ?? 0) + 1;
  stash.out++;
  stash.best = Math.max(stash.best, items.reduce((sum, id) => sum + LOOT[id].value, 0));
}

export function loadStash(): Stash {
  try { return parseStash(localStorage.getItem(KEY)); } catch { return parseStash(null); }
}
export function saveStash(stash: Stash) {
  try { localStorage.setItem(KEY, JSON.stringify(stash)); } catch { /* private mode */ }
}
