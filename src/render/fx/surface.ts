import type { Vec3 } from '../../core/math';
import { CUTOUT } from '../../data/textures';
import type { ConvexSolid } from '../../world/convex';

/** Floor coverings are at most this thick. */
const THIN = 0.05;

interface Layer { x0: number; x1: number; z0: number; z1: number; bottom: number; top: number }

/** What marks have to know about a map beyond what stops a bullet: thin floor coverings drawn on top of it, and wire fences. */
export class Surfaces {
  private readonly layers: Layer[] = [];

  constructor(private readonly solids: readonly ConvexSolid[] = []) {
    for (const s of solids) {
      if (s.collide !== false) continue;
      const l: Layer = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, bottom: Infinity, top: -Infinity };
      for (const f of s.faces) {
        for (const p of f.points) {
          l.x0 = Math.min(l.x0, p.x);
          l.x1 = Math.max(l.x1, p.x);
          l.z0 = Math.min(l.z0, p.z);
          l.z1 = Math.max(l.z1, p.z);
          l.bottom = Math.min(l.bottom, p.y);
          l.top = Math.max(l.top, p.y);
        }
      }
      if (l.top - l.bottom <= THIN) this.layers.push(l);
    }
  }

  /** Raises a point on a floor to the top of whatever covers it there. */
  settle(p: Vec3, normal: Vec3): Vec3 {
    if (normal.y < 0.99) return p;
    for (const l of this.layers) {
      if (p.x > l.x0 && p.x < l.x1 && p.z > l.z0 && p.z < l.z1 && p.y > l.bottom - THIN && p.y < l.top) return { x: p.x, y: l.top, z: p.z };
    }
    return p;
  }

  /** A mark on this solid would hang in the holes, or stay behind when it moves away. */
  open(solid: number): boolean {
    return solid < 0 || !!this.solids[solid]?.faces.some((f) => CUTOUT.has(f.tex));
  }
}
