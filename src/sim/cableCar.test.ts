import { describe, expect, test } from 'vitest';
import { emptyInput } from '../core/input';
import { CABLEWAY as C } from '../data/cableway';
import { compileMap } from '../world/compile';
import { CollisionWorld } from '../world/trace';
import { Sim } from './sim';

const DT = 1 / 120;
/** Along -Z over open ground. */
const map = compileMap({
  blocks: [{ shape: 'box', at: [0, -1, 0], size: [60, 1, 160], tex: 'favela_concrete' }], entities: [{ type: 'player_start', at: [20, 0, 0] }],
  cableway: { stations: [{ at: [0, 0, 50], deck: 3 }, { at: [0, 0, -50], deck: 3 }] },
});

/** One for all tests: working out where one can walk takes a while. */
const sim = new Sim(new CollisionWorld(map.solids), map.entities, 1, undefined, map.cableway);

function rig() {
  sim.restart();
  const input = emptyInput(), cars = sim.cars!, [cabin] = cars.cabins;
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      sim.step(input);
      each?.();
    }
    sim.drain(() => {});
  };
  return {
    input, cars, cabin, run, player: sim.player,
    board: () => { sim.player.spawn({ x: cabin.pos.x, y: cabin.pos.y + 0.01, z: cabin.pos.z }, 0); run(0.1); },
    /** On its way, at full speed. */
    leave: () => run(cars.waiting + 10),
  };
}

describe('the cable car', () => {
  test('runs all the way and back, the two cabins passing in the middle', () => {
    const { cars, run } = rig(), [a, b] = cars.cabins, { length } = cars.route;
    let most = 0, met = false;
    run(C.wait + cars.ride + 1, () => {
      most = Math.max(most, a.at);
      expect(a.at + b.at).toBeCloseTo(length);
      if (Math.abs(a.at - b.at) < 0.1) met = true;
    });
    expect(most).toBeCloseTo(length);
    expect(met).toBe(true);
    run(C.wait + cars.ride);
    expect(a.at).toBeCloseTo(0);
  });

  test('takes a passenger along without moving them about inside', () => {
    const { cars, cabin, run, player, board } = rig();
    board();
    const x = player.pos.x - cabin.pos.x, z = player.pos.z - cabin.pos.z;
    run(C.wait + cars.ride, () => {
      expect(player.grounded).toBe(true);
      expect(player.speed).toBeLessThan(0.01);
      expect(player.pos.x - cabin.pos.x).toBeCloseTo(x);
      expect(player.pos.y - cabin.pos.y).toBeCloseTo(0, 2);
      expect(player.pos.z - cabin.pos.z).toBeCloseTo(z);
      // Drawn between its last two places, like the cabin.
      expect(player.pos.z - player.prevPos.z).toBeCloseTo(cabin.pos.z - cabin.prev.z);
    });
    expect(player.pos.z).toBeCloseTo(-50, 1);
  });

  test('a jump inside lands where it started', () => {
    const { cars, cabin, run, player, input, board, leave } = rig();
    board();
    leave();
    const z = player.pos.z - cabin.pos.z;
    input.jump = true;
    run(0.1);
    input.jump = false;
    expect(player.grounded).toBe(false);
    run(1);
    expect(player.grounded).toBe(true);
    expect(cars.rider).toBe(0);
    expect(player.pos.z - cabin.pos.z).toBeCloseTo(z, 1);
  });

  test('whoever jumps out keeps its speed', () => {
    const { cars, cabin, run, player, input, board, leave } = rig();
    board();
    leave();
    // Out of the doorway, to the right.
    input.yaw = -Math.PI / 2;
    input.moveY = 1;
    run(0.15);
    input.jump = true;
    run(DT);
    input.jump = false;
    for (let i = 0; i < 60 && cars.rider === 0; i++) run(DT);
    expect(cars.rider).toBe(-1);
    expect(player.grounded).toBe(false);
    expect(cabin.vel.z).toBeCloseTo(-C.speed, 1);
    expect(player.vel.z).toBeCloseTo(-C.speed, 0);
    expect(player.vel.x).toBeGreaterThan(3);
    input.moveY = 0;
    run(3);
    expect(player.pos.y).toBeCloseTo(0, 2);
    expect(player.speed).toBe(0);
  });

  test('can be landed on, and carries on from there', () => {
    const { cars, cabin, run, player, leave } = rig();
    leave();
    player.spawn({ x: cabin.pos.x, y: cabin.pos.y + 3.5, z: cabin.pos.z - 0.6 }, 0);
    player.grounded = false;
    player.state = 'air';
    run(1);
    expect(cars.rider).toBe(0);
    expect(player.grounded).toBe(true);
    expect(player.speed).toBeLessThan(0.01);
    const z = player.pos.z - cabin.pos.z;
    run(1);
    expect(player.pos.z - cabin.pos.z).toBeCloseTo(z);
  });

  test('climbing out over the wall goes along with it', () => {
    const { cars, cabin, run, player, input, board, leave } = rig();
    board();
    leave();
    let climbed = false;
    input.moveY = 1;
    // Up to the wall in front.
    run(1);
    input.jump = true;
    run(0.25, () => {
      input.jump = false;
      if (player.state !== 'mantle') return;
      climbed = true;
      expect(cars.rider).toBe(0);
      expect(Math.abs(player.pos.z - cabin.pos.z)).toBeLessThan(2.5);
    });
    expect(climbed).toBe(true);
  });

  test('leaves nobody behind it with speed they never had', () => {
    const { cars, run, player, board, leave } = rig();
    board();
    leave();
    sim.respawn();
    run(0.1);
    expect(cars.rider).toBe(-1);
    expect(player.speed).toBe(0);
    expect(player.pos.x).toBeCloseTo(20);
  });
});
