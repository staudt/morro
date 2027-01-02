import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { HEALTH } from '../data/health';
import { DROP_DROUGHT, PICKUPS } from '../data/pickups';
import { MACHETE } from '../data/weapons';
import { boxSolid } from '../world/convex';
import type { MapEntity } from '../world/mapFormat';
import { CollisionWorld } from '../world/trace';
import { newItem } from './inventory';
import { Sim } from './sim';

const DT = 1 / 120;

function rig(...extra: MapEntity[]) {
  const world = new CollisionWorld([boxSolid(v3(-20, -1, -20), v3(20, 0, 20))]);
  const sim = new Sim(world, [{ type: 'player_start', at: [0, 0, 0] }, ...extra]);
  const input = emptyInput();
  const events: GameEvent[] = [];
  return {
    sim, input, events,
    run(seconds: number) {
      for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(input);
      sim.drain((e) => events.push(e));
    },
    tap(b: 'use' | 'slot4') {
      input[b] = true;
      this.run(0.05);
      input[b] = false;
      this.run(0.05);
    },
    of: (type: GameEvent['type']) => events.filter((e) => e.type === type),
  };
}

describe('pickups', () => {
  test('are left alone when the player has no use for them, and taken once they do', () => {
    const g = rig({ type: 'pickup', at: [0, 0, 0], item: 'plate' });
    g.run(1);
    expect(g.of('pickup')).toHaveLength(0);
    g.sim.health.spare = 1;
    g.run(0.1);
    expect(g.of('pickup')).toHaveLength(1);
    expect(g.sim.health.spare).toBe(2);
  });

  test('placed ones come back, drops do not and vanish in the end', () => {
    const g = rig({ type: 'pickup', at: [0, 0, 0], item: 'plate' });
    g.sim.health.spare = 0;
    g.run(PICKUPS.respawn + 0.5);
    expect(g.sim.health.spare).toBe(2);
    g.sim.pickups.add(newItem('plate'), v3(8, 1, 0));
    expect(g.sim.pickups.items).toHaveLength(2);
    g.run(PICKUPS.life + 0.1);
    expect(g.sim.pickups.items).toHaveLength(1);
  });

  test('a medkit is carried until it is used, and heals past the regeneration cap', () => {
    const g = rig();
    g.sim.pickups.add(newItem('medkit'), v3(0, 1, -0.5));
    g.run(1);
    expect(g.of('pickup')).toHaveLength(0);
    g.tap('use');
    g.tap('slot4');
    // Nothing to heal: it is kept.
    expect(g.sim.inventory.used).toBe(1);
    g.sim.health.health = HEALTH.regenCap;
    g.tap('slot4');
    expect(g.sim.health.health).toBe(HEALTH.regenCap + PICKUPS.amount.medkit);
    expect(g.sim.inventory.used).toBe(0);
  });

  test('bad luck has an end', () => {
    const g = rig();
    let dry = 0;
    let last: number | undefined;
    for (let i = 0; i < 200; i++) {
      g.sim.pickups.drop('possessed', v3(8, 0, 0));
      const newest = g.sim.pickups.items.at(-1)?.id;
      dry = newest === last ? dry + 1 : 0;
      last = newest;
      expect(dry).toBeLessThanOrEqual(DROP_DROUGHT);
    }
  });
});

describe('guarding with the machete', () => {
  const guarding = () => {
    const g = rig();
    g.input.slot3 = true;
    g.run(0.05);
    g.input.slot3 = false;
    g.run(1);
    g.input.ads = true;
    g.run(0.3);
    return g;
  };
  const damage = (g: ReturnType<typeof rig>, z: number, kind: 'melee' | 'bullet') => {
    const before = g.sim.health.armor + g.sim.health.health;
    const result = g.sim.hurtPlayer({ amount: 20, from: v3(0, 1, z), kind, push: 3 });
    return { result, lost: before - g.sim.health.armor - g.sim.health.health };
  };

  test('takes most of a melee hit from the front, and nothing off one from behind or a bullet', () => {
    // Yaw 0 looks along -Z.
    expect(damage(guarding(), -1.5, 'melee')).toEqual({ result: 'guarded', lost: 20 * MACHETE.guard.damage });
    expect(damage(guarding(), 1.5, 'melee')).toEqual({ result: 'hit', lost: 20 });
    expect(damage(guarding(), -1.5, 'bullet')).toEqual({ result: 'hit', lost: 20 });
  });
});

test('mashing the machete gets slower and slower, and stamina only comes back after the last swing', () => {
  const g = rig();
  g.input.slot3 = true;
  g.run(0.05);
  g.input.slot3 = false;
  g.run(1);
  const cuts: { at: number; left: number }[] = [];
  let low = 1;
  for (let i = 0; i < 4 / DT; i++) {
    g.input.fire = i % 12 < 6;
    g.sim.step(g.input);
    const { tacCharge } = g.sim.player;
    g.sim.drain((e) => { if (e.type === 'sound' && e.name === 'machete_swing') cuts.push({ at: g.sim.time, left: tacCharge }); });
    if (cuts.length) expect(tacCharge).toBeLessThanOrEqual(low + 1e-9);
    if (cuts.length) low = tacCharge;
  }
  expect(cuts.slice(0, 4).map((c) => Number(c.left.toFixed(2)))).toEqual([0.6, 0.2, 0, 0]);
  const gaps = cuts.slice(1).map((c, i) => c.at - cuts[i].at);
  expect(gaps[1]).toBeGreaterThan(gaps[0]);
  expect(gaps[2]).toBeGreaterThan(gaps[1]);
  expect(gaps[3]).toBeCloseTo((MACHETE.chainAt - MACHETE.chainStart) / MACHETE.tired[0].pace, 1);
  g.input.fire = false;
  // The running swing and a queued one still finish, and then a full refill.
  g.run(8);
  expect(g.sim.player.tacCharge).toBe(1);
});
