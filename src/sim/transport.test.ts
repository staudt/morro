import { describe, expect, test } from 'vitest';
import { compileNamed } from '../bake/bake';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3, type Vec3 } from '../core/math';
import { RAID } from '../data/raid';
import { boxSolid } from '../world/convex';
import type { MapEntity } from '../world/mapFormat';
import { CollisionWorld } from '../world/trace';
import { Sim, SIM_HZ } from './sim';

const DT = 1 / SIM_HZ;
const { clock, exit, transport } = RAID;
type Stop = Extract<MapEntity, { type: 'extraction' }>;

const landings: Stop[] = [-14, 0, 14].map((x, i) => ({
  type: 'extraction', name: `Landing ${i + 1}`, at: [x, 0, 8], size: [5, 3, 4], boat: [x, 0, 12],
}));
const metro: Stop = {
  type: 'extraction', name: 'Metro', at: [0, 0, -8], size: [5, 3, 4], signal: 'platform', train: [0, 0, -4],
};

function rig(...stops: Stop[]) {
  const world = new CollisionWorld([boxSolid(v3(-24, -1, -20), v3(24, 0, 20))]);
  const sim = new Sim(world, [{ type: 'player_start', at: [0, 0, 0] }, ...stops]);
  const input = emptyInput(), events: GameEvent[] = [];
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) sim.step(input);
    sim.drain((event) => events.push(event));
  };
  const tap = () => {
    input.use = true;
    run(DT);
    input.use = false;
    run(DT);
  };
  return {
    sim, raid: sim.raid, input, run, tap,
    go: (at: Vec3) => sim.player.spawn(at, 0),
    states: () => events.flatMap((event) => event.type === 'raid' ? [event.state] : []),
  };
}

test('each raid picks one boat landing and keeps the Metro through restarts', () => {
  const { sim, raid, go, tap } = rig(metro, ...landings);
  const selected = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const landing = raid.landing!;
    selected.add(landing.name);
    expect(raid.exits).toEqual([expect.objectContaining({ name: metro.name }), landing]);
    expect(landing).toMatchObject({ readyAt: 0, missedAt: -Infinity });
    expect(raid.called).toBeNull();
    const inactive = landings.find(({ name }) => name !== landing.name)!;
    go(v3(...inactive.at));
    tap();
    expect(raid.called).toBeNull();
    landing.readyAt = transport.cooldown;
    landing.missedAt = 0;
    sim.restart();
  }
  expect(selected.size).toBe(landings.length);
});

test('a missed launch returns after the transport cooldown', () => {
  const { raid, go, tap, run, states } = rig(landings[0]);
  const landing = raid.landing!;
  go(landing.pos);
  tap();
  run(exit.time);
  expect(raid.isBoarding(landing)).toBe(true);
  expect(raid.left).toBeCloseTo(transport.wait, 1);
  run(transport.wait + 2 * DT);
  expect(states()).toEqual(['called', 'coming', 'arrived', 'missed']);
  expect(landing.readyAt - landing.missedAt).toBeCloseTo(transport.cooldown);
  expect(raid.outbound(landing)).toBeGreaterThan(0);
  raid.time = landing.readyAt - 0.1;
  tap();
  expect(raid.called).toBeNull();
  run(0.1);
  tap();
  expect(raid.called).toBe(landing);
});

test('walking onto the train and staying leaves with it, and nobody fires once it moves', () => {
  const { raid, sim, input, go, tap, run } = rig(metro);
  const stop = raid.exits[0];
  go(stop.pos);
  tap();
  run(exit.time + 2 * DT);
  expect(raid.on).toBeNull();
  input.yaw = Math.PI;
  input.moveY = 1;
  run(0.5);
  input.moveY = 0;
  expect(raid.on).toBe(stop);
  const mag = sim.weapons.mag;
  input.fire = true;
  run(0.2);
  expect(sim.weapons.mag).toBeLessThan(mag);
  input.fire = false;
  run(transport.countdown);
  expect(raid.aboard).toBe(true);
  const afterDeparture = sim.weapons.mag;
  input.fire = true;
  run(0.2);
  expect(sim.weapons.mag).toBe(afterDeparture);
});

test('boarding the last boat just before expiry settles once after the countdown and ride', () => {
  const { raid, go, tap, run, states } = rig(landings[0]);
  raid.time = clock.departure - 0.1;
  run(DT);
  const [x, y, z] = landings[0].boat!;
  go(v3(x, y + RAID.boat.deck, z - 3));
  run(2 * DT);
  expect(raid.on).toBe(raid.landing);
  expect(raid.aboard).toBe(false);
  run(transport.countdown + transport.ride - 0.25);
  expect(raid.time).toBe(clock.departure);
  expect(raid.aboard).toBe(true);
  expect(raid.state).toBe('on');
  expect(states()).toEqual(['final']);
  run(0.3);
  expect(raid.state).toBe('out');
  run(2);
  tap();
  expect(states()).toEqual(['final', 'out']);
});

