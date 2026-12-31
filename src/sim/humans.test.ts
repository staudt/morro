import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import type { EnemyKind } from '../data/enemies';
import { HUMAN_GUNS, PROWL, type HumanGun } from '../data/humans';
import { boxSolid, type ConvexSolid } from '../world/convex';
import type { MapEntity } from '../world/mapFormat';
import { CollisionWorld } from '../world/trace';
import type { Enemy } from './enemy';
import { Sim } from './sim';
import type { PlayerHit } from './types';

const DT = 1 / 120;
const FLOOR = boxSolid(v3(-25, -1, -25), v3(25, 0, 25));

/** The player at the origin looking along -Z. Everybody else looks at them unless told otherwise. */
function rig(solids: ConvexSolid[] = [], seed = 1, entities: MapEntity[] = []) {
  const sim = new Sim(new CollisionWorld([FLOOR, ...solids]), [{ type: 'player_start', at: [0, 0, 0] }, ...entities], seed);
  sim.health.godMode = true;
  const input = emptyInput(), hits: PlayerHit[] = [], events: GameEvent[] = [];
  const hurtPlayer = sim.hurtPlayer.bind(sim);
  sim.hurtPlayer = (hit) => {
    hits.push(hit);
    return hurtPlayer(hit);
  };
  return {
    sim, input, hits, events,
    run(seconds: number, until?: () => boolean) {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        sim.step(input);
        sim.drain((e) => events.push(e));
        if (until?.()) return true;
      }
      return false;
    },
    add(kind: EnemyKind, x: number, z: number, o: { hunting?: boolean; yaw?: number; gun?: HumanGun; roams?: boolean } = {}): Enemy {
      const e = sim.enemies.spawn(kind, v3(x, 0, z), o.yaw ?? Math.PI, { hunting: o.hunting ?? false, roams: o.roams })!;
      if (o.gun) e.dress!.gun = o.gun;
      return e;
    },
  };
}
const shotsBy = (events: GameEvent[]) => events.filter((e) => e.type === 'sound' && Object.values(HUMAN_GUNS).some((g) => g.sound === e.name)).length;

describe('Gangster', () => {
  test('shoots on sight with every gun, and a player who runs across takes less', () => {
    for (const gun of ['smg', 'shotgun', 'revolver'] as const) {
      let still = 0, running = 0;
      for (let seed = 1; seed <= 2; seed++) {
        for (const runs of [false, true]) {
          const g = rig([], seed);
          g.add('gangster', 0, -7, { gun });
          g.run(4, () => {
            const t = g.sim.time % 2;
            g.input.sprint = runs;
            g.input.moveY = runs ? 1 : 0;
            g.input.yaw = t < 1 ? Math.PI / 2 : -Math.PI / 2;
            return false;
          });
          const sum = g.hits.reduce((a, h) => a + h.amount, 0);
          if (runs) running += sum;
          else still += sum;
        }
      }
      expect(still, gun).toBeGreaterThan(30);
      expect(running, gun).toBeLessThan(still * 0.6);
    }
  });

  test('brings the others, and none of them shoots a friend', () => {
    const g = rig();
    const gang = [g.add('gangster', 0, -10), g.add('gangster', 0, -12.5, { yaw: 0 }), g.add('gangster', 1, -15, { yaw: 0 })];
    g.run(14);
    expect(gang.every((e) => e.roused)).toBe(true);
    expect(gang.map((e) => e.hp)).toEqual(gang.map((e) => e.def.hp));
    expect(shotsBy(g.events)).toBeGreaterThan(3);
  });

  test('leaves calm possessed alone, but shoots one that comes for him', () => {
    const g = rig();
    g.sim.player.spawn(v3(0, 0, 20), 0);
    const e = g.add('gangster', 0, -12, { yaw: 0, gun: 'smg' }), p = g.add('possessed', 0, -22, { yaw: 0 });
    g.run(4);
    expect([e.rival, p.rival]).toEqual([null, null]);
    p.yaw = Math.PI;
    expect(g.run(4, () => p.rival === e)).toBe(true);
    expect(g.run(12, () => !p.alive)).toBe(true);
  });
});

