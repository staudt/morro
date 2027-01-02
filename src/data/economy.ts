import { HEALTH } from './health';
import { INVENTORY, priceOf, stackOf } from './items';
import { LOOT, type LootId } from './loot';

/** The blade, revolver, worn armour and ammunition come with each deployment. */
export const PRICES = {
  shotgun: priceOf('shotgun'), smg: priceOf('smg'), rifle: priceOf('rifle'),
  medkit: priceOf('medkit'), plate: 45,
};
export type GearId = keyof typeof PRICES;
export type Gear = Partial<Record<GearId, number>>;
export interface PackedItem { id: GearId | LootId; n: number }
export interface Loadout {
  gun: Exclude<GearId, 'plate' | 'medkit'> | null;
  medkits: number;
  plates: number;
  contract: boolean;
  /** A selected gun comes up first, with the revolver in the second slot. */
  primary?: boolean;
  /** When present, these slots replace the implicit medkit stack. */
  pack?: (PackedItem | null)[];
}
/** The compact loadout brings one stack of medicine and a full spare plate carrier. */
export const KIT_LIMIT = { medkits: INVENTORY.medkits, plates: HEALTH.spareMax };

/** Only items that the inventory can stow may be brought in a packed slot. */
export function validPack(pack: (PackedItem | null)[]): boolean {
  if (!Array.isArray(pack) || pack.length > INVENTORY.pack) return false;
  for (const item of pack) {
    if (item === null) continue;
    if (!item || typeof item !== 'object') return false;
    const { id, n } = item;
    const allowed = id === 'shotgun' || id === 'smg' || id === 'rifle' || id === 'medkit'
      || (typeof id === 'string' && id !== 'cash' && Object.hasOwn(LOOT, id));
    if (!allowed || !Number.isInteger(n) || n <= 0 || n > stackOf(id)) return false;
  }
  return true;
}

/** Reais for bringing out the bank log. Enough for any one long gun. */
export const BONUS = 700;
/** Keep unique and story finds when selling ordinary goods. */
export const TROPHIES: readonly LootId[] = ['pelt', 'ledger', 'saint', 'police_file'];
