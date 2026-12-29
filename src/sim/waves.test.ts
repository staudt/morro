import { expect, test, vi } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { WAVE_LIST, WAVES } from '../data/waves';
import { boxSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import { Sim } from './sim';
import { waveAt } from './waves';

test('a wave sends everybody in groups, ends when they are dead, and the next one follows', () => {
  const wall = boxSolid(v3(-30, 0, -10), v3(30, 3, -9.5));
  const sim = new Sim(new CollisionWorld([boxSolid(v3(-40, -1, -40), v3(40, 0, 40)), wall]), [{ type: 'player_start', at: [0, 0, 0] }], 3);
  const seen: string[] = [];
  const note = (e: GameEvent) => { if (e.type === 'wave') seen.push(`${e.number} ${e.state}`); };
  sim.health.godMode = true;
  sim.waves.start();
  const input = emptyInput();
  const total = Object.values(WAVE_LIST[0].foes).reduce((a, b) => a + b, 0);
  let most = 0;
  // Counts those an exploding Electrician takes along, too.
  const died = vi.spyOn(sim, 'enemyDied');
  for (let i = 0; i < 120 * 90 && sim.waves.number === 1; i++) {
    sim.step(input);
    sim.drain(note);
    most = Math.max(most, sim.enemies.alive);
    if (i % 240) continue;
    const e = sim.enemies.list.find((o) => o.alive);
    e?.hurt({ amount: 999, zone: 'body', source: 'smg', pos: v3(), dir: v3(0, 0, -1), force: 0, attackId: i });
  }
  expect(died).toHaveBeenCalledTimes(total);
  expect(most).toBeLessThanOrEqual(WAVE_LIST[0].alive);
  expect(seen).toEqual(['1 coming', '1 start', '1 cleared']);
  sim.waves.start();
  sim.step(input);
  expect(sim.waves.state).toBe('fight');
  sim.restart();
  expect(sim.waves.state).toBe('off');
});

test('waves keep growing after the last one of the list, up to a limit', () => {
  const last = WAVE_LIST.length;
  expect(waveAt(last + 1).foes.possessed).toBeGreaterThan(waveAt(last).foes.possessed!);
  expect(waveAt(last + 50).alive).toBe(WAVES.most);
});
