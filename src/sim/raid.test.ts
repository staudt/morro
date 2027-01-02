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
/** How long a ride waits under somebody's feet. */
const STAY = RAID.transport.countdown;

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

test('fast forward crosses sunset once and preserves the whole last rescue', () => {
  const g = rig();
  try {
    RAID.debug.speed = 60;
    g.raid.time = RAID.clock.dusk - 1;
    g.run(0.1);
    expect(g.raid.time).toBeCloseTo(RAID.clock.dusk + 5);
    expect(g.sim.time).toBeCloseTo(0.1);
    expect(g.states()).toEqual(['dusk']);
    g.raid.time = RAID.clock.finalCall - 0.01;
    g.run(DT);
    expect(g.raid.time).toBe(RAID.clock.finalCall);
    expect(RAID.debug.speed).toBe(1);
    expect(g.raid.finalRescue).toBe(true);
    g.run(1);
    expect(g.raid.time).toBeCloseTo(RAID.clock.finalCall + 1);
  } finally {
    RAID.debug.speed = 1;
  }
});

describe('authored sleepers', () => {
  const sleeper = () => {
    const g = rig({ type: 'enemy_spawn', enemy: 'possessed', at: [0, 0, -8], yaw: 180, dormant: true });
    return { ...g, enemy: g.sim.enemies.list[0] };
  };

  test('stays down in daylight even in sight', () => {
    const g = sleeper();
    g.run(1);
    expect(g.enemy.dormant).toBe(true);
    expect(g.enemy.state).toBe('lie');
  });

  test.each([true, false])('wakes to a 30 m noise from player=%s', (fromPlayer) => {
    const g = sleeper();
    g.sim.noise(v3(0, 0, -5), 30, fromPlayer, undefined, fromPlayer ? undefined : 'scavenger');
    g.run(0.05);
    expect(g.enemy.dormant).toBe(false);
    expect(g.enemy.state).toBe('rise');
    expect(g.enemy.search.lead).toEqual(v3(0, 0, -5));
    g.run(1);
    expect(g.enemy.standing).toBe(true);
  });

  test('wakes when the player approaches within a metre', () => {
    const g = sleeper();
    g.sim.player.spawn(v3(0, 0, -7.1), 0);
    g.run(RAID.sleeper.check + DT);
    expect(g.enemy.dormant).toBe(false);
  });

  test('a single nearby drawer noise stirs it without waking it', () => {
    const g = rig({ type: 'enemy_spawn', enemy: 'possessed', at: [3, 0, -1.4], dormant: true });
    const enemy = g.sim.enemies.list[0];
    g.input.use = true;
    g.run(0.1);
    g.input.use = false;
    g.run(0.1);
    expect(enemy.dormant).toBe(true);
    expect(enemy.state).toBe('lie');
    expect(enemy.anim.speed).toBeGreaterThan(RAID.sleeper.idleRate);
    expect(g.events.some((e) => e.type === 'sound' && e.name === 'enemy_groan')).toBe(true);
  });

  test('dusk takes an undisturbed sleeper to the street rather than revealing the player', () => {
    const g = rig({ type: 'enemy_spawn', enemy: 'possessed', at: [0, 0, -8], dormant: true, emergeAt: [4, 0, -8] });
    g.raid.time = RAID.clock.dusk + RAID.sleeper.stagger;
    g.run(0.05);
    const [enemy] = g.sim.enemies.list;
    expect(enemy.dormant).toBe(false);
    expect(enemy.search.lead).toEqual(v3(4, 0, -8));
  });

  test('killing a sleeper keeps it on the floor through sunset', () => {
    const g = sleeper();
    g.enemy.hurt({ zone: 'head', source: 'revolver', pos: g.enemy.pos, dir: v3(0, 0, -1),
      force: 0, attackId: g.sim.nextAttackId(), amount: g.enemy.hp });
    g.raid.time = RAID.clock.night;
    g.run(1);
    expect(g.enemy.state).toBe('dead');
    expect(g.enemy.anim.clip).toBe('DownIdle');
    expect(g.enemy.anim.speed).toBe(0);
  });

  test('a passing human wakes a sleeper without the player nearby', () => {
    const g = sleeper();
    g.sim.enemies.spawn('scavenger', v3(1, 0, -8), 0, { hunting: false });
    g.run(RAID.sleeper.check + DT);
    expect(g.enemy.dormant).toBe(false);
    expect(g.enemy.search.lead.x).toBeCloseTo(1, 1);
  });
});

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

  test('a gun the player has already only gives its rounds, on the ground and in a container', () => {
    const g = rig(), { weapons, pickups } = g.sim;
    g.sim.raid.containers[0].items.fill(null);
    g.sim.raid.containers[0].supplies = false;
    pickups.add({ ...newItem('revolver'), mag: 4 }, v3(0, 1, -0.6));
    const had = weapons.reserveOf('revolver');
    g.run(1);
    g.tap('use');
    expect(weapons.reserveOf('revolver')).toBe(had + 4);
    expect(weapons.slots.map((s) => s?.id)).toEqual(['revolver', 'rifle', 'machete']);
    expect(pickups.items.map((p) => p.item.mag)).toEqual([0]);
    g.run(0.1);
    expect(g.sim.inventory.target).toBeNull();

    const b = opened('rifle', 'watch'), spare = b.sim.weapons.reserveOf('rifle');
    b.order({ do: 'move', from: { at: 'box', i: 0 }, to: { at: 'pack', i: 0 } });
    expect([b.inv.pack[0], b.box.items[0]?.mag]).toEqual([null, 0]);
    expect(b.sim.weapons.reserveOf('rifle')).toBe(spare + 5);
    // Nor by swapping another one for it.
    b.order({ do: 'move', from: { at: 'gun', i: 0 }, to: { at: 'box', i: 0 } });
    expect(b.guns()).toEqual(['revolver', 'rifle', 'machete']);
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

  test('the signal is answered first, then the ride arrives and leaves with whoever stays', () => {
    const g = inExit();
    expect(g.raid.called?.name).toBe('Exit');
    g.run(RAID.exit.signal - 0.2);
    expect(g.states()).toEqual(['called']);
    g.run(0.3);
    expect(g.states()).toEqual(['called', 'coming']);
    g.run(RAID.exit.travel);
    expect(g.states()).toEqual(['called', 'coming', 'arrived']);
    g.run(STAY - 0.3);
    expect(g.raid.state).toBe('on');
    g.run(0.3);
    expect(g.states()).toEqual(['called', 'coming', 'arrived', 'out']);
  });

  test('stepping out during the countdown misses the ride', () => {
    const g = inExit();
    g.run(RAID.exit.time + STAY - 0.5);
    expect(g.raid.on?.name).toBe('Exit');
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(0.05);
    expect(g.states()).toEqual(['called', 'coming', 'arrived', 'missed']);
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(STAY + 1);
    expect(g.raid.state).toBe('on');
  });

  test('getting on just before it would leave is in time', () => {
    const g = inExit();
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(RAID.exit.time + RAID.exit.board - 0.2);
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(STAY + 0.2);
    expect(g.raid.state).toBe('out');
  });

  test('calling does not create enemies or raise the alarm', () => {
    const g = inExit();
    g.run(RAID.exit.time + 0.1);
    expect(g.sim.enemies.alive).toBe(0);
    expect(g.raid.alarm).toBe(0);
    expect(g.raid.raised).toBe(0);
  });

  test('the pickup arrives even if the player leaves and can be boarded on return', () => {
    const g = inExit();
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(RAID.exit.time + 0.1);
    expect(g.raid.boarding).toBe(true);
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(STAY + 0.1);
    expect(g.states()).toEqual(['called', 'coming', 'arrived', 'out']);
  });

  test('a missed pickup cools down only its own exit', () => {
    const g = rig({ type: 'extraction', at: [-12, 0, 0], size: [4, 3, 4], name: 'Other' });
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.tap('use');
    g.sim.player.spawn(v3(-12, 0, 0), 0);
    g.run(RAID.exit.time + RAID.exit.board + 0.1);
    expect(g.states()).toEqual(['called', 'coming', 'arrived', 'missed']);
    const [first, other] = g.raid.exits;
    expect(first.readyAt).toBeGreaterThan(g.raid.time);
    expect(other.readyAt).toBeLessThanOrEqual(g.raid.time);
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(0.05);
    g.tap('use');
    expect(g.raid.called).toBeNull();
    g.sim.player.spawn(v3(-12, 0, 0), 0);
    g.run(0.05);
    g.tap('use');
    expect(g.raid.called).toBe(other);
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(0.05);
    g.tap('use');
    expect(g.raid.called).toBe(other);
  });

  test('restart clears pickup and cooldown state', () => {
    const g = inExit();
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(RAID.exit.time + RAID.exit.board + 0.1);
    expect(g.raid.exits[0].readyAt).toBeGreaterThan(g.raid.time);
    g.sim.restart();
    expect(g.raid.called).toBeNull();
    expect(g.raid.boarding).toBe(false);
    expect(g.raid.exits[0].readyAt).toBe(0);
  });

  test('a missed stop accepts another signal once its cooldown expires', () => {
    const g = inExit();
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(RAID.exit.time + RAID.exit.board + RAID.exit.cooldown);
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(0.05);
    g.tap('use');
    expect(g.states()).toEqual(['called', 'coming', 'arrived', 'missed', 'called']);
  });

  test('an open backpack does not stop the ride from leaving', () => {
    const g = inExit();
    g.tap('bag');
    g.run(RAID.exit.time + STAY + 0.1);
    expect(g.sim.inventory.open).toBe(false);
    expect(g.raid.state).toBe('out');
  });
});

