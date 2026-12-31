import { Vector3 } from 'three';
import { clamp, damp } from '../core/math';
import { TURRET } from '../data/targets';
import type { MapEntity } from '../world/mapFormat';
import { newHit } from '../world/trace';
import type { Sim } from './sim';

/** Practice gun. Fires bursts at the player while they stand in its zone, and never outside it. */
export class Turret {
  readonly pos: Vector3;
  /** Current aim point, trailing the player. */
  readonly aim = new Vector3();
  /** 0 idle, rising to 1 as it winds up; the model glows with it. */
  warmth = 0;
  private timer: number = TURRET.windup;
  private left = 0;
  private readonly chest = new Vector3();
  private readonly dir = new Vector3();
  private readonly end = new Vector3();
  private readonly hit = newHit();

  constructor(private readonly def: Extract<MapEntity, { type: 'turret' }>) {
    this.pos = new Vector3(def.at[0], def.at[1] + TURRET.height, def.at[2]);
  }

  private sees(p: Vector3) {
    const { at, size } = this.def.zone;
    return Math.abs(p.x - at[0]) < size[0] / 2 && Math.abs(p.z - at[2]) < size[2] / 2 && p.y > at[1] - 0.5 && p.y < at[1] + size[1];
  }

  update(dt: number, sim: Sim) {
    const p = sim.player;
    if (!sim.health.alive || !this.sees(p.pos)) {
      this.timer = TURRET.windup;
      this.left = 0;
      this.warmth = Math.max(0, this.warmth - dt * 2);
      return;
    }
    this.chest.set(p.pos.x, p.pos.y + p.eye * 0.75, p.pos.z);
    if (this.warmth === 0) {
      this.aim.copy(this.chest);
      sim.emit({ type: 'sound', name: 'minigun_spin', pos: { ...this.pos }, cue: TURRET.noise });
    }
    this.warmth = clamp(this.warmth + dt / TURRET.windup, 0, 1);
    this.aim.set(
      damp(this.aim.x, this.chest.x, TURRET.tracking, dt),
      damp(this.aim.y, this.chest.y, TURRET.tracking, dt),
      damp(this.aim.z, this.chest.z, TURRET.tracking, dt),
    );
    if ((this.timer -= dt) > 0) return;
    if (this.left === 0) this.left = TURRET.shots;
    this.left--;
    this.timer += this.left ? TURRET.interval : TURRET.pause;
    this.shoot(sim);
  }

  private shoot(sim: Sim) {
    const { rng } = sim;
    const s = TURRET.spread;
    const from = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    this.dir.subVectors(this.aim, this.pos).normalize();
    this.dir.x += rng.range(-s, s);
    this.dir.y += rng.range(-s, s);
    this.dir.z += rng.range(-s, s);
    this.dir.normalize();
    this.end.copy(this.pos).addScaledVector(this.dir, TURRET.range);
    sim.world.ray(this.pos, this.end, this.hit);
    const reach = this.hit.fraction * TURRET.range;
    // Closest approach of the bullet to the player's chest.
    const along = this.chest.sub(this.pos).dot(this.dir);
    const miss = Math.sqrt(Math.max(0, this.chest.lengthSq() - along * along));
    const struck = along > 0 && along < reach && miss < 0.4;
    const stop = struck ? along : reach;
    const to = { x: from.x + this.dir.x * stop, y: from.y + this.dir.y * stop, z: from.z + this.dir.z * stop };
    sim.emit({ type: 'sound', name: 'minigun_fire', pos: from, cue: TURRET.noise });
    sim.emit({ type: 'tracer', from, to, owner: 'enemy' });
    if (struck) sim.hurtPlayer({ amount: TURRET.damage, from, kind: 'bullet', push: 0 });
    else if (this.hit.hit) sim.emit({ type: 'impact', pos: to, normal: { ...this.hit.normal }, surface: this.hit.surface, kind: 'bullet', moving: this.hit.mover >= 0 });
  }
}
