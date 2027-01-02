import { describe, expect, test } from 'vitest';
import { v3 } from '../core/math';
import { validPack, type PackedItem } from '../data/economy';
import { INVENTORY } from '../data/items';
import { WEAPONS } from '../data/weapons';
import { boxSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import { newItem } from './inventory';
import { carriedGear, equip } from './kit';
import { Sim } from './sim';

function freshRaid(): Sim {
  const world = new CollisionWorld([boxSolid(v3(-5, -1, -5), v3(5, 0, 5))]);
  return new Sim(world, [
    { type: 'player_start', at: [0, 0, 0] },
    { type: 'extraction', at: [3, 0, 3], size: [2, 2, 2], name: 'Exit' },
  ]);
}

describe('raid kit', () => {
  test('free kit leaves the secondary slot and spare supplies empty', () => {
    const sim = freshRaid();
    equip(sim, { gun: null, medkits: 0, plates: 0, contract: false });

    expect(sim.weapons.slots.map((item) => item?.id ?? null)).toEqual(['revolver', null, 'machete']);
    expect(sim.weapons.reserveOf('revolver')).toBe(WEAPONS.revolver.reserveStart);
    expect(sim.weapons.reserveOf('rifle')).toBe(0);
    expect(sim.raid.contract).toBe(false);
    expect(carriedGear(sim)).toEqual({});
  });

  test('equip sets the selected loadout and contract on the fresh raid', () => {
    const sim = freshRaid();
    equip(sim, { gun: 'smg', medkits: INVENTORY.medkits, plates: 1, contract: true });

    expect(sim.weapons.slots[1]).toEqual(newItem('smg'));
    expect(sim.weapons.reserveOf('smg')).toBe(WEAPONS.smg.reserveStart);
    expect(sim.inventory.pack[0]).toEqual(newItem('medkit', INVENTORY.medkits));
    expect(sim.health.spare).toBe(1);
    expect(sim.raid.contract).toBe(true);
    expect(carriedGear(sim)).toEqual({ smg: 1, medkit: INVENTORY.medkits, plate: 1 });
  });

  test('extraction counts gear in the hands and pack, including an extra copy of a gun', () => {
    const sim = freshRaid();
    equip(sim, { gun: 'shotgun', medkits: 1, plates: 2, contract: false });
    sim.inventory.pack[1] = newItem('shotgun');
    sim.inventory.pack[2] = newItem('rifle');
    sim.inventory.pack[3] = newItem('medkit', 2);
    sim.inventory.pack[4] = newItem('watch');
    sim.inventory.cash = 1;
    sim.health.spare--;

    expect(carriedGear(sim)).toEqual({ shotgun: 2, rifle: 1, medkit: 3, plate: 1 });
  });

  test('explicit packing preserves slot positions and puts the selected primary in hand', () => {
    const sim = freshRaid();
    equip(sim, {
      gun: 'shotgun', primary: true, medkits: 2, plates: 0, contract: false,
      pack: [null, { id: 'watch', n: 2 }, { id: 'rifle', n: 1 }, { id: 'medkit', n: 1 }],
    });

    expect(sim.weapons.slots.map((item) => item?.id ?? null)).toEqual(['shotgun', 'revolver', 'machete']);
    expect(sim.weapons.current).toBe('shotgun');
    expect(sim.inventory.pack.slice(0, 5)).toEqual([null, newItem('watch', 2), newItem('rifle'), newItem('medkit'), null]);
    expect(carriedGear(sim)).toEqual({ shotgun: 1, rifle: 1, medkit: 1 });
  });

  test('an empty explicit pack overrides the legacy medicine quantity', () => {
    const sim = freshRaid();
    equip(sim, { gun: null, primary: true, medkits: 2, plates: 0, contract: false, pack: [] });

    expect(sim.weapons.current).toBe('revolver');
    expect(sim.inventory.used).toBe(0);
  });
});

describe('validPack', () => {
  test('allows any mix of gear and finds within individual stack and slot limits', () => {
    expect(validPack([
      { id: 'rifle', n: 1 }, { id: 'medkit', n: 2 }, { id: 'medkit', n: 2 }, null,
      { id: 'watch', n: 3 }, { id: 'coffee', n: 4 }, { id: 'ledger', n: 1 }, { id: 'shotgun', n: 1 },
    ])).toBe(true);
  });

  test.each([
    ['cash', 1], ['plate', 1], ['pistol_ammo', 1], ['machete', 1], ['revolver', 1], ['toString', 1],
    ['rifle', 2], ['medkit', 3], ['watch', 4], ['coffee', 0], ['coffee', -1], ['coffee', 1.5], ['coffee', Infinity],
  ])('rejects an invalid slot for %s × %s', (id, n) => {
    expect(validPack([{ id: id as PackedItem['id'], n }])).toBe(false);
  });

  test('rejects oversized and sparse packs', () => {
    expect(validPack(Array(INVENTORY.pack + 1).fill(null))).toBe(false);
    expect(validPack(Array(1))).toBe(false);
  });
});
