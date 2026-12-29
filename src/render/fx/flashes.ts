import { PointLight, type Scene } from 'three';
import type { Vec3 } from '../../core/math';
import { FX, type LightKind } from '../../data/fx';

interface Flash { light: PointLight; power: number; time: number; left: number; owner: number }

/** A few point lights shared by everything that blinks. Their number never changes, or every material would recompile. */
export class Flashes {
  private pool: Flash[] = [];

  constructor(private readonly scene: Scene) {}

  resize(count: number) {
    if (count === this.pool.length) return;
    for (const f of this.pool) this.scene.remove(f.light);
    this.pool = Array.from({ length: count }, () => ({ light: new PointLight(0xffffff, 0, 1, 2), power: 0, time: 1, left: 0, owner: 0 }));
    for (const f of this.pool) this.scene.add(f.light);
  }

  /**
   * Takes a free light, or the weakest one. The first is kept for the muzzle, which must never be missing. Something that glows
   * for longer calls this every frame with an `owner` other than 0, and keeps its light.
   */
  add(kind: LightKind, x: number, y: number, z: number, owner = 0) {
    const def = FX.light[kind];
    let best = this.pool[0];
    if (kind !== 'muzzle') {
      if (this.pool.length < 2) return;
      const own = owner ? this.pool.find((f) => f.owner === owner) : undefined;
      best = own ?? this.pool[1];
      if (!own) for (let i = 2; i < this.pool.length; i++) if (this.pool[i].light.intensity < best.light.intensity) best = this.pool[i];
      if (!own && best.light.intensity > def.power) return;
    }
    if (!best) return;
    best.owner = owner;
    best.light.position.set(x, y, z);
    best.light.color.set(def.color);
    best.light.distance = def.radius;
    best.light.intensity = best.power = def.power;
    best.left = best.time = def.time;
  }

  at(kind: LightKind, p: Vec3, off: Vec3, metres: number) {
    this.add(kind, p.x + off.x * metres, p.y + off.y * metres, p.z + off.z * metres);
  }

  update(dt: number) {
    for (const f of this.pool) {
      if (f.left <= 0) continue;
      f.left = Math.max(0, f.left - dt);
      f.light.intensity = f.power * (f.left / f.time);
    }
  }

  clear() {
    for (const f of this.pool) f.left = f.light.intensity = 0;
  }
}
