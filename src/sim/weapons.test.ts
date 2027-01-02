import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import type { GameEvent, HitZone, WeaponId } from '../core/events';
import { BUTTONS, emptyInput, type InputFrame } from '../core/input';
import { v3, type Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import { PLATING } from '../data/health';
import { AIMED_CLIPS, CLIPS, KICK, MACHETE, WEAPON_IDS, WEAPONS } from '../data/weapons';
import type { CollisionWorld, TraceHit } from '../world/trace';
import type { Player } from './player';
import type { Actor, Damage, Hitbox, SimContext } from './types';
import { falloff, rayCapsule, Weapons, type Vest } from './weapons';

const DT = 1 / 120;
const EYE = 1.62;

class Dummy implements Actor {
  readonly kind = 'dummy';
  readonly pos = new Vector3();
  readonly prevPos = new Vector3();
  yaw = 0;
  readonly radius = 0.3;
  readonly height = 1.78;
  alive = true;
  readonly material = 'flesh';
  readonly taken: Damage[] = [];
  private readonly boxes: Hitbox[];
  constructor(readonly id: number, x: number, z: number, public hp = 1e9) {
    this.pos.set(x, 0, z);
    this.prevPos.copy(this.pos);
    const box = (zone: HitZone, y0: number, y1: number, r: number): Hitbox => ({ zone, a: v3(x, y0, z), b: v3(x, y1, z), r });
    this.boxes = [box('head', 1.55, 1.62, 0.15), box('body', 0.95, 1.3, 0.25), box('leg', 0.12, 0.7, 0.2)];
  }
  hitboxes() { return this.boxes; }
  hurt(d: Damage) {
    this.taken.push(d);
    this.hp -= d.amount;
    if (this.hp <= 0) this.alive = false;
    return !this.alive;
  }
  get total() { return this.taken.reduce((a, d) => a + d.amount, 0); }
}

/** Open space with an optional wall at z = -wallAt. */
function rig(weapon: WeaponId = 'smg') {
  const player = {
    pos: new Vector3(), eye: EYE, yaw: 0, pitch: 0, recoilYaw: 0, recoilPitch: 0, state: 'ground', grounded: true, crouching: false,
    sprinting: false, speed: 0, speedMul: 1, blockSprint: false, tacCharge: 1, straining: false, pushed: v3(),
    push(x: number, y: number, z: number) { this.pushed = v3(x, y, z); },
  };
  const input = emptyInput();
  let prev = emptyInput();
  const events: GameEvent[] = [];
  let attacks = 0;
  const g = {
    weapons: new Weapons(), player, input, events, actors: [] as Dummy[], wallAt: Infinity, time: 0,
    step(n = 1) {
      for (let i = 0; i < n; i++) {
        g.time += DT;
        player.yaw = input.yaw + player.recoilYaw;
        player.pitch = input.pitch + player.recoilPitch;
        g.weapons.update(DT, ctx);
        prev = { ...input };
      }
    },
    run(seconds: number) { g.step(Math.round(seconds / DT)); },
    tap(b: (typeof BUTTONS)[number]) {
      input[b] = true;
      g.step();
      input[b] = false;
      g.step();
    },
    count: (type: GameEvent['type']) => events.filter((e) => e.type === type).length,
    sounds: (name: string) => events.filter((e) => e.type === 'sound' && e.name === name).length,
    /** Shot times, one entry per 'shot' event. */
    shotTimes(seconds: number) {
      const times: number[] = [];
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        const n = g.count('shot');
        g.step();
        if (g.count('shot') > n) times.push(g.time);
      }
      return times;
    },
  };
  const world = {
    ray(a: Vec3, b: Vec3, out: TraceHit) {
      const t = (-g.wallAt - a.z) / (b.z - a.z);
      out.hit = t > 0 && t < 1;
      out.fraction = out.hit ? t : 1;
      out.end = v3(a.x + (b.x - a.x) * out.fraction, a.y + (b.y - a.y) * out.fraction, a.z + (b.z - a.z) * out.fraction);
      out.normal = v3(0, 0, 1);
      return out;
    },
    clear: () => true,
  };
  const ctx: SimContext = {
    world: world as unknown as CollisionWorld, rng: new Rng(7), player: player as unknown as Player, actors: g.actors, input,
    get time() { return g.time; },
    pressed: (b: keyof InputFrame) => !!input[b] && !prev[b],
    released: (b: keyof InputFrame) => !input[b] && !!prev[b],
    emit: (e) => events.push(e), sees: () => true,
    noise() {}, noises: [], nav: null!, playerAlive: true, hurtPlayer: () => 'hit', enemyDied() {},
    nextAttackId: () => ++attacks,
  };
  // In the first slot, with another gun in the second.
  g.weapons.reset({ guns: weapon === 'machete' ? [] : [weapon, weapon === 'revolver' ? 'rifle' : 'revolver'], melee: 'machete' });
  g.run(0.5);
  events.length = 0;
  return g;
}

