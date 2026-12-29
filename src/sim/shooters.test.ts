import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { CROWD, ENEMIES, ROTARY, VOLT, type EnemyKind } from '../data/enemies';
import { laje } from '../data/maps/laje';
import { compileMap } from '../world/compile';
import { boxSolid, type ConvexSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import type { Enemy } from './enemy';
import { Sim } from './sim';
import type { Damage, PlayerHit } from './types';

const DT = 1 / 120;
const FLOOR = boxSolid(v3(-30, -1, -30), v3(30, 0, 30));

/** The player at the origin looking along -Z. */
function rig(solids: ConvexSolid[] = [], seed = 1) {
  const sim = new Sim(new CollisionWorld([FLOOR, ...solids]), [{ type: 'player_start', at: [0, 0, 0] }], seed);
  sim.health.godMode = true;
  const input = emptyInput();
  const hits: (PlayerHit & { t: number })[] = [];
  const events: GameEvent[] = [];
  const hurtPlayer = sim.hurtPlayer.bind(sim);
  sim.hurtPlayer = (hit) => {
    hits.push({ ...hit, t: sim.time });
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
    add: (kind: EnemyKind, x: number, z: number): Enemy => sim.enemies.spawn(kind, v3(x, 0, z), Math.PI, { hunting: true })!,
    hit: (e: Enemy, d: Partial<Damage> = {}) => e.hurt({
      amount: 10, zone: 'body', source: 'smg', pos: v3(e.pos.x, 1.1, e.pos.z), dir: v3(0, 0, -1), force: 1,
      attackId: sim.nextAttackId(), ...d,
    }),
  };
}

describe('Electrician', () => {
  test('his volley hits a player who stands still, and misses one who changes direction', () => {
    let still = 0, dodged = 0;
    for (let seed = 1; seed <= 4; seed++) {
      for (const dodge of [false, true]) {
        const g = rig([], seed);
        g.add('electrician', 0, -12);
        g.run(5, () => {
          const t = g.sim.time % 1.1;
          g.input.moveX = dodge ? (t < 0.55 ? 1 : -1) : 0;
          return false;
        });
        if (dodge) dodged += g.hits.length;
        else still += g.hits.length;
      }
    }
    expect(still).toBeGreaterThan(8);
    expect(dodged).toBeLessThan(still / 3);
  });

  test('a ball stops at the first body, which turns on him', () => {
    const g = rig();
    const e = g.add('electrician', 0, -13);
    const between = g.add('possessed', 0, -6);
    // Too busy to walk out of the way.
    between.stagger('DownIdle', 0.1);
    expect(g.run(4, () => between.hp < ENEMIES.possessed.hp)).toBe(true);
    expect(g.hits).toHaveLength(0);
    expect(between.rival).toBe(e);
  });

  test('up close he shocks until the player gets away', () => {
    const g = rig();
    g.add('electrician', 0, -2);
    expect(g.run(3, () => g.hits.length > 3)).toBe(true);
    expect(g.hits.every((h) => h.kind === 'shock')).toBe(true);
    g.input.moveY = -1;
    g.input.yaw = 0;
    g.run(0.6);
    const n = g.hits.length;
    g.run(0.3);
    expect(g.hits).toHaveLength(n);
  });

  test('killed while the ball grows in his hand, it hurts those around him', () => {
    const g = rig();
    const e = g.add('electrician', 0, -12);
    const near = g.add('possessed', 1.5, -12.5);
    expect(g.run(4, () => e.state === 'attack')).toBe(true);
    g.run(VOLT.volatileFrom + 0.05);
    near.body.place(v3(e.pos.x + 1.5, 0, e.pos.z));
    g.hit(e, { amount: 500 });
    expect(near.hp).toBeLessThanOrEqual(ENEMIES.possessed.hp - VOLT.blastDamage);
    expect(g.sim.enemies.orbs.list).toHaveLength(0);
  });
});

describe('Bruiser', () => {
  /** Rounds that hit during his first burst. */
  const burst = (seed: number, move: (g: ReturnType<typeof rig>) => void) => {
    const g = rig([], seed);
    const e = g.add('bruiser', 0, -12);
    g.run(4, () => e.anim.clip === 'Fire');
    move(g);
    g.run(ROTARY.shots * ROTARY.every);
    return g.hits.length;
  };

  test('his burst shreds a player who stands still, and falls behind one who runs across', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const still = burst(seed, () => {});
      const running = burst(seed, (g) => {
        g.input.yaw = Math.PI / 2;
        g.input.moveY = 1;
        g.input.sprint = true;
      });
      expect(still).toBeGreaterThan(ROTARY.shots * 0.5);
      expect(running).toBeLessThan(still / 3);
    }
  });

  test('cover stops his bullets, and he gives up', () => {
    const g = rig([boxSolid(v3(-6, 0, -3), v3(6, 3, -2.5))]);
    const e = g.add('bruiser', 9, -9);
    g.sim.player.spawn(v3(9, 0, 0), 0);
    expect(g.run(6, () => g.hits.length > 2)).toBe(true);
    g.sim.player.spawn(v3(0, 0, -1), 0);
    g.run(0.1);
    const n = g.hits.length;
    expect(g.run(ROTARY.suppress + 0.4, () => e.anim.clip === 'Lower')).toBe(true);
    expect(g.hits).toHaveLength(n);
  });

  test('he kicks a player who comes close, and throws them back', () => {
    const g = rig();
    g.add('bruiser', 0, -1.6);
    expect(g.run(2, () => g.hits.length > 0)).toBe(true);
    expect(g.hits[0].kind).toBe('melee');
    g.run(0.3);
    expect(g.sim.player.pos.z).toBeGreaterThan(0.6);
  });

  test('nothing throws him over: enough leg damage puts him on one knee, but not over and over', () => {
    const g = rig();
    const e = g.add('bruiser', 0, -20);
    e.hp = 1e6;
    g.hit(e, { amount: 40, knockdown: 1, zone: 'leg' });
    g.hit(e, { amount: 40, knockdown: 1, zone: 'leg' });
    expect(e.anim.clip).toBe('Kneel');
    let kneels = 1, was = 'Kneel';
    for (let i = 0; i < 50; i++) {
      g.hit(e, { amount: 40, knockdown: 1, zone: 'leg' });
      g.run(0.1);
      expect(e.standing).toBe(true);
      if (e.anim.clip === 'Kneel' && was !== 'Kneel') kneels++;
      was = e.anim.clip;
    }
    expect(kneels).toBe(2);
  });
});

