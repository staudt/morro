import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { RAID } from '../data/raid';
import { boxSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import { Sim } from './sim';

const DT = 1 / 120;
const BANK = v3(1, 0, -6);

function rig(facing: number) {
  const world = new CollisionWorld([
    boxSolid(v3(-40, -1, -40), v3(40, 0, 40)),
    boxSolid(v3(10, 0, -5), v3(11, 5, 5)),
  ]);
  const sim = new Sim(world, [
    { type: 'player_start', at: [0, 0, 0] },
    { type: 'extraction', at: [-12, 0, 0], size: [4, 3, 4], name: 'Exit' },
    { type: 'station', at: [24, 0, 0], yard: [20, 0, 0], bank: [BANK.x, BANK.y, BANK.z], checkpoint: [18, 0, 0] },
    { type: 'enemy_spawn', enemy: 'militia', at: [0, 0, -6], yaw: facing, still: true },
  ]);
  sim.health.godMode = true;
  const input = emptyInput(), events: GameEvent[] = [];
  return {
    sim, events, enemy: sim.enemies.list[0],
    run(seconds: number) {
      for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(input);
      sim.drain((e) => events.push(e));
    },
    states: () => events.flatMap((e) => e.type === 'raid' ? [e.state] : []),
  };
}

/** Only somebody under attack calls the station. */
function wound(g: ReturnType<typeof rig>) {
  const { enemy, sim } = g;
  enemy.hurt({ amount: 1, zone: 'body', source: 'revolver', pos: enemy.pos, dir: v3(0, 0, -1), force: 0, attackId: sim.nextAttackId() });
}

function removeWitness(g: ReturnType<typeof rig>) {
  const { enemy, sim } = g;
  enemy.hurt({ amount: enemy.hp + 1, zone: 'head', source: 'fall', pos: enemy.pos,
    dir: v3(0, 0, -1), force: 0, attackId: sim.nextAttackId() });
}

describe('militia station reports', () => {
  test('a missing patrol sends a delayed search to the bank without reporting the player', () => {
    const g = rig(0);
    removeWitness(g);
    g.run(0.25);
    expect(g.states()).not.toContain('reported');
    expect(g.sim.raid.station?.target).toBeNull();
    g.sim.raid.time += RAID.station.missing;
    g.run(0.1);
    expect(g.states()).toContain('missing');
    expect(g.states()).not.toContain('reported');
    expect(g.sim.raid.station?.target).toEqual(BANK);
  });

  test('a witness must stay alive through the radio delay', () => {
    const g = rig(180);
    wound(g);
    g.run(0.25);
    expect(g.states()).not.toContain('reported');
    removeWitness(g);
    g.run(RAID.station.radio + 0.25);
    expect(g.states()).not.toContain('reported');
  });

  test('a team leaves the gate for the missing post, then recalls at dusk', () => {
    const g = rig(0);
    removeWitness(g);
    g.run(0.25);
    g.sim.raid.time += RAID.station.missing;
    g.run(0.25);
    g.sim.raid.time += RAID.station.muster;
    g.run(0.25);
    expect(g.states()).toContain('dispatch');
    const m = g.sim.enemies.list.find((e) => e.alive)!;
    expect(m.hunting).toBe(false);
    expect(m.search.lead).toEqual(BANK);
    expect(m.pos.x).toBeGreaterThan(20);
    g.run(1.5);
    expect(m.pos.x).toBeLessThan(23);
    g.sim.raid.time = RAID.clock.dusk;
    g.run(RAID.station.spacing + 0.25);
    expect(g.sim.enemies.alive).toBe(1);
    expect(m.search.lead).toEqual(v3(20, 0, 0));
  });

  test('occupying the yard delays dispatch without moving the search to the player', () => {
    const g = rig(0);
    removeWitness(g);
    g.run(0.25);
    g.sim.raid.time += RAID.station.missing;
    g.run(0.25);
    g.sim.player.spawn(v3(20, 0, 0), 0);
    g.sim.raid.time += RAID.station.muster;
    g.run(0.25);
    expect(g.sim.enemies.alive).toBe(0);
    g.sim.player.spawn(v3(-7, 0, 0), 0);
    g.sim.raid.time += RAID.station.retry;
    g.run(0.25);
    expect(g.sim.enemies.list.find((e) => e.alive)?.search.lead).toEqual(BANK);
  });

  test('a visible witness reports after the radio delay, until dusk', () => {
    const g = rig(180);
    g.run(RAID.station.radio + 1);
    expect(g.states(), 'seeing somebody is no reason').not.toContain('reported');
    wound(g);
    g.run(RAID.station.radio + 0.5);
    expect(g.states()).toContain('reported');
    expect(g.sim.raid.station?.target).not.toBeNull();
    g.sim.raid.time = RAID.clock.dusk - 0.05;
    g.run(0.1);
    expect(g.sim.raid.station?.target).toBeNull();
  });

  test('the radio relays a sighting, not the new position behind a wall', () => {
    const g = rig(180);
    wound(g);
    g.run(0.8);
    expect(g.enemy.senses.witness?.time).toBeGreaterThan(0);
    g.sim.player.spawn(v3(22, 0, 0), 0);
    g.run(RAID.station.radio + 0.25);
    expect(g.states()).toContain('reported');
    expect(g.sim.raid.station?.target?.x).toBeCloseTo(0);
    g.sim.restart();
    expect(g.sim.raid.station?.target).toBeNull();
    expect(g.sim.enemies.alive).toBe(1);
  });
});
