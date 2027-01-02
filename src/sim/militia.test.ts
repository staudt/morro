import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput } from '../core/input';
import { v3 } from '../core/math';
import { HUMAN_GUNS, SQUAD } from '../data/humans';
import { boxSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import type { Militia } from './enemyMilitia';
import { Sim } from './sim';

const DT = 1 / 120;
/** Crates to shoot over and walls to step out from, all around the player, and a room without a door. */
const WALLS = [
  [-6, -8], [4, -9], [-2, -14], [8, -15], [-10, -16], [1, -20], [-7, 2], [12, -4], [-13, -6], [14, 6], [-12, 9],
].map(([x, z], i) => boxSolid(v3(x - 1, 0, z - 0.4), v3(x + 1, i % 2 ? 1.2 : 2.6, z + 0.4)));
const ROOM = [[24, 24, 28, 24.2], [24, 27.8, 28, 28], [24, 24, 24.2, 28], [27.8, 24, 28, 28]].map(([x0, z0, x1, z1]) => boxSolid(v3(x0, 0, z0), v3(x1, 3, z1)));

function rig(seed = 1, cover = true) {
  const solids = [boxSolid(v3(-30, -1, -30), v3(30, 0, 30)), ...(cover ? [...WALLS, ...ROOM] : [])];
  const sim = new Sim(new CollisionWorld(solids), [{ type: 'player_start', at: [0, 0, 0] }], seed);
  sim.health.godMode = true;
  const input = emptyInput(), events: GameEvent[] = [];
  return {
    sim, events,
    squad: (z: number, hunting: boolean, yaw = Math.PI, roams = false) =>
      [0, 1, 2, 3].map((i) => sim.enemies.spawn('militia', v3(i * 1.5 - 2, 0, z), yaw, { hunting, roams }) as Militia),
    run(seconds: number, each?: () => boolean | void) {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        sim.step(input);
        sim.drain((e) => events.push(e));
        if (each?.()) return true;
      }
      return false;
    },
  };
}
const SHOTS = new Set<string>(Object.values(HUMAN_GUNS).map((g) => g.sound));
const shots = (events: GameEvent[]) => events.filter((e) => e.type === 'sound' && SHOTS.has(e.name)).length;
const inCover = (m: Militia) => m.anim.clip.endsWith('Hide');
const runs = (m: Militia) => m.state === 'chase' && m.anim.clip.endsWith('Run');

