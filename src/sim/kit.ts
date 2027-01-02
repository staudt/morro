import type { WeaponId } from '../core/events';
import type { Gear, Loadout } from '../core/stash';
import { newItem } from './inventory';
import type { Sim } from './sim';

/** Equip a selected loadout after the simulation has reset for a new raid. */
export function equip(sim: Sim, kit: Loadout): void {
  const guns: WeaponId[] = ['revolver'];
  if (kit.gun) {
    if (kit.primary) guns.unshift(kit.gun);
    else guns.push(kit.gun);
  }
  sim.weapons.reset({ guns, melee: 'machete' });
  sim.health.spare = kit.plates;
  const pack = sim.inventory.pack;
  if (kit.pack) {
    for (let i = 0; i < pack.length; i++) {
      const item = kit.pack[i];
      pack[i] = item ? newItem(item.id, item.n) : null;
    }
  } else pack[0] = kit.medkits > 0 ? newItem('medkit', kit.medkits) : null;
  sim.raid.contract = kit.contract;
}

/** Count reusable gear still on the player at extraction. */
export function carriedGear(sim: Sim): Gear {
  const gear: Gear = {};
  for (const item of [...sim.weapons.slots, ...sim.inventory.pack]) {
    if (!item) continue;
    const { id, n } = item;
    if (id === 'shotgun' || id === 'smg' || id === 'rifle' || id === 'medkit') gear[id] = (gear[id] ?? 0) + n;
  }
  if (sim.health.spare > 0) gear.plate = sim.health.spare;
  return gear;
}
