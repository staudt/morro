import { describe, expect, test } from 'vitest';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { CONTAINERS } from '../data/loot';
import { RAID } from '../data/raid';
import { boxSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import { Sim } from './sim';

const DT = 1 / 120;

function rig() {
  const world = new CollisionWorld([boxSolid(v3(-20, -1, -20), v3(20, 0, 20))]);
  const sim = new Sim(world, [
    { type: 'player_start', at: [0, 0, 0] },
    { type: 'container', at: [0, 0, -1.4], yaw: 180, kind: 'vault' },
    { type: 'extraction', at: [12, 0, 0], size: [4, 3, 4], name: 'Exit' },
  ]);
  const input = emptyInput();
  return {
    sim, input,
    run(seconds: number) {
      for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(input);
    },
    search() {
      input.use = true;
      this.run(CONTAINERS.vault.time + 0.1);
      input.use = false;
      this.run(0.05);
    },
  };
}

describe('bank log contract', () => {
  test('daytime search is insufficient, but a dusk revisit recovers the log', () => {
    const g = rig();
    g.sim.raid.contract = true;
    g.search();
    expect(g.sim.raid.containers[0].opened).toBe(true);
    expect(g.sim.raid.logRecovered).toBe(false);
    g.sim.inventory.close();
    g.sim.raid.containers[0].items.fill(null);
    expect(g.sim.raid.containers[0].searched).toBe(true);
    g.sim.raid.time = RAID.clock.dusk + 0.1;
    g.input.use = true;
    g.run(0.05);
    expect(g.sim.raid.logRecovered).toBe(true);
    g.sim.restart();
    expect(g.sim.raid.logRecovered).toBe(false);
  });

  test('a fresh dusk search awards the log only when completed', () => {
    const g = rig();
    g.sim.raid.contract = true;
    g.sim.raid.time = RAID.clock.dusk + 0.1;
    g.input.use = true;
    g.run(CONTAINERS.vault.time * 0.8);
    expect(g.sim.raid.logRecovered).toBe(false);
    g.run(CONTAINERS.vault.time * 0.3);
    expect(g.sim.raid.logRecovered).toBe(true);
  });

  test('searching at night without opting in gives no contract reward', () => {
    const g = rig();
    g.sim.raid.time = RAID.clock.night + 0.1;
    g.search();
    expect(g.sim.raid.containers[0].opened).toBe(true);
    expect(g.sim.raid.logRecovered).toBe(false);
  });
});
