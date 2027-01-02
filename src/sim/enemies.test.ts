import { describe, expect, test, vi } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput, type InputFrame } from '../core/input';
import { v3, type Vec3 } from '../core/math';
import { CROWD, ENEMIES, type EnemyKind } from '../data/enemies';
import { WEAPONS } from '../data/weapons';
import { laje } from '../data/maps/laje';
import { sereno } from '../data/maps/sereno';
import { compileMap } from '../world/compile';
import { boxSolid, type ConvexSolid } from '../world/convex';
import type { MapDef } from '../world/mapFormat';
import { CollisionWorld } from '../world/trace';
import type { Enemy } from './enemy';
import { Sim } from './sim';
import type { Damage } from './types';

const DT = 1 / 120;
const FLOOR = boxSolid(v3(-16, -1, -16), v3(16, 0, 16));

/** The player at the origin looking along -Z. */
function rig(solids: ConvexSolid[] = [], seed = 1) {
  const sim = new Sim(new CollisionWorld([FLOOR, ...solids]), [{ type: 'player_start', at: [0, 0, 0] }], seed);
  sim.health.godMode = true;
  const input = emptyInput();
  const hits: { t: number; result: string }[] = [];
  const events: GameEvent[] = [];
  const hurtPlayer = sim.hurtPlayer.bind(sim);
  sim.hurtPlayer = (hit) => {
    const result = hurtPlayer(hit);
    hits.push({ t: sim.time, result });
    return result;
  };
  const g = {
    sim, input, hits, events,
    /** Runs for a while or until something is true. Returns whether it became true. */
    run(seconds: number, until?: () => boolean) {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        sim.step(input);
        sim.drain((e) => events.push(e));
        if (until?.()) return true;
      }
      return false;
    },
    add: (kind: EnemyKind, x: number, z: number, hunting = true, yaw = Math.PI): Enemy =>
      sim.enemies.spawn(kind, v3(x, 0, z), yaw, { hunting })!,
    hit(e: Enemy, d: Partial<Damage> = {}) {
      return e.hurt({
        amount: 10, zone: 'body', source: 'smg', pos: v3(e.pos.x, 1.1, e.pos.z), dir: v3(0, 0, -1), force: 1,
        attackId: sim.nextAttackId(), ...d,
      });
    },
  };
  return g;
}

describe('sleep', () => {
  const far = [boxSolid(v3(-16, -1, -400), v3(16, 0, -16))];

  test('calm enemies far away stand still, and go about their business once the player is near', () => {
    const g = rig(far);
    const e = g.sim.enemies.spawn('possessed', v3(0, 0, -200), 0, { hunting: false, roams: true })!;
    g.run(20);
    expect(e.asleep).toBe(true);
    expect(e.pos.z).toBe(-200);
    g.sim.player.spawn(v3(0, 0, -200 + CROWD.sleep - 1), 0);
    g.run(20);
    expect(e.asleep).toBe(false);
    expect(Math.hypot(e.pos.x, e.pos.z + 200)).toBeGreaterThan(0.5);
  });

  test('a noise close by wakes them', () => {
    const g = rig(far);
    const e = g.add('possessed', 0, -200, false);
    g.run(1);
    g.sim.noise(v3(3, 0, -195), 20, false);
    g.run(5);
    expect(e.asleep).toBe(false);
    expect(e.state).toBe('search');
  });

  test('a pickup signal draws possessed to the stop without alerting a human nearby', () => {
    const g = rig(far);
    const sleeper = g.add('possessed', 0, -200, false);
    const guard = g.add('gangster', 5, -200, false);
    const stop = v3(3, 0, -195);
    g.sim.lure(stop, 20);
    g.run(0.05);
    expect(sleeper.state).toBe('search');
    expect(sleeper.search.lead).toEqual(stop);
    expect(guard.state).toBe('idle');
  });

  test('whoever hunts, and every Scavenger, stays awake', () => {
    const g = rig(far);
    const hunter = g.add('possessed', 0, -200), scavenger = g.add('scavenger', 5, -230, false);
    g.run(3);
    expect([hunter.asleep, scavenger.asleep]).toEqual([false, false]);
    expect(hunter.pos.z).toBeGreaterThan(-199);
  });

  test('nobody can be seen asleep', () => {
    const air = [sereno, laje].flatMap((m: MapDef) => [m.fog, ...(m.airs ?? []).map((a) => a.fog), ...(m.forest ? [m.forest.air.open.fog, m.forest.air.deep.fog] : [])]);
    expect(CROWD.sleep).toBeGreaterThan(Math.max(...air.map((f) => f.far)));
  });
});