test('only so many shoot at once, and they do not start together', () => {
  const g = rig();
  for (let i = 0; i < 6; i++) g.add(i % 2 ? 'bruiser' : 'electrician', -10 + i * 4, -12);
  let most = 0;
  g.run(12, () => {
    most = Math.max(most, g.sim.enemies.slots.shooters);
    return false;
  });
  expect(most).toBe(CROWD.shooters);
});

test('in Laje a Bruiser gets a line of fire wherever the player stands', () => {
  const sim = new Sim(new CollisionWorld(compileMap(laje).solids), laje.entities);
  sim.health.godMode = true;
  // The yard, the terrace, and near a window of the upper floor, where he doesn't fit up the stairs.
  for (const goal of [v3(-10, 0, 7.5), v3(4, 6, 9), v3(3, 3, 5)]) {
    sim.enemies.clear();
    sim.player.spawn(goal, 0);
    const left = new Set([v3(-27, 0, -18), v3(18, 0, 10)].map((at) => sim.enemies.spawn('bruiser', at, 0, { hunting: true })!));
    for (let i = 0; i < 60 * 120 && left.size; i++) {
      sim.step(sim.input);
      sim.drain(() => {});
      for (const e of left) if (e.anim.clip === 'Fire') left.delete(e);
    }
    expect([...left].map((e) => e.pos.toArray())).toEqual([]);
  }
});
