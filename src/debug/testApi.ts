import type { InputFrame } from '../core/input';
import type { Vec3 } from '../core/math';
import type { EnemyKind } from '../data/enemies';
import type { Game } from '../game';
import { SIM_HZ } from '../sim/sim';
import { frameBench } from './bench';

const round = (p: Vec3) => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) });

/** window.__morro: deterministic hooks for the browser test, screenshots and debugging. */
export function installTestApi(game: Game) {
  const api = {
    game,
    /** Start playing without pointer lock, driven only by setInput and step. */
    drive() {
      game.driven = true;
      game.start();
      return api.state();
    },
    setInput(partial: Partial<InputFrame>) {
      Object.assign(game.input.frame, partial);
    },
    step(seconds: number) {
      for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) game.step();
      return api.state();
    },
    teleport(p: Vec3, yaw?: number, pitch = 0) {
      game.sim.player.spawn(p, yaw ?? game.sim.player.yaw);
      if (yaw !== undefined) api.setInput({ yaw, pitch });
    },
    /** Point at a world position. */
    aimAt(p: Vec3) {
      const pl = game.sim.player;
      const dx = p.x - pl.pos.x, dy = p.y - pl.pos.y - pl.eye, dz = p.z - pl.pos.z;
      api.setInput({ yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
    },
    state() {
      const { player: p, weapons: w, health: h, actors, time, kills } = game.sim;
      return {
        time: +time.toFixed(3), kills,
        player: { pos: round(p.pos), vel: round(p.vel), speed: +p.speed.toFixed(2), state: p.state, grounded: p.grounded, yaw: p.yaw, pitch: p.pitch },
        weapon: { id: w.current, mag: w.mag, reserve: w.reserve, aim: w.aim },
        health: h.health, plates: [...h.plates],
        actors: actors.map((a) => ({ id: a.id, kind: a.kind, pos: round(a.pos), alive: a.alive, hp: a.hp, clip: a.anim?.clip })),
      };
    },
    /** Enemies at a spot, or called in from out of sight when there is none. */
    spawn(kind: EnemyKind, at?: Vec3, options: { yaw?: number; hunting?: boolean; count?: number } = {}) {
      if (!at) return game.sim.arena.spawn(kind, options.count ?? 1);
      return game.sim.enemies.spawn(kind, at, options.yaw ?? 0, { hunting: options.hunting ?? true })?.id;
    },
    /** Draw calls and triangles of the last frame, and average frame time. */
    perf: () => game.perf(),
    /** Frame times: bench().spots(), fight(), run(1, 3), ride(). Budgets are in src/data/budgets.ts. */
    bench: () => frameBench(game),
  };
  (window as unknown as { __morro: typeof api }).__morro = api;
}