describe('attacks', () => {
  test('a Possessed finds its way around a wall and hits', () => {
    const g = rig([boxSolid(v3(-5, 0, -4), v3(5, 3, -3.5))]);
    g.add('possessed', 0, -8);
    expect(g.run(10, () => g.hits.length > 0)).toBe(true);
  });

  test.each([['stepping aside', 1, 0], ['stepping back', 0, -1]])('%s after the wind-up starts dodges the claws', (_, x, y) => {
    for (let seed = 1; seed <= 5; seed++) {
      const g = rig([], seed);
      const e = g.add('possessed', 0, -4);
      expect(g.run(5, () => e.state === 'attack')).toBe(true);
      g.run(0.2);
      g.input.moveX = x;
      g.input.moveY = y;
      g.run(0.5);
      expect(g.hits).toHaveLength(0);
    }
  });

  test('a Sprinter leaps at a standing player and hits, and a step aside after her scream dodges it', () => {
    for (let seed = 1; seed <= 5; seed++) {
      for (const dodge of [false, true]) {
        const g = rig([], seed);
        const e = g.add('sprinter', 0, -12);
        expect(g.run(8, () => e.anim.clip === 'Leap')).toBe(true);
        g.run(0.2);
        if (dodge) g.input.moveX = seed % 2 ? 1 : -1;
        g.run(0.6);
        expect(g.hits.length > 0).toBe(!dodge);
      }
    }
  });

  test('only a few attack at once and no two blows land together', () => {
    const g = rig();
    for (let i = 0; i < 10; i++) g.add(i < 7 ? 'possessed' : 'sprinter', -6 + i * 1.3, i % 2 ? -8 : 8);
    let most = 0;
    g.run(20, () => {
      most = Math.max(most, g.sim.enemies.slots.count);
      return false;
    });
    expect(most).toBe(CROWD.attackers);
    expect(g.hits.length).toBeGreaterThan(15);
    const gaps = g.hits.slice(1).map((h, i) => h.t - g.hits[i].t);
    expect(Math.min(...gaps)).toBeGreaterThan(CROWD.gap - 0.02);
  });

  test('an attacker out of view is heard before it strikes', () => {
    const g = rig();
    g.add('possessed', 0, 4);
    expect(g.run(8, () => g.hits.length > 0)).toBe(true);
    const names = g.events.flatMap((e) => (e.type === 'sound' && e.cue ? [e.name] : []));
    expect(names.lastIndexOf('enemy_groan')).toBeLessThan(names.indexOf('enemy_attack'));
    expect(names).toContain('enemy_groan');
  });

  test('guarding makes the attacker reel', () => {
    const g = rig();
    g.input.slot3 = true;
    g.run(1);
    g.input.ads = true;
    const e = g.add('possessed', 0, -3);
    expect(g.run(6, () => g.hits.length > 0)).toBe(true);
    expect(g.hits[0].result).toBe('guarded');
    expect(e.state).toBe('flinch');
    expect(g.run(1, () => e.state === 'attack')).toBe(false);
  });

  test('they stop when the player is dead', () => {
    const g = rig();
    g.add('possessed', 0, -2);
    g.add('sprinter', 3, -4);
    g.sim.health.godMode = false;
    g.sim.health.health = 0;
    g.run(6);
    expect(g.hits).toHaveLength(0);
  });
});

describe('awareness', () => {
  test('a placed enemy misses a player behind it, but not a shot', () => {
    const g = rig();
    const e = g.add('possessed', 0, -8, false, 0);
    e.hp = 1000;
    g.run(3);
    expect(e.state).toBe('idle');
    g.input.fire = true;
    g.run(0.1);
    g.input.fire = false;
    g.run(3);
    expect(e.unaware).toBe(false);
  });

  test('it sees a player in front of it and tells the others', () => {
    const g = rig([boxSolid(v3(3, 0, -9), v3(3.5, 3, -5))]);
    const e = g.add('possessed', 0, -8, false);
    const other = g.add('possessed', 5, -8, false, -Math.PI / 2);
    g.run(1.5);
    expect(e.unaware).toBe(false);
    expect(other.senses.awareness).not.toBe('calm');
  });

  test('running past a wall is heard, walking is not, and a shotgun brings them running from much farther', () => {
    const wall = boxSolid(v3(-16, 0, -4), v3(14, 3, -3.5));
    const pass = (z: number, act: Partial<InputFrame>) => {
      const g = rig([wall]);
      const e = g.add('possessed', 0, z, false, 0);
      Object.assign(g.input, act);
      g.run(0.8);
      return e;
    };
    // Along the wall, 8 m from it.
    const sideways = { yaw: -Math.PI / 2, moveY: 1 };
    expect(pass(-9, sideways).senses.awareness).toBe('calm');
    expect(pass(-9, { ...sideways, sprint: true }).senses.awareness).toBe('alert');
    const g = rig([wall]);
    const e = g.add('possessed', 0, -15.5, false, 0);
    g.sim.noise(g.sim.player.pos, WEAPONS.shotgun.noise, true);
    g.run(0.1);
    expect(e.search.hurry).toBe(true);
    expect(g.events.some((x) => x.type === 'heard')).toBe(true);
  });

  test('it gives up when it finds nobody', () => {
    const g = rig([boxSolid(v3(-16, 0, -4), v3(16, 3, -3.5))]);
    const e = g.add('possessed', 0, -8, false, 0);
    g.sim.noise(v3(6, 0, -10), 30, false);
    g.run(1);
    expect(e.state).toBe('search');
    g.run(32);
    expect(e.state).toBe('idle');
  });
});

