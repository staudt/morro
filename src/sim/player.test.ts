import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../core/events';
import { emptyInput, type InputFrame } from '../core/input';
import { v3, type Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import { MOVEMENT } from '../data/movement';
import { WADE } from '../data/sea';
import { boxSolid, type ConvexSolid } from '../world/convex';
import { CollisionWorld } from '../world/trace';
import { Player } from './player';
import type { SimContext } from './types';

const DT = 1 / 120;
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => boxSolid(v3(x0, y0, z0), v3(x1, y1, z1));
const FLOOR = box(-100, -1, -100, 100, 0, 100);

/** Side profile in (forward, y) extruded along x. Forward is -Z, where yaw 0 looks. Clockwise with forward to the right. */
function extrude(profile: [number, number][], x0 = -10, x1 = 10): ConvexSolid {
  const at = (x: number, i: number): Vec3 => v3(x, profile[i % profile.length][1], -profile[i % profile.length][0]);
  const ids = profile.map((_, i) => i);
  return {
    surface: 'concrete',
    faces: [
      { tex: '', points: ids.map((i) => at(x1, i)).reverse() },
      { tex: '', points: ids.map((i) => at(x0, i)) },
      ...ids.map((i) => ({ tex: '', points: [at(x1, i), at(x1, i + 1), at(x0, i + 1), at(x0, i)] })),
    ],
  };
}

function yawed(x: number, z: number, w: number, d: number, yaw: number, y0: number, y1: number): ConvexSolid {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const solid = box(-w / 2, y0, -d / 2, w / 2, y1, d / 2);
  for (const f of solid.faces) for (const p of f.points) [p.x, p.z] = [x + p.x * c + p.z * s, z - p.x * s + p.z * c];
  return solid;
}

/** Runs a Player with held buttons, the way Sim does. */
class Rig {
  readonly player = new Player();
  readonly input: InputFrame = emptyInput();
  readonly events: GameEvent[] = [];
  readonly noises: number[] = [];
  readonly actors = [];
  readonly world: CollisionWorld;
  private readonly prev = emptyInput();
  time = 0;

  constructor(solids: ConvexSolid[], at = v3(), hold: Partial<InputFrame> = {}) {
    this.world = new CollisionWorld(solids);
    this.player.spawn(at, 0);
    this.step(3);
    Object.assign(this.input, hold);
  }
  pressed(b: keyof InputFrame) { return !!this.input[b] && !this.prev[b]; }
  released(b: keyof InputFrame) { return !this.input[b] && !!this.prev[b]; }
  emit(e: GameEvent) { this.events.push(e); }
  noise(_: Vec3, r: number) { this.noises.push(r); }

  step(n = 1, hold: Partial<InputFrame> = {}) {
    Object.assign(this.input, hold);
    for (let i = 0; i < n; i++) {
      this.player.update(DT, this as unknown as SimContext);
      this.time += DT;
      Object.assign(this.prev, this.input);
    }
    return this;
  }
  /** Steps until the condition holds. Returns the seconds it took. */
  until(done: (p: Player) => boolean, max = 5): number {
    const t0 = this.time;
    while (!done(this.player)) {
      this.step();
      if (this.time - t0 > max) throw new Error(`never happened: ${done}`);
    }
    return this.time - t0;
  }
  count(type: GameEvent['type']) { return this.events.filter((e) => e.type === type).length; }
  /** Metres ahead of the origin. */
  get ahead() { return -this.player.pos.z; }
  get inside() {
    const { pos, height } = this.player;
    return this.world.overlaps(v3(pos.x, pos.y + height / 2, pos.z), v3(0.35, height / 2, 0.35));
  }
}
const RUN = { moveY: 1, sprint: true };
const { walk, sprint, strafeMul, cap } = MOVEMENT.speed;
/** Already sprinting at full speed. */
const sprinter = (solids: ConvexSolid[] = [FLOOR], at = v3()) => {
  const r = new Rig(solids, at, RUN);
  r.until((p) => p.speed > sprint - 0.01);
  return r;
};

describe('running', () => {
  test('reaches walking speed fast and stops crisply', () => {
    const r = new Rig([FLOOR], v3(), { moveY: 1 });
    expect(r.until((p) => p.speed > walk - 0.01)).toBeCloseTo(0.12, 1);
    r.step(60);
    expect(r.player.speed).toBeCloseTo(walk, 3);
    r.input.moveY = 0;
    expect(r.until((p) => p.speed === 0)).toBeLessThan(0.15);
    r.step(30, { moveX: 1 });
    expect(r.player.speed).toBeCloseTo(walk * strafeMul, 3);
    expect(r.player.vel.x).toBeGreaterThan(4);
  });

  test('tac sprint: double tap, runs out, falls back to sprint and recharges', () => {
    const r = new Rig([FLOOR], v3(), RUN);
    r.step(10);
    expect(r.player.tacSprint).toBe(false);
    r.step(5, { sprint: false }).step(1, { sprint: true });
    expect(r.player.tacSprint).toBe(true);
    const t = r.until((p) => !p.tacSprint);
    expect(t).toBeCloseTo(2.5, 1);
    r.step(60);
    expect(r.player.sprinting).toBe(true);
    expect(r.player.speed).toBeCloseTo(sprint, 2);
    expect(r.until((p) => p.tacCharge === 1)).toBeCloseTo(3.5, 1);
    r.player.blockSprint = true;
    r.step();
    expect(r.player.sprinting).toBe(false);
  });

  test('footsteps are louder when sprinting and silent when standing', () => {
    const r = sprinter();
    r.step(120);
    expect(r.noises.filter((n) => n === MOVEMENT.noise.sprint).length).toBeGreaterThanOrEqual(3);
    r.step(60, { moveY: 0 });
    r.noises.length = 0;
    r.step(60);
    expect(r.noises).toEqual([]);
  });

  test('a shove moves the player, fades, and makes no footsteps', () => {
    const r = new Rig([FLOOR]);
    r.player.push(6, 0, 0);
    r.step(120);
    expect(r.player.pos.x).toBeGreaterThan(0.5);
    expect(r.player.speed).toBe(0);
    expect(r.count('footstep')).toBe(0);
  });
});

describe('jumping', () => {
  test('apex is a metre and landing is reported once', () => {
    const r = new Rig([FLOOR]);
    r.step(1, { jump: true });
    let top = 0;
    r.until((p) => (top = Math.max(top, p.pos.y), p.grounded));
    expect(top).toBeCloseTo(1, 1);
    expect(r.count('land')).toBe(1);
    r.step(60);
    expect(r.count('jump')).toBe(1);
  });

  test('coyote time and jump buffer', () => {
    const r = sprinter([box(-5, -1, -5, 5, 5, 100), FLOOR], v3(0, 5, 0));
    r.until((p) => !p.grounded);
    r.step(8).step(1, { jump: true });
    expect(r.player.vel.y).toBeGreaterThan(5);
    r.step(1, { jump: false });
    r.until((p) => p.vel.y < 0 && p.pos.y < 0.8);
    r.step(1, { jump: true });
    r.until((p) => p.grounded);
    r.step(2);
    expect(r.count('jump')).toBe(2);
  });

  test('air control bends the path and starts from standstill, but never adds or loses speed at a run', () => {
    const r = sprinter();
    r.step(1, { jump: true });
    const v = r.player.speed;
    r.step(50, { yaw: 1 });
    expect(r.player.grounded).toBe(false);
    expect(r.player.speed).toBeCloseTo(v, 3);
    expect(r.player.vel.x).toBeLessThan(-3);

    const s = new Rig([FLOOR]);
    s.step(1, { jump: true }).step(60, { moveY: 1 });
    expect(s.player.speed).toBeCloseTo(walk, 2);
  });
});

describe('sliding', () => {
  /** Slides from a sprint. Returns distance and duration. */
  const slide = (r: Rig) => {
    const from = r.ahead;
    r.step(1, { crouch: true });
    expect(r.player.state).toBe('slide');
    expect(r.player.speed).toBeGreaterThan(MOVEMENT.slide.speed - 0.2);
    r.step(1, { crouch: false });
    const time = r.until((p) => p.state !== 'slide');
    return { time, length: r.ahead - from };
  };
  const slope = (deg: number) => {
    const h = 60 * Math.tan((deg * Math.PI) / 180);
    // Rises (or falls, for negative angles) going forward from the origin.
    return deg > 0 ? extrude([[0, 0], [60, h], [60, 0]]) : extrude([[0, 0], [60, h], [0, h]]);
  };
  const LEDGE = box(-10, -40, 0, 10, 0, 100);

  test('a flat slide lasts about 0.9 s, then runs on', () => {
    const r = sprinter();
    const { time, length } = slide(r);
    expect(time).toBeGreaterThan(0.8);
    expect(time).toBeLessThan(1);
    expect(length).toBeGreaterThan(6);
    expect(length).toBeLessThan(9);
    r.step(60);
    expect(r.player.sprinting).toBe(true);
    expect(r.player.crouching).toBe(false);
  });

  test('holding crouch ends in a crouch, tapping it again cancels', () => {
    const r = sprinter();
    r.step(1, { crouch: true });
    r.until((p) => p.state !== 'slide');
    expect(r.player.crouching).toBe(true);

    const c = sprinter();
    c.step(10, { crouch: true }).step(10, { crouch: false }).step(1, { crouch: true });
    expect(c.player.state).toBe('ground');
    expect(c.player.crouching).toBe(false);
    // Too soon for another full-speed slide.
    const v = c.step(5, { crouch: false }).player.speed;
    c.step(1, { crouch: true });
    expect(c.player.speed).toBeLessThanOrEqual(v);
  });

  test('slopes: faster down, shorter up', () => {
    const down = sprinter([slope(-20), LEDGE], v3(0, 0, 3));
    down.step(1, { crouch: true }).step(100);
    expect(down.player.state).toBe('slide');
    expect(down.player.speed).toBeGreaterThan(MOVEMENT.slide.speed);
    expect(down.player.speed).toBeLessThanOrEqual(cap + 1e-6);
    const up = sprinter([slope(20), LEDGE], v3(0, 0, 2.5));
    expect(slide(up).time).toBeLessThan(0.7);
  });

  /** Slide-hops along the flat, pressing jump `wait` seconds after each landing. Returns the best speed. */
  const chain = (wait: number) => {
    const r = sprinter();
    let best = 0;
    r.step(12, { crouch: true });
    for (let i = 0; i < 8; i++) {
      r.step(1, { jump: true }).step(1, { jump: false });
      r.until((p) => (best = Math.max(best, p.speed), p.grounded));
      if (r.player.state !== 'slide') break;
      r.step(Math.round(wait * 120));
      best = Math.max(best, r.player.speed);
    }
    return best;
  };
  test('well timed slide hops reach the cap and never pass it, sloppy ones do not', () => {
    expect(chain(0.05)).toBeCloseTo(cap, 3);
    expect(chain(0)).toBeLessThanOrEqual(cap + 1e-6);
    expect(chain(0.25)).toBeLessThan(cap - 0.9);
  });
});

describe('ledges, steps and slopes', () => {
  const ledge = (h: number, ...more: ConvexSolid[]) => new Rig([FLOOR, box(-3, 0, -6, 3, h, -1), ...more], v3(), { moveY: 1 });
  /** Walks into the ledge and jumps. */
  const climb = (r: Rig) => {
    r.step(40).step(1, { jump: true }).step(110, { jump: false });
    return r.player.pos.y;
  };

  test('mantles up to three metres, not 3.4', () => {
    for (const h of [0.7, 1.2, 2, 3]) {
      const r = ledge(h);
      expect(climb(r)).toBeCloseTo(h, 1);
      expect(r.count('mantle')).toBe(1);
      expect(r.inside).toBe(false);
    }
    expect(climb(ledge(3.4))).toBeCloseTo(0, 1);
  });

  test('needs room on top, but squeezes through a window crouched', () => {
    expect(climb(ledge(1.5, box(-3, 2.3, -6, 3, 4, -1)))).toBeCloseTo(0, 1);
    const r = ledge(1, box(-3, 2.2, -6, 3, 4, -1));
    expect(climb(r)).toBeCloseTo(1, 1);
    expect(r.player.crouching).toBe(true);
  });

  test('a sprinting vault keeps the pace', () => {
    const r = sprinter([FLOOR, box(-3, 0, -8.5, 3, 0.9, -8)]);
    r.until(() => r.ahead > 7);
    r.step(1, { jump: true }).step(1, { jump: false });
    expect(r.player.state).toBe('mantle');
    expect(r.until((p) => p.state !== 'mantle')).toBeLessThan(0.25);
    expect(r.player.speed).toBeGreaterThan(sprint * 0.9);
  });

  test('stairs cost no speed, the eye glides and walking down never leaves the ground', () => {
    const stairs = Array.from({ length: 12 }, (_, i) => box(-2, 0, -40, 2, (i + 1) * 0.25, -2 - i * 0.3));
    const r = new Rig([FLOOR, ...stairs], v3(), { moveY: 1 });
    r.step(30);
    let worst = 0, slowest = 9;
    const stride = () => {
      const { player: p } = r;
      slowest = Math.min(slowest, p.speed);
      worst = Math.max(worst, Math.abs(p.pos.y + p.eye - p.prevPos.y - p.prevEye));
    };
    r.until((p) => (stride(), p.pos.y > 2.9));
    expect(slowest).toBeGreaterThan(walk - 0.1);
    // A bare step would move the camera 0.25 at once.
    expect(worst).toBeLessThan(0.08);
    r.step(30, { yaw: Math.PI, moveY: 0 }).step(1, { moveY: 1 });
    r.until((p) => (expect(p.grounded).toBe(true), p.pos.y < 0.1));
    expect(r.count('land')).toBe(0);
  });

  test('a 30 degree ramp is walkable, a 50 degree one is not', () => {
    const r = new Rig([FLOOR, extrude([[2, 0], [2 + 5.196, 3], [30, 3], [30, 0]])], v3(), { moveY: 1 });
    r.step(30);
    r.until((p) => (expect(p.speed).toBeGreaterThan(walk - 0.2), p.pos.y > 2.9));
    r.step(30, { yaw: Math.PI, moveY: 0 }).step(1, { moveY: 1 });
    r.until((p) => (expect(p.grounded).toBe(true), p.pos.y < 0.1));

    const steep = new Rig([FLOOR, extrude([[2, 0], [2 + 2.517, 3], [30, 3], [30, 0]])], v3(), { moveY: 1 });
    steep.step(240);
    expect(steep.player.pos.y).toBeLessThan(0.5);
  });
});

describe('walls', () => {
  test('running along a wall of many flush boxes never snags', () => {
    const wall = Array.from({ length: 50 }, (_, i) => box(0.5, 0, 4 - i, 1, 3, 5 - i));
    // Pushing slightly into the wall all the way.
    const r = sprinter([FLOOR, ...wall], v3(0, 0, 3));
    r.input.yaw = -0.2;
    r.step(40);
    for (let i = 0; i < 400; i++) {
      r.step();
      expect(r.player.speed).toBeGreaterThan(6);
    }
    expect(r.ahead).toBeGreaterThan(15);
  });

  test('slides round an outside corner of turned walls and gets out of an inside one', () => {
    const r = sprinter([FLOOR, yawed(0.4, -5, 3, 3, Math.PI / 4, 0, 3)]);
    r.step(240);
    expect(r.ahead).toBeGreaterThan(9);
    // Two walls closing in a V.
    const v = sprinter([FLOOR, yawed(-1.5, -5, 0.3, 8, -0.5, 0, 3), yawed(1.5, -5, 0.3, 8, 0.5, 0, 3)]);
    v.step(200);
    expect(v.inside).toBe(false);
    const stop = v.ahead;
    v.step(60, { yaw: Math.PI });
    expect(v.ahead).toBeLessThan(stop - 1.5);
  });

  test('60 m/s does not go through a 0.1 m wall or floor', () => {
    const r = new Rig([FLOOR, box(2, 0, -5, 2.1, 5, 5)]);
    r.player.push(60, 0, 0);
    r.step(60);
    expect(r.player.pos.x).toBeLessThan(2);
    const f = new Rig([box(-5, 0, -5, 5, 0.1, 5)], v3(0, 3, 0));
    f.player.push(0, -60, 0);
    f.step(60);
    expect(f.player.pos.y).toBeCloseTo(0.1, 1);
  });

  test('cannot stand up under a low ceiling', () => {
    const r = new Rig([FLOOR, box(-2, 1.3, -8, 2, 3, -2)], v3(), { moveY: 1, crouch: true });
    r.until(() => r.ahead > 4);
    r.step(30, { crouch: false });
    expect(r.player.crouching).toBe(true);
    expect(r.inside).toBe(false);
    r.until(() => r.ahead > 8.5);
    r.step(10);
    expect(r.player.crouching).toBe(false);
    expect(r.player.eye).toBeGreaterThan(1.2);
  });
});

test('falling out of the map is flagged until the next spawn', () => {
  const r = new Rig([box(-1, -1, -1, 1, 0, 1)], v3(5, 0, 0));
  r.until((p) => p.fellOut);
  r.player.spawn(v3(), 0);
  r.step(10);
  expect(r.player).toMatchObject({ fellOut: false, grounded: true });
});

test('random play in a messy room never ends inside a solid, and repeats exactly', () => {
  const play = (seed: number) => {
    const rng = new Rng(seed);
    const solids = [
      FLOOR, box(-6, 4, -6, 6, 5, 6), box(-7, 0, -7, -6, 5, 7), box(6, 0, -7, 7, 5, 7), box(-7, 0, -7, 7, 5, -6), box(-7, 0, 6, 7, 5, 7),
      extrude([[1, 0], [4, 2], [4, 0]], -5, -3), extrude([[-4, 0], [-2, 3], [-2, 0]], 2, 4),
    ];
    for (let i = 0; i < 22; i++) {
      const y = rng.chance(0.6) ? 0 : rng.range(0.5, 2.5);
      const at: [number, number] = [rng.range(-6, 6), rng.range(-6, 6)];
      if (Math.hypot(...at) > 1.8) solids.push(yawed(...at, rng.range(0.1, 2), rng.range(0.1, 2), rng.range(0, 3), y, y + rng.range(0.2, 2)));
    }
    const r = new Rig(solids);
    for (let i = 0; i < 260; i++) {
      r.step(0, {
        moveX: rng.int(-1, 1), moveY: rng.chance(0.75) ? 1 : -1, yaw: rng.range(-4, 4),
        sprint: rng.chance(0.7), crouch: rng.chance(0.3), jump: rng.chance(0.4),
      });
      if (rng.chance(0.03)) r.player.push(rng.range(-20, 20), rng.range(0, 6), rng.range(-20, 20));
      for (let k = rng.int(2, 25); k > 0; k--) {
        r.step();
        if (r.inside) throw new Error(`inside at seed ${seed}, input ${i}, ${JSON.stringify(r.player.pos)} ${r.player.state}`);
      }
      expect(r.player.pos.y).toBeGreaterThan(-0.01);
    }
    return { pos: r.player.pos.toArray(), mantles: r.count('mantle'), slides: r.count('slide') };
  };
  const a = play(1);
  expect(play(1)).toEqual(a);
  let mantles = a.mantles;
  for (let s = 2; s < 8; s++) mantles += play(s).mantles;
  expect(mantles).toBeGreaterThan(5);
});

describe('in the sea', () => {
  /** A flat sea bed this far under the surface. */
  const under = (depth: number, hold: Partial<InputFrame> = {}, shore = -100) => {
    const r = new Rig([FLOOR]);
    Object.assign(r, { sea: { y: depth, shore, slope: 0.1, x: [-100, 100], z: 100 } });
    return r.step(240, { moveY: 1, ...hold });
  };

  test('wading slows down with the depth, and nobody slides through the water', () => {
    const [dry, shallow, deep] = [-1, 0.3, 2].map((d) => under(d).player.speed);
    expect(dry).toBeCloseTo(walk, 2);
    expect(shallow).toBeLessThan(dry);
    expect(deep).toBeCloseTo(walk * WADE.slow, 1);
    const slides = (depth: number) => { const r = under(depth, { sprint: true }); r.step(30, { crouch: true }); return r.count('slide'); };
    expect(slides(-1)).toBe(1);
    expect(slides(WADE.deep)).toBe(0);
  });

  test('a cellar below sea level is dry', () => {
    expect(under(2, {}, 100).player.speed).toBeCloseTo(walk, 2);
  });

  test('steps in the water carry farther', () => {
    const loudest = (depth: number) => Math.max(...under(depth).noises);
    expect(loudest(0.1)).toBeGreaterThan(loudest(-1));
  });
});