describe('boarding in Rio', () => {
  const map = compileNamed('rio'), exits = map.entities.filter((e) => e.type === 'extraction');
  /** Only what stands around a stop, or the whole town's paths would be worked out each time. */
  const around = (x: number, z: number) => new CollisionWorld(map.solids.filter(({ faces }) => {
    const points = faces.flatMap((f) => f.points), R = 14;
    return points.some((p) => p.x > x - R) && points.some((p) => p.x < x + R) && points.some((p) => p.z > z - R) && points.some((p) => p.z < z + R);
  }));
  /** Called and docked at this stop, with the player at `from`. */
  const docked = (name: string, from: Vec3, yaw: number) => {
    const world = around(from.x, from.z);
    const sim = new Sim(world, [{ type: 'player_start', at: [from.x, from.y, from.z] }, ...exits.filter((e) => e.name === name)], 1, undefined, undefined, map.sea);
    const { raid, player } = sim, stop = raid.exits.find((e) => e.name === name)!;
    const input = { ...emptyInput(), yaw };
    const run = (seconds: number, held: Partial<typeof input> = {}) => {
      for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) sim.step({ ...input, ...held });
      sim.drain(() => {});
    };
    player.spawn(stop.pos, yaw);
    run(0.1);
    run(0.1, { use: true });
    expect(raid.called).toBe(stop);
    // The berth stays shut until the ride is there.
    player.spawn(from, yaw);
    run(2, { moveY: 1, jump: true });
    expect(player.fellOut).toBe(false);
    player.spawn(from, yaw);
    raid.left = 0.05;
    run(0.1);
    return { world, sim, raid, player, run, stop };
  };
  const stops: [string, Vec3, number][] = [
    ['Metro', v3(-20, -8, 85), Math.PI],
    ['Pier', v3(71, -2.8, 220), -Math.PI / 2],
    ['West beach', v3(-220, -5.3, 202.5), Math.PI],
    ['Harbour quay', v3(168, -2.8, 198), Math.PI],
  ];

  test.each(stops)('%s: walk or climb on, stay, and leave', (name, from, yaw) => {
    const { raid, run, stop } = docked(name, from, yaw);
    for (let i = 0; i < 40 && !raid.on; i++) run(0.1, { moveY: 1, jump: i % 4 === 0 && name !== 'Metro' });
    expect(raid.on).toBe(stop);
    run(transport.countdown + 0.1);
    expect(raid.aboard).toBe(true);
    run(transport.ride);
    expect(raid.state).toBe('out');
  });

  test.each(stops)('%s: the possessed come on board, and stay behind when it leaves', (name, from, yaw) => {
    const { raid, player, run, stop, sim } = docked(name, from, yaw);
    for (let i = 0; i < 40 && !raid.on; i++) run(0.1, { moveY: 1, jump: i % 4 === 0 && name !== 'Metro' });
    sim.health.godMode = true;
    const e = sim.enemies.spawn('possessed', from, yaw, { hunting: true })!;
    run(6);
    // In the train's doorway one can be reached from the platform.
    if (name !== 'Metro') expect(stop.dock!.holds(e.pos)).toBe(true);
    expect(Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z)).toBeLessThan(2);
    run(transport.countdown - 5.9);
    expect(raid.aboard).toBe(true);
    expect(e.alive).toBe(true);
    expect(stop.dock!.holds(e.pos)).toBe(false);
  });

  test.each(stops)('%s: stepping off sends it away and leaves the player on firm ground', (name, from, yaw) => {
    const { world, raid, player, run } = docked(name, from, yaw);
    for (let i = 0; i < 40 && !raid.on; i++) run(0.1, { moveY: 1, jump: i % 4 === 0 && name !== 'Metro' });
    for (let i = 0; i < 40 && raid.on; i++) run(0.1, { yaw: yaw + Math.PI, moveY: 1, jump: i % 4 === 0 && name !== 'Metro' });
    expect(raid.on).toBeNull();
    expect(raid.called).toBeNull();
    run(1);
    expect(raid.aboard).toBe(false);
    expect(player.grounded).toBe(true);
    expect(Math.hypot(player.pos.x - from.x, player.pos.z - from.z)).toBeLessThan(6);
    expect(world.movers).toHaveLength(0);
  });
});