describe('taking hits', () => {
  test('a kick knocks it down, and it gets up again', () => {
    const g = rig();
    const e = g.add('possessed', 0, -1.6);
    g.input.kick = true;
    expect(g.run(0.5, () => e.state === 'fall')).toBe(true);
    g.run(0.7);
    expect(e.state).toBe('lie');
    // On its back, head away from the kick.
    const [head] = e.hitboxes();
    expect(head.a.y).toBeLessThan(0.4);
    expect(head.a.z).toBeLessThan(e.pos.z - 0.8);
    expect(g.run(3, () => e.state === 'chase')).toBe(true);
  });

  test('leg hits add up until it trips', () => {
    const g = rig();
    const e = g.add('sprinter', 0, -14);
    let n = 0;
    while (e.standing && n < 20) {
      g.hit(e, { zone: 'leg', amount: 7 });
      n++;
      g.run(0.05);
    }
    expect(n).toBe(Math.ceil(ENEMIES.sprinter.tripAt / 7));
  });

  test('all pellets of a shell share one knockdown roll', () => {
    const g = rig();
    const e = g.add('sprinter', 0, -14);
    const roll = vi.spyOn(g.sim.rng, 'next').mockReturnValue(0.5);
    g.hit(e, { zone: 'head', knockdown: 0.3, attackId: 77 });
    expect(e.standing).toBe(true);
    g.hit(e, { zone: 'body', knockdown: 0.3, attackId: 77 });
    expect(e.standing).toBe(false);
    expect(roll).toHaveBeenCalledTimes(1);
  });

  test('automatic fire slows it down but cannot hold it', () => {
    const g = rig();
    const e = g.add('sprinter', 0, -14);
    e.hp = 1e6;
    let flinches = 0, held = 0, was = e.state;
    const start = e.pos.z;
    for (let i = 0; i < 40; i++) {
      g.hit(e, { amount: 12, force: 0 });
      g.run(0.075);
      if (e.state === 'flinch') held++;
      if (e.state === 'flinch' && was !== 'flinch') flinches++;
      was = e.state;
    }
    expect(flinches).toBeGreaterThan(1);
    expect(held).toBeLessThan(24);
    expect(e.pos.z).toBeGreaterThan(start);
  });

  test('a Sprinter shot in the air goes down', () => {
    const g = rig();
    const e = g.add('sprinter', 0, -12);
    g.run(8, () => e.anim.clip === 'Leap');
    g.run(0.5);
    expect(e.hitboxes()[4].b.y).toBeGreaterThan(0.3);
    g.hit(e, { amount: 1 });
    expect(e.state).toBe('fall');
    g.run(2);
    expect(g.hits).toHaveLength(0);
    expect(e.pos.y).toBeLessThan(0.01);
  });

  test('a flinch during the wind-up stops the attack', () => {
    const g = rig();
    const e = g.add('possessed', 0, -3);
    g.run(5, () => e.state === 'attack');
    g.run(0.2);
    g.hit(e, { amount: 30 });
    expect(e.state).toBe('flinch');
    expect(g.sim.enemies.slots.count).toBe(0);
    g.run(0.3);
    expect(g.hits).toHaveLength(0);
  });

  test('it dies once, and only so many bodies stay', () => {
    const g = rig();
    const died = vi.spyOn(g.sim, 'enemyDied');
    const first = g.add('possessed', 0, -5);
    expect(g.hit(first, { amount: 100 })).toBe(true);
    expect(g.hit(first, { amount: 100 })).toBe(false);
    expect(died).toHaveBeenCalledTimes(1);
    for (let i = 0; i < CROWD.corpses; i++) {
      g.run(0.05);
      g.hit(g.add('possessed', 0, -5), { amount: 100 });
    }
    g.run(0.05);
    expect(g.sim.enemies.list).toHaveLength(CROWD.corpses);
    expect(g.sim.actors).not.toContain(first);
  });
});