const aimAt = (g: ReturnType<typeof rig>, y: number, dist: number) => { g.input.pitch = Math.atan2(y - EYE, dist); };

describe('fire timing', () => {
  test('full auto keeps its rate over a magazine, although a step is not a divisor of the interval', () => {
    const g = rig('smg');
    g.input.fire = true;
    const t = g.shotTimes(2.4);
    expect(t).toHaveLength(30);
    expect(Math.abs(t[29] - t[0] - 29 * WEAPONS.smg.interval)).toBeLessThan(DT);
    for (let i = 1; i < 30; i++) expect(Math.abs(t[i] - t[0] - i * WEAPONS.smg.interval)).toBeLessThan(DT + 1e-9);
  });

  test('a semi-automatic needs a new press', () => {
    const g = rig('revolver');
    g.input.fire = true;
    g.run(1.5);
    expect(g.count('shot')).toBe(1);
  });

  test('a click just before the gun is ready fires on time, an earlier one is dropped', () => {
    const early = rig('revolver');
    early.tap('fire');
    early.run(0.34 - 0.1 - 2 * DT);
    early.tap('fire');
    const t = early.shotTimes(0.3);
    expect(t).toHaveLength(1);
    const dropped = rig('revolver');
    dropped.tap('fire');
    dropped.run(0.1);
    dropped.tap('fire');
    dropped.run(0.5);
    expect(dropped.count('shot')).toBe(1);
  });

  test('sprint comes back soon after a shot, and at once when asked for', () => {
    const blockedFor = (ask: boolean) => {
      const g = rig('revolver');
      g.tap('fire');
      if (ask) g.tap('sprint');
      let n = 0;
      while (g.player.blockSprint && n++ < 200) g.step();
      return n * DT;
    };
    expect(blockedFor(false)).toBeLessThan(0.5);
    expect(blockedFor(true)).toBeLessThan(0.1);
  });

  test('a shot at where a runner was drawn a moment ago hits, one well behind misses', () => {
    const shoot = (behind: number) => {
      const g = rig('revolver');
      const d = new Dummy(1, 0, -10);
      // Running right at 6 m/s.
      d.prevPos.x = -6 * DT;
      g.actors.push(d);
      g.input.ads = true;
      g.run(0.5);
      g.input.yaw = Math.atan2(behind, 10);
      g.tap('fire');
      return d.taken.length;
    };
    expect(shoot(0)).toBe(1);
    expect(shoot(0.4)).toBe(1);
    expect(shoot(0.8)).toBe(0);
  });

  test('firing out of a sprint waits for the gun to come up and stops the sprint', () => {
    const g = rig('smg');
    g.player.sprinting = true;
    g.run(0.5);
    g.input.fire = true;
    g.step();
    expect(g.player.blockSprint).toBe(true);
    g.player.sprinting = false;
    const [first] = g.shotTimes(0.4).map((t) => t - g.time + 0.4);
    expect(first).toBeGreaterThan(WEAPONS.smg.sprintOut - 2 * DT);
    expect(first).toBeLessThan(WEAPONS.smg.sprintOut + 2 * DT);
  });

  test('a shotgun cannot skip its pump by switching away', () => {
    const g = rig('shotgun');
    g.tap('fire');
    g.tap('slot2');
    g.run(0.6);
    g.tap('slot1');
    g.run(0.65);
    g.tap('fire');
    g.run(0.1);
    expect(g.count('shot')).toBe(1);
    expect(g.sounds('shotgun_pump')).toBe(1);
  });
});