describe('Scavenger', () => {
  const drawer: MapEntity[] = [
    { type: 'container', at: [-8, 0, -8], yaw: 180, kind: 'drawer' }, { type: 'extraction', at: [20, 0, 20], size: [2, 2, 2], name: 'Exit' },
  ];

  test('empties containers, and whoever kills him gets what was in them', () => {
    const g = rig([], 3, drawer);
    g.sim.player.spawn(v3(18, 0, 18), Math.PI);
    const e = g.add('scavenger', -14, -14, { yaw: 0, roams: true }), [box] = g.sim.raid.containers;
    const held = box.items.filter((it) => it);
    expect(g.run(90, () => e.anim.clip === 'Loot')).toBe(true);
    expect(g.run(20, () => box.searched)).toBe(true);
    expect(e.carried.slice(-held.length)).toEqual(held);
    e.hurt({ amount: 500, zone: 'body', source: 'smg', pos: v3(), dir: v3(0, 0, 1), force: 0, attackId: 1 });
    const lying = g.sim.pickups.items.map((i) => i.item);
    expect(lying).toEqual(expect.arrayContaining([...e.carried]));
    expect(lying.some((it) => it.id === 'rifle')).toBe(true);
  });

  test('hides without a sound and only shoots once somebody comes close', () => {
    const g = rig([boxSolid(v3(-3, 0, -13), v3(3, 3, -12.5)), boxSolid(v3(6, 0, -10), v3(6.5, 3, -4))], 2);
    const e = g.add('scavenger', 3.8, -11);
    expect(g.run(6, () => e.senses.awareness !== 'calm')).toBe(true);
    g.run(1);
    expect(g.run(12, () => e.anim.clip.endsWith('Hide'))).toBe(true);
    expect(g.events.some((s) => s.type === 'sound' && s.name === 'human_alert')).toBe(false);
    const eye = () => v3(g.sim.player.pos.x, g.sim.player.eye, g.sim.player.pos.z);
    expect(g.sim.sees(eye(), v3(e.pos.x, 1, e.pos.z))).toBe(false);
    expect(shotsBy(g.events)).toBe(0);
    // Around the corner, into the open next to him.
    g.sim.player.spawn(v3(e.pos.x, 0, e.pos.z + 5), 0);
    expect(g.run(5, () => shotsBy(g.events) > 0)).toBe(true);
  });

  test('runs when he is found or shot, and gets out of sight without shooting', () => {
    for (const shot of [true, false]) {
      let shots = 0, hidden = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const g = rig([boxSolid(v3(-9, 0, -16), v3(-3, 3, -15.5)), boxSolid(v3(4, 0, -17), v3(10, 3, -16.5))], seed);
        const e = g.add('scavenger', 0, -12, { hunting: !shot, yaw: shot ? 0 : Math.PI });
        if (shot) e.hurt({ amount: 36, zone: 'body', source: 'revolver', pos: v3(0, 1, -12), dir: v3(0, 0, -1), force: 2, attackId: 1 });
        g.run(6);
        shots += shotsBy(g.events);
        if (!g.sim.sees(v3(0, g.sim.player.eye, 0), v3(e.pos.x, 1.2, e.pos.z))) hidden++;
      }
      expect(shots, `shot ${shot}`).toBe(0);
      expect(hidden, `shot ${shot}`).toBeGreaterThanOrEqual(3);
    }
  });

  test('gets away from a player who walks after him, but not from one who sprints', () => {
    const gap = [0, 0];
    for (let seed = 1; seed <= 3; seed++) {
      for (const sprints of [0, 1]) {
        const g = rig([boxSolid(v3(-14, 0, -9), v3(-9, 3, -8.5)), boxSolid(v3(9, 0, -9), v3(14, 3, -8.5)), boxSolid(v3(-3, 0, -19), v3(3, 3, -18.5))], seed);
        const e = g.add('scavenger', 0, -5, { hunting: true });
        g.run(5, () => {
          const { x, z } = g.sim.player.pos;
          g.input.yaw = Math.atan2(x - e.pos.x, z - e.pos.z);
          g.input.moveY = 1;
          g.input.sprint = !!sprints;
          gap[sprints] += Math.hypot(x - e.pos.x, z - e.pos.z) * DT / 15;
          return false;
        });
      }
    }
    expect(gap[0]).toBeGreaterThan(gap[1] + 1);
  });

  test('shoots somebody who looks the other way from across a street', () => {
    const g = rig();
    g.input.yaw = Math.PI;
    g.add('scavenger', 0, -22, { hunting: true });
    expect(g.run(4, () => shotsBy(g.events) > 0)).toBe(true);
  });

  test('fights when there is nowhere to hide', () => {
    const g = rig();
    g.add('scavenger', 0, -9, { hunting: true });
    expect(g.run(6, () => shotsBy(g.events) > 0)).toBe(true);
  });

  test('has one rifle shot that a sidestep dodges, then works the bolt', () => {
    const hurt = { still: 0, dodged: 0 };
    for (let seed = 1; seed <= 3; seed++) {
      for (const dodges of [false, true]) {
        const g = rig([], seed);
        const e = g.add('scavenger', 0, -9, { hunting: true });
        // Runs one way and turns round just before the shot: that long he aims before it.
        let aimed = 0;
        g.run(6, () => {
          aimed = e.state === 'attack' ? aimed + DT : 0;
          const { aim, commit } = HUMAN_GUNS.rifle;
          g.input.moveX = dodges ? (aimed > aim - commit ? -1 : 1) : 0;
          return shotsBy(g.events) > 0;
        });
        g.run(0.6);
        expect(e.anim.clip).toBe('FireBolt');
        expect(g.events.filter((s) => s.type === 'sound' && s.name === 'rifle_open')).toHaveLength(1);
        hurt[dodges ? 'dodged' : 'still'] += g.hits.reduce((a, h) => a + h.amount, 0);
      }
    }
    expect(hurt.still).toBe(3 * HUMAN_GUNS.rifle.damage);
    expect(hurt.dodged).toBeLessThan(hurt.still / 2);
  });

  test('stays away from possessed who have not noticed him', () => {
    let met = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const g = rig([boxSolid(v3(-1, 0, -6), v3(-0.5, 3, 6))], seed);
      g.sim.player.spawn(v3(22, 0, 22), 0);
      const e = g.add('scavenger', -9, 0, { yaw: Math.PI / 2, roams: true }), p = g.add('possessed', -18, 0, { yaw: Math.PI / 2 });
      g.run(8);
      if (e.rival || p.rival || Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < PROWL.wary - 3) met++;
    }
    expect(met).toBeLessThanOrEqual(1);
  });
});

test('the possessed attack humans on sight, and the two gangs fight each other', () => {
  const g = rig();
  g.sim.player.spawn(v3(0, 0, 24), 0);
  const p = g.add('possessed', -15, -15), s = g.add('gangster', -15, -5, { yaw: Math.PI });
  // Somebody who lies low ten metres away goes unnoticed, somebody who stands there doesn't.
  const q = g.add('possessed', 0, -15), low = g.add('scavenger', 0, -5, { yaw: 0 });
  expect(g.run(3, () => p.rival === s)).toBe(true);
  expect(q.rival).not.toBe(low);
  g.sim.enemies.clear();
  const a = g.add('gangster', 12, -16, { gun: 'smg' }), b = g.add('scavenger', 12, -5, { yaw: 0 });
  expect(g.run(6, () => a.rival === b)).toBe(true);
  // His rifle needs only one shot.
  expect(g.run(15, () => b.hp < b.def.hp || a.hp < a.def.hp)).toBe(true);
});
