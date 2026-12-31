import type { WeaponId } from '../core/events';
import { LOOT, type LootDef, type LootId } from './loot';
import { AMMO, PICKUP_KINDS, type PickupKind } from './pickups';
import { WEAPON_IDS } from './weapons';

/** Everything that can lie on the ground, in a container or in the backpack. */
export type ItemId = LootId | PickupKind | WeaponId;
export type ItemType = 'money' | 'ammo' | 'armor' | 'medical' | 'gun' | 'melee' | 'find';

export const ITEM_IDS: readonly ItemId[] = [...WEAPON_IDS, ...PICKUP_KINDS, ...(Object.keys(LOOT) as LootId[])];

const TYPES = Object.fromEntries(ITEM_IDS.map((id): [ItemId, ItemType] => [id,
  id === 'cash' ? 'money' : id === 'plate' ? 'armor' : id === 'medkit' ? 'medical' : id === 'machete' ? 'melee'
    : id in AMMO ? 'ammo' : id in LOOT ? 'find' : 'gun'])) as Record<ItemId, ItemType>;

export const typeOf = (id: ItemId): ItemType => TYPES[id];
/** Money, ammo and armour are collected without asking and never take a slot. */
export const isAuto = (id: ItemId) => TYPES[id] === 'money' || TYPES[id] === 'ammo' || TYPES[id] === 'armor';
export const isGun = (id: ItemId): id is WeaponId => TYPES[id] === 'gun';
export const isFind = (id: ItemId): id is LootId => id in LOOT;

export const INVENTORY = {
  /** What a raid begins with, until the stash can be chosen from. The first gun is in hand. The rifle is there for testing. */
  start: { guns: ['revolver', 'rifle'], melee: 'machete' } as { guns: readonly WeaponId[]; melee: WeaponId },
  /** Slots of the backpack, and of any container once it is open. */
  pack: 8,
  box: 8,
  /** Medkits that share a slot. For finds see `stack` in loot.ts. */
  medkits: 2,
  /** Taking things off the ground: metres from the eyes, and how far off the middle of the view they may be (radians). */
  reach: 2.6,
  look: 0.6,
  /** This close in front of the feet it doesn't have to be looked at, metres, and how it then ranks among others: like something this far off the middle. */
  near: 1.7,
  nearLook: 0.55,
  /** An open container closes when the player is this much farther away than they can search it from, metres. */
  leash: 0.8,
  /** Money, ammo and plates leave an open container one by one: seconds until the first, and between them. */
  grab: { first: 0.4, every: 0.24 },
  /** Dropped things land this far ahead, metres. */
  toss: 1.1,
};

/** How many of these share a slot. */
export const stackOf = (id: ItemId): number => (id === 'medkit' ? INVENTORY.medkits : isFind(id) ? (LOOT[id] as LootDef).stack ?? 1 : 1);

/** What supplies and guns would sell for, in reais like the finds. Only shown for now: they aren't brought home yet. */
const PRICES: Partial<Record<ItemId, number>> = { medkit: 60, revolver: 250, shotgun: 500, rifle: 600, smg: 700 };

/** The estimate for one of these. 0: it has no price. */
export const priceOf = (id: ItemId): number => (isFind(id) ? LOOT[id].value : PRICES[id] ?? 0);

/** One picture on the sheet of icons, pixels, and how many are in a row. */
export const ICONS = { width: 192, height: 128, columns: 8 };