describe('reloading', () => {
  test('the revolver seats six at the insert moment, and a cancel before it keeps the old count', () => {
    const seat = CLIPS.revolver.Reload.insert_s!;
    for (const [wait, mag] of [[seat - 0.05, 5], [seat + 0.05, 6]]) {
      const g = rig('revolver');
      g.tap('fire');
      g.run(0.4);
      g.tap('reload');
      g.run(wait);
      g.tap('slot3');
      g.run(0.6);
      g.tap('slot1');
      g.run(0.6);
      expect(g.weapons.mag).toBe(mag);
      expect(g.weapons.reserve).toBe(WEAPONS.revolver.reserveStart - (mag === 6 ? 1 : 0));
    }
  });

  test('an empty SMG clicks, reloads by itself and takes from the reserve', () => {
    const g = rig('smg');
    g.input.fire = true;
    g.run(30 * 0.075 + 0.1);
    expect(g.weapons.mag).toBe(0);
    expect(g.sounds('dry_fire')).toBe(1);
    g.input.fire = false;
    g.run(1.6);
    expect([g.weapons.mag, g.weapons.reserve]).toEqual([30, WEAPONS.smg.reserveStart - 30]);
    expect(g.weapons.reloading).toBe(0);
  });

  test('shells go in one at a time and a click interrupts with what is loaded', () => {
    const g = rig('shotgun');
    for (let i = 0; i < 4; i++) {
      g.tap('fire');
      g.run(0.9);
    }
    g.tap('reload');
    const { ReloadStart, ReloadInsert } = CLIPS.shotgun;
    g.run(ReloadStart.seconds + ReloadInsert.seconds + ReloadInsert.insert_s! + 0.02);
    expect(g.weapons.mag).toBe(4);
    g.tap('fire');
    g.run(0.2);
    expect(g.count('shot')).toBe(5);
    expect(g.weapons.mag).toBe(3);
    expect(g.weapons.reserve).toBe(WEAPONS.shotgun.reserveStart - 2);
  });

  test('the last rifle shot keeps its case until the reload opens the bolt, then five go in at once', () => {
    const g = rig('rifle');
    const { magSize, reserveStart, interval } = WEAPONS.rifle;
    for (let i = 0; i < magSize; i++) {
      g.tap('fire');
      g.run(i < magSize - 1 ? interval : CLIPS.rifle.Fire.seconds);
    }
    expect([g.count('shot'), g.count('casing')]).toEqual([magSize, magSize - 1]);
    expect(g.weapons.anim.clip).toBe('Reload');
    g.run(CLIPS.rifle.Reload.insert_s! - 0.05);
    expect([g.weapons.mag, g.count('casing')]).toEqual([0, magSize]);
    g.run(0.1);
    expect([g.weapons.mag, g.weapons.reserve]).toEqual([magSize, reserveStart - magSize]);
  });

  test('a rifle that is not empty takes single rounds, and a click closes the bolt before it fires', () => {
    const g = rig('rifle');
    for (let i = 0; i < 3; i++) {
      g.tap('fire');
      g.run(WEAPONS.rifle.interval);
    }
    g.tap('reload');
    const { ReloadStart, ReloadInsert, ReloadEnd } = CLIPS.rifle;
    g.run(ReloadStart.seconds + ReloadInsert.insert_s! + 0.02);
    expect(g.weapons.mag).toBe(3);
    g.tap('fire');
    g.run(ReloadEnd.seconds - 0.05);
    expect(g.count('shot')).toBe(3);
    g.run(0.1);
    expect(g.count('shot')).toBe(4);
    expect(g.weapons.mag).toBe(2);
  });

  test('too few spare rounds for a clip go in one by one', () => {
    const g = rig('rifle');
    const { magSize, reserveStart } = WEAPONS.rifle;
    g.weapons.giveAmmo('rifle', 3 - reserveStart);
    for (let i = 0; i < magSize; i++) {
      g.tap('fire');
      g.run(WEAPONS.rifle.interval);
    }
    g.run(0.1);
    expect(g.weapons.anim.clip).toBe('ReloadStart');
    g.run(4);
    expect([g.weapons.mag, g.weapons.reserve, g.weapons.reloading]).toEqual([3, 0, 0]);
  });

  test('with a gun in hand the melee key kicks', () => {
    const g = rig('smg');
    const d = new Dummy(1, 0, -1.5);
    g.actors.push(d);
    g.tap('melee');
    g.run(KICK.contact + DT);
    expect(d.taken.map((t) => t.source)).toEqual(['kick']);
    expect(g.weapons.anim.weapon).toBe('smg');
  });

  test('giveAmmo stops at the limit', () => {
    const g = rig('shotgun');
    expect(g.weapons.giveAmmo('shotgun', 100)).toBe(WEAPONS.shotgun.reserveMax - WEAPONS.shotgun.reserveStart);
  });
});