describe('final rescue', () => {
  test('final service overrides cooldown and requires boarding before departure', () => {
    const g = rig();
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.raid.exits[0].readyAt = RAID.clock.departure + RAID.exit.cooldown;
    g.raid.time = RAID.clock.finalCall - 0.1;
    g.run(0.2);
    expect(g.raid.finalRescue).toBe(true);
    g.raid.time = RAID.clock.departure - RAID.exit.board + 0.1;
    g.run(0.1);
    expect(g.raid.on).toBe(g.raid.exits[0]);
    expect(g.raid.state).toBe('on');
    g.run(STAY);
    expect(g.raid.state).toBe('out');
  });

  test('getting on in the last moment holds the departure, and stepping off ends the raid', () => {
    const g = rig();
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.raid.time = RAID.clock.departure - 0.1;
    g.run(1);
    expect(g.raid.time).toBe(RAID.clock.departure);
    expect(g.raid.state).toBe('on');
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(0.05);
    expect(g.raid.state).toBe('expired');
  });

  test('a ride that left during the last rescue does not come back', () => {
    const g = rig();
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.raid.time = RAID.clock.departure - RAID.exit.board + 0.1;
    g.run(1);
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(0.05);
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(5);
    expect(g.raid.on).toBeNull();
    expect(g.raid.isCalled(g.raid.exits[0])).toBe(false);
    expect(g.raid.state).toBe('on');
  });

  test('being away at the last departure loses the raid', () => {
    const g = rig();
    g.sim.health.godMode = true;
    g.raid.time = RAID.clock.departure - 0.1;
    g.run(0.2);
    expect(g.raid.state).toBe('expired');
    expect(g.states()).not.toContain('out');
    g.tap('use');
    expect(g.raid.state).toBe('expired');
    g.sim.restart();
    expect(g.raid.state).toBe('on');
    expect(g.raid.time).toBe(0);
    expect(g.raid.finalRescue).toBe(false);
    expect(g.raid.on).toBeNull();
  });

  test('a late call cannot postpone departure', () => {
    const g = rig();
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.raid.time = RAID.clock.departure - RAID.exit.time - 0.1;
    g.tap('use');
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(RAID.exit.time + 0.2);
    expect(g.raid.state).toBe('expired');
    expect(g.states()).not.toContain('out');
  });

  test('final service permits boarding at a different exit from the regular call', () => {
    const g = rig({ type: 'extraction', at: [-12, 0, 0], size: [4, 3, 4], name: 'Other' });
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.tap('use');
    g.sim.player.spawn(v3(-12, 0, 0), 0);
    g.raid.time = RAID.clock.departure - RAID.exit.board + 0.1;
    g.run(0.05);
    expect(g.raid.on?.name).toBe('Other');
    g.run(STAY);
    expect(g.raid.state).toBe('out');
  });

  test('a regular boarding window continues through final departure', () => {
    const g = rig();
    g.sim.health.godMode = true;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.tap('use');
    g.sim.player.spawn(v3(0, 0, 10), 0);
    g.run(RAID.exit.time);
    expect(g.raid.boarding).toBe(true);
    g.raid.time = RAID.clock.finalCall - 0.1;
    g.run(0.2);
    expect(g.raid.finalRescue).toBe(true);
    g.raid.time = RAID.clock.departure - 0.2;
    g.sim.player.spawn(v3(12, 0, 0), 0);
    g.run(0.1);
    expect(g.raid.on).toBe(g.raid.exits[0]);
    g.run(STAY);
    expect(g.raid.state).toBe('out');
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
