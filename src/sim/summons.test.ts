import { expect, test } from 'vitest';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { RAID } from '../data/raid';
import { boxSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import { Sim } from './sim';
import { wanted } from './summons';

/** A stop called from the other side of a wall, which hides the nest, at this time of the raid. */
function called(time: number, before?: (sim: Sim) => void) {
  const world = new CollisionWorld([
    boxSolid(v3(-30, -1, -20), v3(30, 0, 20)),
    boxSolid(v3(3.5, 0, -20), v3(4.5, 4, 14)),
  ]);
  const sim = new Sim(world, [
    { type: 'player_start', at: [-12, 0, -8] },
    { type: 'extraction', at: [-12, 0, -8], size: [4, 3, 4], name: 'Exit' },
    { type: 'nest', at: [20, 0, -8], emergeAt: [20, 0, -2], routes: [[16, 0, 2], [16, 0, -2]] },
  ]);
  const input = emptyInput();
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 120); i++) sim.step(input); };
  sim.health.godMode = true;
  sim.raid.time = time;
  before?.(sim);
  run(0.1);
  input.use = true;
  run(0.1);
  input.use = false;
  expect(sim.raid.called).not.toBeNull();
  return { sim, run };
}

test('the darker it is, the more a call brings', () => {
  const { dusk, night, finalCall } = RAID.clock;
  const counts = [0, dusk, night, finalCall].map(wanted);
  for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
  const { sim, run } = called(0);
  run(45);
  expect(sim.enemies.alive).toBe(wanted(0));
});

test('they come to the stop rather than to the player', () => {
  const { sim, run } = called(0);
  sim.player.spawn(v3(-28, 0, 18), 0);
  run(RAID.answer.delay + RAID.nest.warning + 0.5);
  expect(sim.enemies.list).toHaveLength(1);
  expect(sim.enemies.list[0].search.lead).toEqual(sim.raid.exits[0].pos);
});

test('those already fighting there count, so fewer are sent', () => {
  const { sim, run } = called(0, (s) => {
    for (let i = 0; i < wanted(0) - 1; i++) s.enemies.spawn('possessed', v3(-16, 0, -12 + 3 * i), 0, { hunting: true });
  });
  run(45);
  expect(sim.enemies.alive).toBe(wanted(0));
});

test('nobody more comes once the ride has left', () => {
  const { sim, run } = called(0);
  run(1);
  sim.raid.called = null;
  run(30);
  expect(sim.enemies.alive).toBe(0);
});