describe('hits', () => {
  const ray = (y: number, d = v3(0, 0, -1)) => rayCapsule(v3(0, y, 5), d, v3(0, 1, 0), v3(0, 2, 0), 0.5);

  test('ray against capsule', () => {
    expect(ray(1.5)).toBeCloseTo(4.5);
    expect(ray(2.5 - 1e-6)).toBeCloseTo(5, 1);
    expect(ray(2.6)).toBe(-1);
    expect(ray(1.5, v3(0, 0, 1))).toBe(-1);
    expect(rayCapsule(v3(0, 1.5, 0), v3(0, 0, -1), v3(0, 1, 0), v3(0, 2, 0), 0.5)).toBe(0);
    // Along the axis, and a capsule shrunk to a sphere.
    expect(rayCapsule(v3(0, 5, 0), v3(0, -1, 0), v3(0, 1, 0), v3(0, 2, 0), 0.5)).toBeCloseTo(2.5);
    expect(rayCapsule(v3(0, 1, 5), v3(0, 0, -1), v3(0, 1, 0), v3(0, 1, 0), 0.5)).toBeCloseTo(4.5);
  });

  test('zones and their damage', () => {
    for (const [y, zone] of [[1.6, 'head'], [1.1, 'body'], [0.4, 'leg']] as const) {
      const g = rig('revolver');
      const d = new Dummy(1, 0, -5);
      g.actors.push(d);
      g.input.ads = true;
      g.run(0.3);
      aimAt(g, y, 5);
      g.step();
      g.tap('fire');
      expect(d.taken.map((h) => h.zone)).toEqual([zone]);
      expect(d.total).toBeCloseTo(WEAPONS.revolver.damage * WEAPONS.revolver.zone[zone]);
    }
  });

  test('damage falls off with distance', () => {
    const { near, far, min } = WEAPONS.smg.falloff;
    expect(falloff(WEAPONS.smg, near)).toBe(1);
    expect(falloff(WEAPONS.smg, (near + far) / 2)).toBeCloseTo((1 + min) / 2);
    expect(falloff(WEAPONS.smg, far * 2)).toBeCloseTo(min);
  });

  test('a point-blank shell lands whole, in one hurt call per zone with one attack id', () => {
    const g = rig('shotgun');
    const d = new Dummy(1, 0, -1.2);
    const behind = new Dummy(2, 0, -2.5);
    g.actors.push(d, behind);
    aimAt(g, 1.12, 1.2);
    g.step();
    g.tap('fire');
    expect(d.taken).toHaveLength(1);
    expect(d.total).toBeCloseTo(WEAPONS.shotgun.damage * WEAPONS.shotgun.pellets);
    expect(d.taken[0].knockdown).toBeCloseTo(WEAPONS.shotgun.knockdown);
    expect(behind.taken).toHaveLength(0);
    expect(g.count('hit')).toBe(1);
    expect(g.count('tracer')).toBe(0);
  });

  test('walls stop bullets', () => {
    const g = rig('revolver');
    const d = new Dummy(1, 0, -5);
    g.actors.push(d);
    g.wallAt = 3;
    g.tap('fire');
    expect(d.taken).toHaveLength(0);
    expect(g.count('impact')).toBe(1);
  });
});

