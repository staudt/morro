import type { SoundName } from '../data/sounds';
import { lerp, type Vec3 } from '../core/math';
import { COVER as C } from '../data/flora';
import { species, type Plant } from './scatter';
import type { Ground } from './terrain';

/**
 * How high and how thick the leaves are in every half metre of the forest. Decides who is hidden and whose steps rustle.
 * Leaves stop neither bodies nor bullets, so this is kept apart from what can be hit.
 */
export class Undergrowth {
  private readonly high: Float32Array;
  private readonly thick: Float32Array;
  private readonly w: number;
  private readonly h: number;

  constructor(readonly ground: Ground, plants: readonly Plant[]) {
    const { x: [x0, x1], z: [z0, z1] } = ground.def;
    this.w = Math.ceil((x1 - x0) / C.cell);
    this.h = Math.ceil((z1 - z0) / C.cell);
    this.high = new Float32Array(this.w * this.h);
    this.thick = new Float32Array(this.w * this.h);
    for (const p of plants) {
      const { cover, shapes } = species(p.kind);
      if (!cover) continue;
      const [radius, height, thickness] = cover[shapes.indexOf(p.shape)];
      const r = (radius * p.scale) / C.cell, cx = (p.pos.x - x0) / C.cell, cz = (p.pos.z - z0) / C.cell;
      for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(this.h - 1, cz + r); j++) {
        for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(this.w - 1, cx + r); i++) {
          if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2 > r * r) continue;
          const at = j * this.w + i;
          this.high[at] = Math.max(this.high[at], height * p.scale);
          this.thick[at] = Math.max(this.thick[at], thickness);
        }
      }
    }
  }

  private cell(x: number, z: number): number {
    const i = Math.floor((x - this.ground.def.x[0]) / C.cell), j = Math.floor((z - this.ground.def.z[0]) / C.cell);
    return i >= 0 && j >= 0 && i < this.w && j < this.h ? j * this.w + i : -1;
  }

  /** Can eyes at `from` make out something at `to`? Walls and trunks are somebody else's business. */
  clear(from: Vec3, to: Vec3): boolean {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, dist = Math.hypot(dx, dy, dz);
    if (dist < C.close) return true;
    if (dist > this.sight(to)) return false;
    let leaves = 0;
    for (let d = C.eyes + C.cell / 2; d < dist; d += C.cell) {
      const t = d / dist, x = from.x + dx * t, z = from.z + dz * t, at = this.cell(x, z);
      if (at < 0 || this.thick[at] === 0) continue;
      if (from.y + dy * t - this.ground.height(x, z) > this.high[at]) continue;
      leaves += this.thick[at] * C.cell;
      if (leaves > C.through) return false;
    }
    return true;
  }

  /** How far away the mist lets anybody be seen who stands here. */
  private sight({ x, z }: Vec3): number {
    const { ground } = this;
    if (!ground.inside(x, z)) return Infinity;
    const { open, deep } = ground.def.air;
    return lerp(open.fog.far, deep.fog.far, ground.deep(x, z)) * C.mist;
  }

  /** What a step sounds like here, or null on a floor or outside the forest. */
  step({ x, y, z }: Vec3): SoundName | null {
    const { ground } = this, at = this.cell(x, z);
    if (at < 0 || y > ground.height(x, z) + 0.3) return null;
    if (ground.offStream(x, z) < 0) return 'splash';
    return this.thick[at] >= C.rustles ? 'rustle' : 'step_earth';
  }

  /** How much farther than usual a step carries here. */
  loud(pos: Vec3): number {
    const sound = this.step(pos);
    return sound === 'splash' || sound === 'rustle' ? C.loud : 1;
  }
}
