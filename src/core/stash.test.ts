import { expect, test } from 'vitest';
import { BONUS, PRICES, bringHome, deploy, parseStash, saleValue, stashWorth, trade, type Loadout } from './stash';

test('a save survives the round trip, and damage or unknown things are dropped', () => {
  const stash = parseStash(null);
  bringHome(stash, ['watch', 'coffee', 'coffee']);
  expect(parseStash(JSON.stringify(stash))).toEqual(stash);
  expect(stash).toMatchObject({ out: 1, best: stashWorth(stash), items: { watch: 1, coffee: 2 } });
  expect(parseStash('{broken')).toEqual(parseStash(null));
  expect(parseStash('{"version":1,"items":{"coffee":"many","nonsense":3,"watch":2},"raids":-4}')).toMatchObject({ items: { watch: 2 }, raids: 0 });
});

const kit: Loadout = { gun: 'rifle', medkits: 1, plates: 0, contract: true };

test('packed finds survive a sale and the whole draft must be affordable before debit', () => {
  const s = parseStash(null);
  s.items = { coffee: 4, cash: 2 };
  s.gear = { rifle: 1, medkit: 2 };
  const load: Loadout = { ...kit, medkits: 0, pack: [null, { id: 'coffee', n: 2 }, { id: 'medkit', n: 2 }] };
  expect(trade(s, 'sell', load.pack)).toBe(true);
  expect(s.items).toEqual({ coffee: 2 });
  expect(deploy(s, { ...load, pack: [...load.pack!, { id: 'rifle', n: 1 }] })).toBeNull();
  expect(s.gear).toEqual({ rifle: 1, medkit: 2 });
  const settle = deploy(s, load)!;
  expect(s.gear).toEqual({});
  expect(s.items).toEqual({});
  settle(['coffee', 'coffee'], { medkit: 1 }, false);
  expect(s.items).toEqual({ coffee: 2 });
  expect(s.gear).toEqual({ medkit: 1 });
});

test('the trader keeps trophies and converts old cash and goods without changing records', () => {
  const s = parseStash(JSON.stringify({ version: 1, items: { cash: 5, watch: 1, pelt: 1 }, raids: 7, out: 3, best: 830 }));
  const before = stashWorth(s);
  expect(trade(s, 'rifle')).toBe(false);
  expect(trade(s, 'sell')).toBe(true);
  expect(trade(s, 'sell')).toBe(false);
  expect(s.items).toEqual({ pelt: 1 });
  expect(trade(s, 'rifle')).toBe(true);
  expect(stashWorth(s)).toBe(before);
  expect(parseStash(JSON.stringify(s))).toMatchObject({ version: 2, raids: 7, out: 3, best: 830, gear: { rifle: 1 } });
});

test('only selected gear is at risk on deployment and reload', () => {
  const s = parseStash(null);
  s.gear = { rifle: 1, plate: 2 };
  expect(deploy(s, kit)).toBeNull();
  expect(s.raids).toBe(0);
  expect(s.gear.rifle).toBe(1);
  s.gear.medkit = 2;
  const abandoned = deploy(s, kit)!;
  expect(parseStash(JSON.stringify(s)).gear).toEqual({ medkit: 1, plate: 2 });
  const rescue = deploy(s, { gun: null, medkits: 0, plates: 0, contract: false })!;
  abandoned(['watch'], { rifle: 1 }, true);
  rescue([], {}, true);
  expect(s).toMatchObject({ raids: 2, out: 1, credit: 0 });
  expect(s.gear).toEqual({ medkit: 1, plate: 2 });
  expect(saleValue(s)).toBe(0);
});

test('only one payout per successful deployment, even if the result repeats', () => {
  const s = parseStash(null);
  s.gear = { rifle: 1, medkit: 1 };
  const settle = deploy(s, kit)!;
  settle(['coffee'], { rifle: 1, shotgun: 1, plate: 2 }, true);
  settle(['coffee'], { rifle: 1, shotgun: 1, plate: 2 }, true);
  expect(s).toMatchObject({ out: 1, credit: BONUS, items: { coffee: 1 } });
  expect(s.gear).toEqual({ rifle: 1, shotgun: 1, plate: 2 });
  expect(trade(s, 'smg')).toBe(true);
  expect(s.credit).toBe(BONUS - PRICES.smg);
});