describe('recoil', () => {
  test('comes back to where the aim started', () => {
    const g = rig('smg');
    g.input.fire = true;
    g.run(1);
    g.input.fire = false;
    expect(g.player.recoilPitch * (180 / Math.PI)).toBeGreaterThan(3);
    g.run(1.5);
    expect(g.player.recoilPitch).toBeCloseTo(0, 6);
    expect(g.player.recoilYaw).toBeCloseTo(0, 6);
  });

  test('pulling down is kept and never leaves the aim below the starting point', () => {
    for (const fold of [false, true]) {
      const g = rig('smg');
      if (fold) {
        g.weapons.onFold = (yaw, pitch) => {
          g.input.yaw += yaw;
          g.input.pitch += pitch;
        };
      }
      g.input.fire = true;
      for (let i = 0; i < 120; i++) {
        g.input.pitch -= 0.0004;
        g.step();
      }
      g.input.fire = false;
      const before = g.player.pitch;
      expect(before).toBeGreaterThan(0);
      g.run(1.5);
      // Only the first steps of the pull came before any recoil and moved the aim itself.
      expect(Math.abs(g.player.pitch)).toBeLessThan(0.001);
      // With folding, the mouse angles hold the whole aim again, so nothing piles up in the offset.
      if (fold) expect(g.player.recoilPitch).toBeCloseTo(0, 6);
    }
  });

  test('an overcorrected aim stays where the player put it', () => {
    const g = rig('revolver');
    g.tap('fire');
    g.run(0.05);
    g.input.pitch -= 0.1;
    g.step();
    const held = g.player.pitch;
    g.run(1);
    expect(g.player.pitch).toBeCloseTo(held, 2);
  });
});

