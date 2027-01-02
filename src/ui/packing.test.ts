import { expect, test } from 'vitest';
import { parseStash } from '../core/stash';
import { KIT_LIMIT, validPack } from '../data/economy';
import { INVENTORY } from '../data/items';
import { Packing } from './packing';

test('packing reserves items in a live stash and fills or splits stacks without spending them', () => {
  const stash = parseStash(null);
  stash.items = { coffee: 8, pelt: 1, cash: 1 };
  const draft = new Packing(stash);
  expect(draft.move('stored-coffee', 'pack-0')).toBe(true);
  expect(draft.move('stored-coffee')).toBe(true);
  expect(draft.item('pack-0')).toEqual({ id: 'coffee', n: 4 });
  expect(draft.item('pack-1')).toEqual({ id: 'coffee', n: 1 });
  expect(draft.move('pack-0')).toBe(true);
  expect(draft.move('stored-coffee', 'pack-1')).toBe(true);
  expect(draft.move('pack-1', 'pack-0')).toBe(true);
  expect(draft.item('pack-1')).toEqual({ id: 'coffee', n: 3 });
  expect(draft.available('coffee')).toBe(1);
  expect(draft.move('stored-pelt', 'pack-0')).toBe(true);
  expect(draft.available('coffee')).toBe(5);
  expect(draft.move('pack-1', 'pack-0')).toBe(true);
  expect(draft.item('pack-1')).toEqual({ id: 'pelt', n: 1 });
  expect(draft.move('pack-0', 'stash')).toBe(true);
  expect(draft.available('coffee')).toBe(8);
  stash.items.coffee = 9;
  expect(draft.available('coffee')).toBe(9);
  expect(draft.item('stored-cash')).toEqual({ id: 'cash', n: 1 });
  expect(draft.move('stored-cash', 'pack-0')).toBe(false);
  expect(stash.items).toEqual({ coffee: 9, pelt: 1, cash: 1 });
  expect(validPack(draft.kit.pack)).toBe(true);
});

test('weapons can trade positions with each other or the backpack while the issued weapons stay equipped', () => {
  const stash = parseStash(null);
  stash.gear = { rifle: 1, smg: 1 };
  const draft = new Packing(stash);
  expect(draft.move('stored-rifle')).toBe(true);
  expect(draft.item('secondary')).toEqual({ id: 'rifle', n: 1 });
  expect(draft.move('primary', 'secondary')).toBe(true);
  expect(draft.kit.primary).toBe(true);
  expect(draft.item('secondary')).toEqual({ id: 'revolver', n: 1 });
  expect(draft.move('stored-smg')).toBe(true);
  expect(draft.available('smg')).toBe(0);
  expect(draft.move('primary', 'pack-0')).toBe(true);
  expect(draft.item('primary')).toEqual({ id: 'smg', n: 1 });
  expect(draft.item('pack-0')).toEqual({ id: 'rifle', n: 1 });
  expect(draft.move('pack-0', 'secondary')).toBe(true);
  expect(draft.item('primary')).toEqual({ id: 'revolver', n: 1 });
  expect(draft.item('secondary')).toEqual({ id: 'rifle', n: 1 });
  expect(draft.item('pack-0')).toEqual({ id: 'smg', n: 1 });
  expect(draft.move('secondary', 'pack-1')).toBe(true);
  expect(draft.item('secondary')).toBeNull();
  expect(draft.item('melee')).toEqual({ id: 'machete', n: 1 });
});

test('invalid drops never displace equipment or overfill supplies', () => {
  const stash = parseStash(null);
  stash.gear = { plate: KIT_LIMIT.plates + 1, medkit: INVENTORY.medkits + 1, rifle: 1 };
  const draft = new Packing(stash);
  expect(draft.move('stored-medkit', 'pack-0')).toBe(true);
  expect(draft.move('stored-plate')).toBe(true);
  expect(draft.move('stored-plate', 'plate')).toBe(true);
  expect(draft.move('stored-rifle', 'primary')).toBe(true);
  const before = structuredClone(draft.kit);
  for (const [from, to] of [
    ['primary', 'pack-0'], ['secondary', 'pack-1'], ['secondary', 'stash'], ['melee', 'stash'],
    ['pack-0', 'secondary'], ['stored-medkit', 'pack-0'], ['stored-plate', 'plate'], ['stored-plate', 'pack-1'],
    ['plate', 'pack-1'], ['pack-00', 'pack-1'], ['pack-0', `pack-${INVENTORY.pack}`], ['stored-unknown', 'pack-1'],
  ]) expect(draft.move(from, to), from + ' to ' + to).toBe(false);
  expect(draft.kit).toEqual(before);
  expect(draft.item('plate')).toEqual({ id: 'plate', n: KIT_LIMIT.plates });
  expect(draft.move('plate')).toBe(true);
  expect(draft.available('plate')).toBe(2);
  expect(draft.move('plate', 'stash')).toBe(true);
  expect(draft.item('plate')).toBeNull();
  expect(draft.kit.medkits).toBe(0);
});
