import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { INVENTORY } from '../data/items';
import { CONTAINERS, LOOT } from '../data/loot';
import { RAID } from '../data/raid';
import { boxSolid } from '../world/convex';
import type { MapEntity } from '../world/mapFormat';
import { CollisionWorld } from '../world/trace';
import { newItem, type Order } from './inventory';
import { Sim } from './sim';

const DT = 1 / 120;

/** A field with a drawer in front of the player and an exit to the right. */
function rig(...extra: MapEntity[]) {
  const world = new CollisionWorld([boxSolid(v3(-20, -1, -20), v3(20, 0, 20))]);
  const sim = new Sim(world, [
    { type: 'player_start', at: [0, 0, 0] },
    { type: 'container', at: [0, 0, -1.4], yaw: 180, kind: 'drawer' },
    { type: 'extraction', at: [12, 0, 0], size: [4, 3, 4], name: 'Exit' },
    ...extra,
  ]);
  const input = emptyInput(), events: GameEvent[] = [];
  return {
    sim, input, events, raid: sim.raid,
    run(seconds: number) {
      for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(input);
      sim.drain((e) => events.push(e));
    },
    tap(b: 'use' | 'bag') {
      input[b] = true;
      this.run(0.05);
      input[b] = false;
      this.run(0.05);
    },
    order(o: Order) {
      sim.inventory.order(o);
      this.run(0.02);
    },
    states: () => events.flatMap((e) => (e.type === 'raid' ? [e.state] : [])),
  };
}

describe('searching', () => {
  test('takes holding the key all the way, is heard, and works once', () => {
    const g = rig();
    const { time, noise } = CONTAINERS.drawer;
    g.input.use = true;
    g.run(time * 0.8);
    expect(g.sim.loudness).toBeGreaterThan(noise * 0.3);
    g.input.use = false;
    g.run(0.1);
    g.input.use = true;
    g.run(time * 0.8);
    expect(g.sim.inventory.box).toBeNull();
    g.run(time * 0.3);
    expect(g.sim.inventory.box).toBe(g.raid.containers[0]);
    g.input.use = false;
    g.run(0.1);
    // Closed with something left in it, it opens again at once.
    g.raid.containers[0].items[0] = newItem('watch');
    g.tap('use');
    expect(g.sim.inventory.open).toBe(false);
    g.tap('use');
    expect(g.sim.inventory.box).toBe(g.raid.containers[0]);
  });

  test('only works from the front', () => {
    const g = rig({ type: 'container', at: [0, 0, 1.4], yaw: 180, kind: 'safe' });
    g.input.yaw = Math.PI;
    g.run(0.1);
    expect(g.raid.near).toBeNull();
    g.input.yaw = 0;
    g.run(0.1);
    expect(g.raid.near?.kind).toBe('drawer');
  });
});