describe('machete and kick', () => {
  test('a sweep hits everyone in the arc once, and nobody behind', () => {
    const g = rig('machete');
    const near = [new Dummy(1, -0.9, -1.3), new Dummy(2, 0.9, -1.3)];
    const out = [new Dummy(3, 0, 1.2), new Dummy(4, 0, -4)];
    g.actors.push(...near, ...out);
    g.tap('fire');
    g.run(0.5);
    expect(near.map((d) => d.total)).toEqual([46, 46]);
    expect(near[0].taken[0].attackId).toBe(near[1].taken[0].attackId);
    expect(out.map((d) => d.total)).toEqual([0, 0]);
    expect(g.count('hitstop')).toBe(1);
  });

  test('holding charges to 80, and queued clicks chain a combo', () => {
    const g = rig('machete');
    const d = new Dummy(1, 0, -1.5);
    g.actors.push(d);
    g.input.fire = true;
    g.run(1.1);
    expect(d.total).toBe(0);
    expect(g.weapons.charge).toBe(1);
    g.input.fire = false;
    g.run(0.2);
    expect(d.total).toBe(WEAPONS.machete.damage + MACHETE.chargeDamage);
    g.run(1);
    d.taken.length = 0;
    g.player.tacCharge = 9;
    for (let i = 0; i < 3; i++) {
      g.tap('fire');
      g.run(i ? MACHETE.chainAt - MACHETE.chainStart - 2 * DT : 0.2);
    }
    g.run(0.6);
    expect(d.taken).toHaveLength(3);
    expect(d.taken[2].force).toBeGreaterThan(d.taken[0].force);
  });

  test('swings and chops spend stamina, and the less is left the slower the next swing', () => {
    const g = rig('machete');
    const d = new Dummy(1, 0, -1.5);
    g.actors.push(d);
    /** Seconds from the click to the hit. Nothing refills stamina here: that is the player's. */
    const swing = (stamina: number) => {
      g.player.tacCharge = stamina;
      const hits = d.taken.length, start = g.time;
      g.tap('fire');
      while (d.taken.length === hits) g.step();
      const took = g.time - start;
      g.run(2);
      return took;
    };
    const fresh = swing(1);
    expect(g.player.tacCharge).toBeCloseTo(0.6);
    expect(swing(0.4)).toBeCloseTo(fresh);
    const tired = swing(0.39), spent = swing(0.19);
    expect(tired).toBeGreaterThan(fresh * 1.3);
    expect(spent).toBeGreaterThan(tired * 1.3);
    expect(g.player.tacCharge).toBe(0);

    g.player.tacCharge = 1;
    g.input.fire = true;
    g.run(1.1);
    expect(g.player.tacCharge).toBe(1);
    g.input.fire = false;
    g.run(0.2);
    expect(g.player.tacCharge).toBeCloseTo(0.4);
  });

  test('a kick reaches one target, harder from a sprint', () => {
    const g = rig('revolver');
    const d = new Dummy(1, 0, -1.5);
    g.actors.push(d);
    g.tap('kick');
    g.run(KICK.contact + DT);
    expect(d.total).toBe(KICK.damage);
    g.run(KICK.cooldown - KICK.contact);
    g.player.sprinting = true;
    g.tap('kick');
    g.run(KICK.contact + DT);
    expect(d.total).toBe(KICK.damage + KICK.runDamage);
  });

  test('a kick spends stamina, and a tired one lands later and keeps the gun down longer', () => {
    const kick = (stamina: number) => {
      const g = rig('smg'), d = new Dummy(1, 0, -1.5);
      g.actors.push(d);
      g.player.tacCharge = stamina;
      const start = g.time;
      g.tap('kick');
      expect(g.player.straining).toBe(true);
      while (!d.taken.length) g.step();
      const landed = g.time - start;
      g.input.fire = true;
      while (!g.count('shot')) g.step();
      return { landed, up: g.time - start, left: g.player.tacCharge };
    };
    const fresh = kick(1), spent = kick(0.1), { pace } = MACHETE.tired[0];
    expect(fresh.left).toBeCloseTo(1 - KICK.stamina);
    expect(spent.left).toBe(0);
    expect(Math.abs(spent.landed - fresh.landed / pace)).toBeLessThan(0.03);
    expect(Math.abs(spent.up - fresh.up / pace)).toBeLessThan(0.03);
  });

  test('a kick stops the reload, and the gun fires once it is back up', () => {
    const g = rig('smg');
    g.input.fire = true;
    g.run(0.3);
    g.input.fire = false;
    g.run(0.3);
    const mag = g.weapons.mag;
    g.tap('reload');
    g.run(0.5);
    expect(g.weapons.reloading).toBeGreaterThan(0);
    g.tap('kick');
    expect(g.weapons.reloading).toBe(0);
    g.input.fire = g.input.ads = true;
    g.run(KICK.gunDown - 3 * DT);
    expect(g.weapons.mag).toBe(mag);
    expect(g.weapons.aim).toBe(0);
    g.run(4 * DT);
    expect(g.weapons.mag).toBe(mag - 1);
  });

  test('an empty gun reloads by itself after a kick, and a shell already in stays in', () => {
    const g = rig('shotgun');
    const { ReloadStart, ReloadInsert } = CLIPS.shotgun;
    while (g.weapons.mag > 0) {
      g.tap('fire');
      g.run(1);
    }
    g.run(ReloadStart.seconds + ReloadInsert.seconds);
    const mag = g.weapons.mag;
    expect(mag).toBeGreaterThan(0);
    g.tap('kick');
    g.run(1.5);
    expect(g.weapons.mag).toBe(mag);

    const s = rig('smg');
    s.input.fire = true;
    while (s.weapons.mag > 0) s.step();
    s.input.fire = false;
    s.run(0.6);
    s.tap('kick');
    s.run(KICK.gunDown - 3 * DT);
    expect(s.weapons.reloading).toBe(0);
    s.run(0.1);
    expect(s.weapons.reloading).toBeGreaterThan(0);
  });

  test('a kick drops the guard and cuts a swing short', () => {
    const g = rig('machete');
    g.input.ads = true;
    g.run(0.2);
    expect(g.weapons.guarding).toBe(true);
    g.tap('kick');
    expect(g.weapons.guarding).toBe(false);
    g.run(KICK.cooldown);
    expect(g.weapons.guarding).toBe(true);
    g.input.ads = false;
    g.run(0.1);
    const d = new Dummy(1, 0.9, -1.3);
    g.actors.push(d);
    g.tap('fire');
    g.tap('kick');
    g.run(0.4);
    expect(d.taken.filter((t) => t.source === 'machete')).toHaveLength(0);
  });
});