describe('Militia squad', () => {
  test('every man brings another gun, and they stay together on patrol', () => {
    const g = rig();
    g.sim.player.spawn(v3(26, 0, 26), 0);
    const m = g.squad(-20, false, 0, true);
    expect(new Set(m.map((e) => e.squad)).size).toBe(1);
    expect(new Set(m.map((e) => e.dress!.gun)).size).toBe(4);
    let far = 0, walked = 0;
    g.run(40, () => {
      walked += m[0].body.moved;
      far = Math.max(far, ...m.map((e) => Math.hypot(e.pos.x - m[0].pos.x, e.pos.z - m[0].pos.z)));
    });
    expect(walked).toBeGreaterThan(5);
    expect(far).toBeLessThan(9);
  });

  test('once one of them sees the player they all know', () => {
    const g = rig();
    const m = g.squad(-17, false, 0);
    m[3].yaw = Math.PI;
    // That is the way he watches from now on.
    m[3].stand();
    expect(g.run(6, () => m.every((e) => e.senses.awareness === 'combat'))).toBe(true);
  });

  const hurt = (g: ReturnType<typeof rig>, m: Militia, amount: number) =>
    m.hurt({ amount, zone: 'body', source: 'rifle', pos: m.pos, dir: v3(0, 0, -1), force: 0, attackId: g.sim.nextAttackId() });

  test('seeing the player they fight from their posts', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const g = rig(seed), m = g.squad(-17, false), posts = m.map((e) => ({ ...e.pos }));
      let far = 0;
      g.run(35, () => { far = Math.max(far, ...m.map((e, i) => Math.hypot(e.pos.x - posts[i].x, e.pos.z - posts[i].z))); });
      expect(shots(g.events)).toBeGreaterThan(5);
      expect(far).toBeLessThan(SQUAD.leash + 2);
      expect(m.every((e) => e.posted)).toBe(true);
    }
  });

  test('a call for help sends one or two, one after the other, another call more, and they go back in the end', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const g = rig(seed), m = g.squad(-17, false, 0), posts = m.map((e) => ({ ...e.pos }));
      g.sim.player.spawn(v3(26, 0, 26), 0);
      const gone = () => m.filter((e) => e.alive && !e.posted).length;
      let most = 0, before = 0;
      const count = () => {
        most = Math.max(most, gone() - before);
        before = gone();
      };
      hurt(g, m[0], 1);
      hurt(g, m[0], 1);
      g.run(SQUAD.help.react / 2, count);
      expect(gone()).toBe(0);
      g.run(SQUAD.help.react + SQUAD.help.every * 3, count);
      const first = gone();
      expect(first).toBeGreaterThanOrEqual(SQUAD.help.men[0]);
      expect(first).toBeLessThanOrEqual(SQUAD.help.men[1]);
      hurt(g, m.find((e) => e.posted && e !== m[0])!, 999);
      g.run(SQUAD.help.react + SQUAD.help.every * 3, count);
      expect(gone()).toBeGreaterThan(first);
      expect(most, 'never two at once').toBe(1);
      g.run(60);
      m.forEach((e, i) => { if (e.alive) expect(Math.hypot(e.pos.x - posts[i].x, e.pos.z - posts[i].z)).toBeLessThan(SQUAD.strayed + 0.5); });
      expect(gone()).toBe(0);
    }
  });

  test('leaves a part loaded gun, and no loose rounds with it', () => {
    const g = rig();
    g.sim.raid.state = 'on';
    g.sim.weapons.slots.fill(null, 0, 2);
    for (const e of g.squad(-20, true)) hurt(g, e, 999);
    const guns = g.sim.pickups.items.map((p) => p.item).filter((it) => it.id === 'smg' || it.id === 'revolver');
    expect(guns.map((it) => it.id).sort()).toEqual(['revolver', 'smg', 'smg']);
    for (const { id, mag } of guns) {
      const full = id === 'smg' ? 30 : 6;
      expect(mag / full).toBeGreaterThanOrEqual(0.5);
      expect(mag / full).toBeLessThanOrEqual(0.75);
    }
  });

  test('fights from cover, a few running while others shoot, and goes around the side', () => {
    let kneeling = 0, steps = 0, running = 0, covered = 0, wide = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const g = rig(seed), m = g.squad(-22, true);
      let angle = 0;
      g.run(22, () => {
        steps += m.length;
        kneeling += m.filter(inCover).length;
        if (m.some(runs)) {
          running++;
          if (m.some((e) => e.state === 'attack')) covered++;
        }
        const at = m.map((e) => Math.atan2(e.pos.x, -e.pos.z));
        angle = Math.max(angle, Math.max(...at) - Math.min(...at));
      });
      expect(m.map((e) => e.hp), 'nobody shoots a friend').toEqual(m.map((e) => e.def.hp));
      expect(shots(g.events)).toBeGreaterThan(15);
      if (angle > SQUAD.flank) wide++;
    }
    expect(kneeling / steps).toBeGreaterThan(0.2);
    expect(covered / running).toBeGreaterThan(0.6);
    expect(wide).toBeGreaterThanOrEqual(2);
  });

  test('keeps shooting at the spot where the player vanished, while others go around', () => {
    let pinned = 0, moved = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const g = rig(seed), m = g.squad(-22, true);
      g.run(8);
      const { spot } = m[0].squad, last = { ...spot };
      // Into a closed room far away.
      g.sim.player.spawn(v3(26, 0, 26), 0);
      // Nobody saw them go: a glance is up to a fifth of a second old.
      g.run(0.25);
      Object.assign(spot, last);
      g.events.length = 0;
      const from = m.map((e) => ({ x: e.pos.x, z: e.pos.z }));
      g.run(SQUAD.press);
      pinned += shots(g.events);
      moved += m.filter((e, i) => Math.hypot(e.pos.x - from[i].x, e.pos.z - from[i].z) > 4).length;
      expect(m.every((e) => e.pos.x < 20 || e.pos.z < 20), 'nobody knows where they went').toBe(true);
    }
    expect(pinned).toBeGreaterThan(8);
    expect(moved).toBeGreaterThanOrEqual(4);
  });

  test('fights without any cover too', () => {
    const g = rig(1, false);
    g.squad(-20, true);
    expect(g.run(8, () => shots(g.events) > 8)).toBe(true);
  });
});
