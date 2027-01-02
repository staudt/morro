import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { SENSES } from '../data/enemies';
import { RAID } from '../data/raid';
import { boxSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import { Sim } from './sim';

const DT = 1 / 120;
const NEST = v3(8, 0, 0), EMERGE = v3(10, 0, 0);

function rig() {
  const world = new CollisionWorld([
    boxSolid(v3(-20, -1, -20), v3(20, 0, 20)),
    boxSolid(v3(3.5, 0, -3), v3(4.5, 4, 3)),
  ]);
  const sim = new Sim(world, [
    { type: 'player_start', at: [0, 0, 0] },
    { type: 'extraction', at: [-12, 0, 0], size: [4, 3, 4], name: 'Exit' },
    { type: 'nest', at: [NEST.x, NEST.y, NEST.z], emergeAt: [EMERGE.x, EMERGE.y, EMERGE.z],
      routes: [[16, 0, 2], [16, 0, -2]] },
  ]);
  const input = emptyInput(), events: GameEvent[] = [];
  return {
    sim, events,
    run(seconds: number) {
      for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(input);
      sim.drain((e) => events.push(e));
    },
  };
}

describe('night nests', () => {
  test('by day a nest sends nobody by itself', () => {
    const g = rig();
    g.sim.lure(NEST, 65);
    g.run(0.5);
    g.sim.raid.time = RAID.clock.night + RAID.nest.delay - 0.2;
    g.run(0.1);
    expect(g.sim.enemies.alive).toBe(0);
    expect(g.events.some((e) => e.type === 'sound' && e.name === 'enemy_groan')).toBe(false);
  });

  test('warns before spawning, then spaces the walkers toward the exit point', () => {
    const g = rig();
    g.sim.raid.time = RAID.clock.night + RAID.nest.delay - 0.1;
    g.run(0.2);
    expect(g.sim.enemies.alive).toBe(0);
    expect(g.events.some((e) => e.type === 'sound' && e.name === 'enemy_groan')).toBe(true);
    g.run(RAID.nest.warning);
    expect(g.sim.enemies.alive).toBe(1);
    expect(g.sim.enemies.list[0].search.lead).toEqual(EMERGE);
    g.run(RAID.nest.spacing);
    expect(g.sim.enemies.alive).toBe(2);
    g.sim.restart();
    expect(g.sim.enemies.alive).toBe(0);
    g.events.length = 0;
    g.run(0.1);
    expect(g.events.some((e) => e.type === 'sound' && e.name === 'enemy_groan')).toBe(false);
  });

  test('after clearing the door a walker patrols the street without a player clue', () => {
    const g = rig();
    g.sim.raid.time = RAID.clock.night + RAID.nest.delay;
    g.run(RAID.nest.warning + SENSES.calmAfter + 1);
    const walker = g.sim.enemies.list[0];
    expect(walker.search.lead.x).toBe(16);
    expect(walker.senses.awareness).toBe('calm');
  });

  test('covering the entrance after the warning cancels the release', () => {
    const g = rig();
    g.sim.raid.time = RAID.clock.night + RAID.nest.delay;
    g.run(DT);
    g.sim.player.spawn(v3(0, 0, 12), Math.PI);
    g.run(RAID.nest.warning + 0.1);
    expect(g.sim.enemies.alive).toBe(0);
    g.sim.player.spawn(v3(), 0);
    g.run(RAID.nest.retry + RAID.nest.warning);
    expect(g.sim.enemies.alive).toBe(1);
  });

  test('a blocked second walker cannot start another group early', () => {
    const g = rig();
    g.sim.raid.time = RAID.clock.night + RAID.nest.delay;
    g.run(RAID.nest.warning + 0.1);
    expect(g.sim.enemies.alive).toBe(1);
    // Jump the raid clock while the first walker still occupies the entrance.
    g.sim.raid.time += RAID.nest.spacing;
    g.run(DT);
    g.run(RAID.nest.retry + RAID.nest.warning + 0.1);
    expect(g.sim.enemies.alive).toBe(1);
  });

  test('a clear view blocks spawning even when facing away', () => {
    const g = rig();
    g.sim.player.spawn(v3(0, 0, 12), Math.PI);
    g.sim.raid.time = RAID.clock.night + RAID.nest.delay - 0.1;
    g.run(RAID.nest.warning + RAID.nest.spacing + 0.2);
    expect(g.sim.enemies.alive).toBe(0);
  });

  test('a full entrance can replace casualties after a wait', () => {
    const g = rig();
    g.sim.raid.time = RAID.clock.night + RAID.nest.delay;
    const advance = (seconds: number) => {
      g.sim.raid.time += seconds;
      g.run(DT);
    };
    for (let i = 0; i < RAID.nest.limit; i++) {
      if (i % RAID.nest.group === 0) {
        advance(RAID.nest.interval);
        advance(RAID.nest.warning);
      } else advance(RAID.nest.spacing);
      // Keep the entrance clear so that only the population limit can block it.
      Object.assign(g.sim.enemies.list[i].pos, v3(14, 0, i));
    }
    expect(g.sim.enemies.alive).toBe(RAID.nest.limit);
    advance(RAID.nest.interval);
    advance(RAID.nest.warning);
    expect(g.sim.enemies.alive).toBe(RAID.nest.limit);
    const enemy = g.sim.enemies.list[0];
    enemy.hurt({ zone: 'head', source: 'revolver', pos: enemy.pos, dir: v3(0, 0, -1),
      force: 0, attackId: g.sim.nextAttackId(), amount: enemy.hp });
    expect(g.sim.enemies.alive).toBe(RAID.nest.limit - 1);
    advance(RAID.nest.retry);
    advance(RAID.nest.warning);
    expect(g.sim.enemies.alive).toBe(RAID.nest.limit);
  });
});
