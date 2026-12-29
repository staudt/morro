import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { SIZES } from '../data/enemies';
import { CONTAINERS, LOOT, type LootId } from '../data/loot';
import { MAPS } from '../data/maps';
import { RAID } from '../data/raid';
import { compileMap } from '../world/compile';
import { boxSolid } from '../world/convex';
import type { MapEntity } from '../world/mapFormat';
import { FlowField, NavGrid } from '../world/nav';
import { CollisionWorld } from '../world/trace';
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
    expect(g.raid.backpack).toHaveLength(0);
    g.run(time * 0.3);
    const found = g.raid.backpack.length;
    expect(found).toBeGreaterThan(0);
    g.run(time * 2);
    expect(g.raid.backpack).toHaveLength(found);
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

test('a full backpack keeps the most valuable things', () => {
  const { raid } = rig();
  for (let i = 0; i < RAID.slots; i++) raid.take('coffee');
  raid.take('watch');
  raid.take('coffee');
  expect(raid.backpack).toHaveLength(RAID.slots);
  expect(raid.worth).toBe(LOOT.watch.value + (RAID.slots - 1) * LOOT.coffee.value);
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
  g.input.use = true;
  g.run(CONTAINERS.drawer.time + 0.2);
  g.sim.restart();
  expect(g.raid.backpack).toHaveLength(0);
  expect(g.raid.containers[0].searched).toBe(false);
  expect(g.raid.containers[0].finds.every((id: LootId) => id in LOOT)).toBe(true);
});

test('everything in the district can be walked to from every start', () => {
  const map = compileMap(MAPS.sereno);
  expect(map.errors).toEqual([]);
  const world = new CollisionWorld(map.solids);
  const nav = new NavGrid(world), field = new FlowField(nav);
  const lost: string[] = [];
  const check = (f: FlowField, e: MapEntity, ahead = 0) => {
    const yaw = ((('yaw' in e && e.yaw) || 0) * Math.PI) / 180;
    if (f.distance(v3(e.at[0] - Math.sin(yaw) * ahead, e.at[1], e.at[2] - Math.cos(yaw) * ahead)) === Infinity) lost.push(`${e.type} ${e.at}`);
  };
  const [start] = map.entities.filter((e) => e.type === 'player_start');
  field.setGoal(v3(...start.at));
  field.finish();
  for (const e of map.entities) if (e.type !== 'light') check(field, e, e.type === 'container' ? 0.8 : 0);
  const giant = new FlowField(new NavGrid(world, SIZES.giant, SIZES.giant.climbs));
  giant.setGoal(v3(...start.at));
  giant.finish();
  for (const e of map.entities) if (e.type === 'enemy_spawn' && e.enemy === 'bruiser') check(giant, e);
  expect(lost).toEqual([]);
});