test('the first body in the way takes the blow and fights back', () => {
  const g = rig();
  const a = g.add('possessed', 0, -2.2);
  const b = g.add('possessed', 0, -1.2, false, 0);
  a.beginAttack();
  expect(g.run(0.6, () => b.hp < ENEMIES.possessed.hp)).toBe(true);
  expect(g.hits).toHaveLength(0);
  expect(b.rival).toBe(a);
  expect(g.run(6, () => a.hp < ENEMIES.possessed.hp)).toBe(true);
});

test('the same seed plays out the same', () => {
  const play = () => {
    const g = rig([boxSolid(v3(-3, 0, -5), v3(3, 3, -4.5))], 9);
    for (let i = 0; i < 8; i++) g.add(i % 3 ? 'possessed' : 'sprinter', -6 + i * 1.6, -9);
    g.input.moveX = 0.3;
    g.run(6);
    return g.sim.enemies.list.map((e) => [e.pos.x, e.pos.z, e.yaw, e.hp, e.state]);
  };
  expect(play()).toEqual(play());
});

test('in Laje they reach the player on every floor', () => {
  const sim = new Sim(new CollisionWorld(compileMap(laje).solids), laje.entities);
  sim.health.godMode = true;
  const goals: Vec3[] = [v3(-10, 0, 7.5), v3(4, 6, 9), v3(2.75, 3, 6)];
  // The far end of the range, the terrace, the house's ground floor, its roof, and the back court.
  const starts: Vec3[] = [v3(-27, 0, -18), v3(0, 4, -16), v3(4, 0, 6), v3(7, 6, 13), v3(18, 0, 10)];
  for (const goal of goals) {
    sim.enemies.clear();
    sim.player.spawn(goal, 0);
    const left = new Set(starts.map((at) => sim.enemies.spawn('sprinter', at, 0, { hunting: true })!));
    for (let i = 0; i < 25 * 120 && left.size; i++) {
      sim.step(sim.input);
      sim.drain(() => {});
      for (const e of left) if (e.dist < 5.5 && Math.abs(e.pos.y - goal.y) < 1) left.delete(e);
    }
    expect([...left].map((e) => e.pos.toArray())).toEqual([]);
  }
});

describe('in the way', () => {
  /** Seconds a sprinting player needs to get 4 m from the middle. */
  function escape(others: number, seed: number) {
    const g = rig([], seed);
    for (let i = 0; i < others; i++) {
      const a = (i / others) * Math.PI * 2;
      g.add('possessed', Math.sin(a) * 5, Math.cos(a) * 5);
    }
    g.run(4);
    Object.assign(g.input, { moveY: 1, sprint: true });
    const from = g.sim.time;
    expect(g.run(8, () => Math.hypot(g.sim.player.pos.x, g.sim.player.pos.z) > 4)).toBe(true);
    return g.sim.time - from;
  }

  test('breaking out of a ring takes at least half as long again as running free, but works', () => {
    const free = escape(0, 1);
    for (let seed = 1; seed <= 4; seed++) expect(escape(6, seed)).toBeGreaterThan(free * 1.5);
  });

  test.each(['possessed', 'bruiser'] as const)('a %s is never walked through, even with its back to a wall', (kind) => {
    const g = rig([boxSolid(v3(-5, 0, -4), v3(5, 3, -3))]);
    const e = g.add(kind, 0, -2.5);
    Object.assign(g.input, { moveY: 1, sprint: true });
    let nearest = Infinity;
    g.run(3, () => {
      nearest = Math.min(nearest, Math.hypot(e.pos.x - g.sim.player.pos.x, e.pos.z - g.sim.player.pos.z));
      return false;
    });
    expect(nearest).toBeGreaterThan(e.radius + 0.2);
  });

  test('one that is down can be walked over', () => {
    const g = rig();
    const e = g.add('possessed', 0, -1.2);
    g.hit(e, { knockdown: 2, force: 0 });
    Object.assign(g.input, { moveY: 1, sprint: true });
    expect(g.run(0.8, () => g.sim.player.pos.z < -4)).toBe(true);
  });
});