describe('the backpack', () => {
  /** The drawer is open and holds just these. */
  const opened = (...ids: Parameters<typeof newItem>[0][]) => {
    const g = rig(), [box] = g.raid.containers, inv = g.sim.inventory;
    box.supplies = false;
    box.items.fill(null);
    ids.forEach((id, i) => { box.items[i] = newItem(id); });
    inv.look(box);
    return { ...g, box, inv, guns: () => g.sim.weapons.slots.map((s) => s?.id ?? null) };
  };

  test('money, ammo and plates leave a container by themselves, one by one, and the rest waits', () => {
    const g = opened('cash', 'watch', 'pistol_ammo', 'plate');
    g.sim.health.spare = 0;
    const before = g.sim.weapons.reserveOf('revolver');
    g.run(INVENTORY.grab.first + 0.05);
    expect([g.inv.cash, g.sim.health.spare]).toEqual([1, 0]);
    g.run(1);
    expect(g.box.items.map((it) => it?.id).filter(Boolean)).toEqual(['watch']);
    expect(g.sim.weapons.reserveOf('revolver')).toBeGreaterThan(before);
    expect(g.sim.health.spare).toBe(1);
    expect(g.events.filter((e) => e.type === 'pickup')).toHaveLength(3);
    expect(g.inv.worth).toBe(LOOT.cash.value);
  });

  test('the same things share a slot, and a container fills up what is there by itself', () => {
    const g = opened('coffee', 'coffee', 'watch', 'medkit'), { pack } = g.inv;
    pack[2] = newItem('coffee', 3);
    pack[4] = newItem('medkit');
    g.run(2);
    // One coffee fits. The other would need a slot of its own, so that is up to the player.
    expect([pack[2]?.n, pack[4]?.n, g.inv.used]).toEqual([4, 2, 2]);
    expect(g.box.items.map((it) => it?.id).filter(Boolean)).toEqual(['coffee', 'watch']);
    expect(g.events.filter((e) => e.type === 'pickup')).toMatchObject([{ item: 'coffee', cell: 0, to: 2 }, { item: 'medkit', cell: 3, to: 4 }]);
    expect(g.inv.worth).toBe(4 * LOOT.coffee.value);
    expect(g.inv.haul()).toHaveLength(4);
  });

  test('what the player puts into a container stays there', () => {
    const g = opened(), { pack } = g.inv;
    pack[0] = newItem('coffee', 2);
    pack[1] = newItem('coffee', 2);
    g.order({ do: 'quick', from: { at: 'pack', i: 0 } });
    g.run(1);
    expect([pack[0], pack[1]?.n, g.box.items[0]?.n]).toEqual([null, 2, 2]);
    // Until they take it back, into the slot that has room.
    g.order({ do: 'quick', from: { at: 'box', i: 0 } });
    expect([pack[0], pack[1]?.n, g.box.items[0]]).toEqual([null, 4, null]);
  });

  test('dragging onto the same thing adds as many as fit', () => {
    const g = opened(), { pack } = g.inv;
    pack[0] = newItem('coffee', 3);
    pack[1] = newItem('coffee', 3);
    g.order({ do: 'move', from: { at: 'pack', i: 0 }, to: { at: 'pack', i: 1 } });
    expect([pack[0]?.n, pack[1]?.n]).toEqual([2, 4]);
  });

  test('a full backpack still takes from the ground what fits into a started slot', () => {
    const g = rig(), { pack } = g.sim.inventory;
    g.raid.containers[0].items.fill(null);
    g.raid.containers[0].supplies = false;
    for (let i = 0; i < pack.length; i++) pack[i] = newItem('laptop');
    pack[3] = newItem('coffee', 3);
    g.sim.pickups.add(newItem('coffee', 2), v3(0, 1, -0.6));
    g.run(1);
    g.tap('use');
    expect(pack[3]?.n).toBe(4);
    expect(g.sim.pickups.items.map((p) => p.item.n)).toEqual([1]);
    g.run(0.1);
    expect(g.sim.inventory.fits).toBe(false);
  });

  test('plates that do not fit stay behind', () => {
    const g = opened('plate');
    g.sim.health.spare = 99;
    g.run(1);
    expect(g.box.items[0]?.id).toBe('plate');
  });

  test('a click moves things between container and backpack until there is no room', () => {
    const g = opened('watch');
    g.order({ do: 'quick', from: { at: 'box', i: 0 } });
    expect([g.inv.pack[0]?.id, g.box.items[0]]).toEqual(['watch', null]);
    g.order({ do: 'quick', from: { at: 'pack', i: 0 } });
    expect([g.inv.pack[0], g.box.items[0]?.id]).toEqual([null, 'watch']);
    g.inv.pack.fill(newItem('coffee'));
    g.order({ do: 'quick', from: { at: 'box', i: 0 } });
    expect(g.box.items[0]?.id).toBe('watch');
    expect(g.events.some((e) => e.type === 'full')).toBe(true);
  });

  test('dragging swaps, and nothing goes where it does not belong', () => {
    const g = opened('watch', 'smg');
    g.order({ do: 'move', from: { at: 'box', i: 1 }, to: { at: 'gun', i: 0 } });
    expect(g.guns()).toEqual(['smg', 'rifle', 'machete']);
    expect(g.box.items[1]?.id).toBe('revolver');
    // The gun that was in hand is gone, so the new one is up.
    expect(g.sim.weapons.current).toBe('smg');
    g.order({ do: 'move', from: { at: 'box', i: 0 }, to: { at: 'gun', i: 1 } });
    g.order({ do: 'move', from: { at: 'melee', i: 2 }, to: { at: 'pack', i: 0 } });
    g.order({ do: 'drop', from: { at: 'melee', i: 2 } });
    expect(g.guns()).toEqual(['smg', 'rifle', 'machete']);
    g.order({ do: 'move', from: { at: 'gun', i: 0 }, to: { at: 'gun', i: 1 } });
    expect(g.guns()).toEqual(['rifle', 'smg', 'machete']);
    expect(g.sim.weapons.current).toBe('smg');
  });

  test('dropped things lie in front of the player and can be taken again, guns with the rounds in them', () => {
    const g = opened();
    g.sim.weapons.slots[0]!.mag = 2;
    g.order({ do: 'drop', from: { at: 'gun', i: 0 } });
    expect([g.guns()[0], g.sim.weapons.current]).toEqual([null, 'rifle']);
    g.order({ do: 'drop', from: { at: 'gun', i: 1 } });
    expect(g.sim.weapons.current).toBe('machete');
    g.tap('bag');
    expect(g.inv.open).toBe(false);
    g.run(1);
    g.tap('use');
    g.tap('use');
    expect(g.guns().slice(0, 2).sort()).toEqual(['revolver', 'rifle']);
    expect(g.sim.weapons.slots.find((s) => s?.id === 'revolver')?.mag).toBe(2);
    expect(g.sim.pickups.items).toHaveLength(0);
  });

  test('a third gun replaces the one in hand, which stays on the ground', () => {
    const g = rig();
    g.sim.raid.containers[0].items.fill(null);
    g.sim.raid.containers[0].supplies = false;
    g.sim.pickups.add(newItem('shotgun'), v3(0, 1, -0.6));
    g.run(1);
    g.tap('use');
    expect(g.sim.weapons.slots.map((s) => s?.id)).toEqual(['shotgun', 'rifle', 'machete']);
    expect(g.sim.pickups.items.map((p) => p.item.id)).toEqual(['revolver']);
  });

  test('the hands are busy while it is open, the feet are not, and walking away closes a container', () => {
    const g = opened('watch');
    g.input.fire = true;
    g.input.moveY = -1;
    g.run(0.2);
    expect(g.events.some((e) => e.type === 'shot')).toBe(false);
    expect(g.inv.open).toBe(true);
    g.input.fire = false;
    g.run(1);
    expect(g.inv.open).toBe(false);
  });

  test('kills drop rounds only for guns the player carries', () => {
    const g = rig();
    for (let i = 0; i < 100; i++) expect(['smg_ammo', 'shells']).not.toContain(g.sim.pickups.roll().id);
  });
});