describe('plates', () => {
  /** A gun in hand, ready, and a vest with this much room. */
  const plated = (room: number, weapon: WeaponId = 'smg') => {
    const g = rig(weapon);
    const vest = { room, spare: room, seated: 0, seat() { this.room--; this.spare--; this.seated++; } };
    g.weapons.vest = vest satisfies Vest;
    g.run(1);
    return { ...g, g, vest };
  };
  const out = CLIPS.smg.SwitchOut.seconds;

  test('a tap puts in one plate, and the gun comes back by itself', () => {
    const { g, vest } = plated(3);
    g.tap('plate');
    g.run(out + PLATING.insert_s - 0.05);
    expect([vest.seated, g.weapons.anim.weapon]).toEqual([0, 'plate']);
    g.run(0.1);
    expect(vest.seated).toBe(1);
    g.run(2);
    expect([vest.seated, g.weapons.anim.weapon]).toEqual([1, 'smg']);
    g.tap('fire');
    expect(g.count('shot')).toBe(1);
  });

  test('more taps queue more plates, never more than fit, and the gun stays down in between', () => {
    const { g, vest } = plated(2);
    for (let i = 0; i < 4; i++) g.tap('plate');
    g.run(out + PLATING.seconds + PLATING.insert_s);
    expect([vest.seated, g.weapons.anim.weapon]).toEqual([2, 'plate']);
    g.run(3);
    expect(vest.seated).toBe(2);
  });

  test('holding goes on until the vest is full, and letting go finishes the plate in hand', () => {
    const full = plated(3);
    full.input.plate = true;
    full.g.run(out + 3 * PLATING.seconds + 1);
    expect([full.vest.seated, full.g.weapons.anim.weapon]).toEqual([3, 'smg']);

    const some = plated(3);
    some.input.plate = true;
    some.g.run(out + PLATING.seconds + 0.1);
    some.input.plate = false;
    some.g.run(3);
    expect(some.vest.seated).toBe(2);
  });

  test.each(['fire', 'kick', 'slot1', 'slot3'] as const)('%s calls it off and keeps the plate', (button) => {
    const { g, vest } = plated(3);
    g.tap('plate');
    g.tap('plate');
    g.run(0.5);
    g.tap(button);
    g.run(3);
    expect(vest.seated).toBe(0);
    expect(g.weapons.anim.weapon).toBe(button === 'slot3' ? 'machete' : 'smg');
    expect(g.count('shot')).toBe(button === 'fire' ? 1 : 0);
  });

  test('without a spare plate the key only says so, and the gun stays up', () => {
    const { g } = plated(0);
    g.tap('plate');
    g.run(0.5);
    expect([g.count('noPlates'), g.weapons.anim.weapon]).toEqual([1, 'smg']);
  });

  test('a reload gives way, and is made up for afterwards', () => {
    const { g, vest } = plated(1);
    g.input.fire = true;
    while (g.weapons.mag > 0) g.step();
    g.input.fire = false;
    g.run(0.5);
    expect(g.weapons.reloading).toBeGreaterThan(0);
    g.tap('plate');
    g.run(5);
    expect([vest.seated, g.weapons.mag]).toEqual([1, WEAPONS.smg.magSize]);
  });
});

test('clip times match the models', () => {
  const read = (name: string) => {
    const glb = readFileSync(`public/models/${name}.glb`);
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    return JSON.parse(json.nodes.find((n: { extras?: { clips?: string } }) => n.extras?.clips).extras.clips);
  };
  const leg = read('leg').Kick;
  expect(Math.abs(leg.contact_s - KICK.contact)).toBeLessThan(DT);
  expect(leg.seconds).toBeLessThan(KICK.gunDown);
  const { seconds, insert_s } = PLATING;
  expect(read('plate').Insert).toMatchObject({ seconds, insert_s });
  for (const id of WEAPON_IDS) {
    const info = read(id);
    for (const [clip, def] of Object.entries(CLIPS[id])) {
      expect(info[clip], `${id} ${clip}`).toMatchObject(def);
      expect(info[clip].loop).toBe(!!def.loop);
      const twin = AIMED_CLIPS[clip];
      if (twin && info[twin]) expect(info[twin].seconds).toBe(def.seconds);
    }
    if (info.Fire?.interval_s) expect(WEAPONS[id].interval).toBe(info.Fire.interval_s);
  }
});
