import { v3, type Vec3 } from '../core/math';
import { BUDGETS } from '../data/budgets';
import type { EnemyKind } from '../data/enemies';
import type { Game } from '../game';
import { FlowField, type NavStep } from '../world/nav';

const SIZE = [1600, 900] as const;
const STEPS_PER_FRAME = 2, FRAME = 1 / 60;
/** Frames drawn before measuring, and measured, at each spot. */
const WARM = 8, SHOTS = 25;
const WORST = 8;
const FIGHT: EnemyKind[] = ['possessed', 'possessed', 'possessed', 'sprinter', 'sprinter', 'electrician', 'bruiser', 'gangster', 'gangster', 'militia', 'militia', 'militia'];

interface Frame { ms: number; sim: number; draw: number; gpu: number; at: string; fresh: string }

const one = (n: number) => +n.toFixed(1);

/** Frame times in the real renderer. Needs `drive()` first. Waits for the graphics card after every frame, so nothing is hidden. */
export function frameBench(game: Game) {
  const { renderer } = game.stage;
  const gl = renderer.getContext(), pixel = new Uint8Array(4);
  const memory = () => [renderer.info.programs?.length ?? 0, renderer.info.memory.textures, renderer.info.memory.geometries];

  const frame = (steps = STEPS_PER_FRAME): Frame => {
    const before = memory(), t0 = performance.now();
    for (let i = 0; i < steps; i++) game.step();
    const t1 = performance.now();
    game.render(1, FRAME);
    const t2 = performance.now();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const t3 = performance.now(), { pos } = game.sim.player;
    const fresh = memory().map((n, i) => n - before[i]).map((n, i) => (n > 0 ? `${n} ${['programs', 'textures', 'geometries'][i]}` : '')).filter(Boolean).join(', ');
    return { ms: one(t3 - t0), sim: one(t1 - t0), draw: one(t2 - t1), gpu: one(t3 - t2), at: `${pos.x.toFixed(0)}, ${pos.y.toFixed(0)}, ${pos.z.toFixed(0)}`, fresh };
  };
  const sized = <T>(f: () => T): T => {
    renderer.setPixelRatio(1);
    renderer.setSize(...SIZE, false);
    game.sim.health.godMode = true;
    try { return f(); } finally { game.stage.resize(); }
  };
  const look = (at: Vec3, yaw: number, pitch = 0) => {
    game.sim.player.spawn(at, yaw);
    Object.assign(game.input.frame, { yaw, pitch });
  };
  const summary = (frames: Frame[]) => {
    const sorted = [...frames].sort((a, b) => b.ms - a.ms);
    return {
      frames: frames.length, avg: one(frames.reduce((s, f) => s + f.ms, 0) / frames.length), p99: sorted[Math.floor(frames.length / 100)].ms,
      hitches: frames.filter((f) => f.ms > BUDGETS.hitch).length, worst: sorted.slice(0, WORST),
    };
  };

  return {
    /** Every start of the map, looking ahead and the other way. */
    spots: () => sized(() => {
      const out: Record<string, { ms: number; calls: number; triangles: number; over: boolean }> = {};
      const starts = game.sim.entities.filter((e) => e.type === 'player_start');
      starts.forEach((e, i) => {
        for (const [name, turn] of [['ahead', 0], ['back', Math.PI]] as const) {
          look(v3(...e.at), ((e.yaw ?? 0) * Math.PI) / 180 + turn);
          for (let n = 0; n < WARM; n++) frame(n ? 0 : STEPS_PER_FRAME);
          const ms = Array.from({ length: SHOTS }, () => frame(0).ms).sort((a, b) => a - b)[SHOTS >> 1], { calls, triangles } = game.perf();
          out[`start ${i + 1} ${name}`] = { ms, calls, triangles, over: ms > BUDGETS.frame.ms || calls > BUDGETS.frame.calls };
        }
      });
      return out;
    }),
    /** A dozen enemies of all kinds around the player, who turns and shoots. Restart the sim afterwards: the others are gone. */
    fight: (seconds = 12) => sized(() => {
      const { sim } = game, start = sim.entities.find((e) => e.type === 'player_start')!;
      look(v3(...start.at), 0);
      // The arena takes only so many at once, and the map holds more.
      sim.enemies.clear();
      const came = FIGHT.filter((kind) => sim.arena.spawn(kind, 1)).length;
      if (came < FIGHT.length) console.warn(`Only ${came} of ${FIGHT.length} enemies found a place`);
      const frames: Frame[] = [], { frame: input } = game.input;
      sim.weapons.reset({ guns: ['smg'], melee: 'machete' });
      for (let i = 0; i < seconds / FRAME; i++) {
        input.yaw += 0.03;
        input.fire = i % 40 < 30;
        input.reload = i % 240 === 200;
        frames.push(frame());
      }
      input.fire = input.reload = false;
      return summary(frames);
    }),
    /** Along the way from one start to another, at the pace of a sprint. */
    run: (from: number, to: number, pace = 10) => sized(() => {
      const { sim } = game, starts = sim.entities.filter((e) => e.type === 'player_start').map((e) => v3(...e.at));
      const field = new FlowField(sim.nav), at = { ...starts[from - 1] }, next: NavStep = { dirX: 0, dirZ: 0, link: 'walk', to: v3() };
      field.setGoal(starts[to - 1]);
      field.finish();
      const frames: Frame[] = [];
      while (frames.length < 3600 && field.next(at, next)) {
        const x = next.to.x - at.x, y = next.to.y - at.y, z = next.to.z - at.z, far = Math.hypot(x, z), share = Math.min(1, (pace * FRAME) / (far || 1));
        at.x += x * share;
        at.y = next.link === 'walk' ? at.y + y * share : next.to.y;
        at.z += z * share;
        look(at, Math.atan2(-next.dirX, -next.dirZ));
        frames.push(frame());
      }
      return summary(frames);
    }),
    /** In a cabin, from one station to the other, looking around. */
    ride: () => sized(() => {
      const { cars } = game.sim;
      if (!cars) return null;
      cars.restart();
      const { pos } = cars.cabins[0], frames: Frame[] = [];
      look(v3(pos.x, pos.y + 0.05, pos.z), 0);
      for (let i = 0; i < (cars.waiting + cars.ride) / FRAME / 2 && frames.length < 2400; i++) {
        game.input.frame.yaw += 0.02;
        // Twice the speed: the ride is long.
        frames.push(frame(STEPS_PER_FRAME * 2));
      }
      return summary(frames);
    }),
  };
}