describe('getting out', () => {
  const inExit = () => {
    const g = rig();
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.input.use = true;
    g.run(0.1);
    g.input.use = false;
    return g;
  };

  test('works after holding out for the whole time', () => {
    const g = inExit();
    expect(g.raid.called?.name).toBe('Exit');
    for (let i = 1; i < RAID.exit.time; i++) {
      // Whoever comes would push them out of the zone.
      g.sim.enemies.clear();
      g.run(1);
    }
    expect(g.raid.state).toBe('on');
    g.run(1.5);
    expect(g.states()).toEqual(['called', 'out']);
  });

  test('is called off when the player stays away', () => {
    const g = inExit();
    g.run(2);
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(3);
    expect(g.states()).toEqual(['called', 'missed']);
  });
});

test('gunfire raises the alarm and running does not', () => {
  const g = rig();
  for (let i = 0; i < 20; i++) { g.sim.noise(v3(), 28, true); g.run(0.2); }
  expect(g.raid.alarm).toBe(0);
  for (let i = 0; i < 40; i++) { g.sim.noise(v3(), 100, true); g.run(0.2); }
  expect(g.states()).toContain('alarm');
});

test('starting over empties the backpack and refills the containers', () => {
  const g = rig();
  g.sim.inventory.pack[0] = newItem('watch');
  g.sim.inventory.cash = 2;
  g.raid.containers[0].items.fill(null);
  g.raid.containers[0].supplies = false;
  expect(g.raid.containers[0].searched).toBe(true);
  g.sim.restart();
  expect(g.sim.inventory.haul()).toEqual([]);
  expect(g.raid.containers[0].searched).toBe(false);
});
