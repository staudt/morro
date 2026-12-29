import { Vector3 } from 'three';
import { v3, type Vec3 } from '../core/math';
import { BODY, SIZES } from '../data/enemies';
import { newHit, type CollisionWorld } from '../world/trace';

const WALKABLE = Math.cos((BODY.maxSlope * Math.PI) / 180);
/** Falling bodies this close to the floor have landed. */
const TOUCH = 0.02;
/** Clipped motion leaves the surface by this many m/s, so rounding can't press it back in. */
const LIFT = 1e-4;

/** Moves an enemy's box through the world: walls, steps, slopes, falling and shoves. A simpler take on the player's mover. */
export class EnemyBody {
  /** Feet. */
  readonly pos = new Vector3();
  /** Horizontal velocity it chooses itself. */
  vx = 0;
  vz = 0;
  /** Shoves, which fade by themselves. */
  kx = 0;
  kz = 0;
  vy = 0;
  grounded = true;
  /** Something stopped the last move. */
  blocked = false;
  /** Horizontal metres covered by the last move. */
  moved = 0;

  private readonly normal = v3(0, 1, 0);
  private stuck = true;
  /** Seconds in the air without falling: wedged somewhere. */
  private hanging = 0;
  /** Standing still since the last ground check, so there is nothing to do. */
  private resting = false;
  private readonly v = v3();
  private readonly from = v3();
  private readonly to = v3();
  private readonly half: Vec3;
  private readonly hit = newHit();

  constructor(private readonly world: CollisionWorld, readonly size: { halfWidth: number; height: number } = SIZES.man) {
    this.half = v3(size.halfWidth, size.height / 2, size.halfWidth);
  }

  place(at: Vec3) {
    this.pos.set(at.x, at.y, at.z);
    this.vx = this.vz = this.kx = this.kz = this.vy = 0;
    this.grounded = this.stuck = true;
    this.resting = false;
  }

  /** Whether the box fits here. */
  fits(at: Vec3): boolean {
    this.from.x = at.x;
    this.from.y = at.y + this.half.y;
    this.from.z = at.z;
    return !this.world.overlaps(this.from, this.half);
  }

  shove(x: number, z: number) {
    this.kx += x;
    this.kz += z;
    const s = Math.hypot(this.kx, this.kz);
    if (s <= BODY.knockMax) return;
    this.kx *= BODY.knockMax / s;
    this.kz *= BODY.knockMax / s;
  }

  get shoved() { return Math.hypot(this.kx, this.kz); }

  /** One step. `ox` and `oz` are velocities for this step only, such as the crowd's pressure. */
  move(dt: number, ox = 0, oz = 0) {
    const { pos, v, normal } = this;
    const x = this.vx + this.kx + ox, z = this.vz + this.kz + oz;
    if (this.kx !== 0 || this.kz !== 0) {
      const keep = Math.exp(-(this.grounded ? BODY.knockDrag : BODY.knockAirDrag) * dt);
      this.kx *= keep;
      this.kz *= keep;
      if (Math.abs(this.kx) + Math.abs(this.kz) < 0.05) this.kx = this.kz = 0;
    }
    this.blocked = false;
    this.moved = 0;
    if (this.stuck) this.free();
    if (this.grounded && x === 0 && z === 0 && this.resting) return;
    const x0 = pos.x, y0 = pos.y, z0 = pos.z;
    v.x = x;
    v.z = z;
    if (this.grounded) {
      v.y = -(normal.x * x + normal.z * z) / normal.y;
      this.blocked = this.walk(dt);
      this.grounded = this.settle(BODY.step);
      if (!this.grounded) this.vy = this.hanging = 0;
    } else {
      this.vy = Math.max(-BODY.maxFall, this.vy - BODY.gravity * dt);
      v.y = this.vy;
      this.blocked = this.slide(dt, false);
      this.hanging = pos.y < y0 - 0.001 ? 0 : this.hanging + dt;
      this.grounded = this.settle(TOUCH) || this.hanging > 0.5;
      if (this.grounded) this.vy = 0;
    }
    this.resting = this.grounded && x === 0 && z === 0;
    this.moved = Math.hypot(pos.x - x0, pos.z - z0);
  }

  /** Scripted motion that still respects walls: climbing. Returns false when something stopped it. */
  shift(x: number, y: number, z: number): boolean {
    this.resting = false;
    return !this.sweep(x, y, z);
  }

  /** Lets go after a scripted motion. */
  drop() {
    this.grounded = this.resting = false;
    this.vx = this.vz = this.vy = this.hanging = 0;
  }

  /** Sweep the box by an offset and move there. True if something stopped it, described by `hit`. */
  private sweep(x: number, y: number, z: number): boolean {
    const { from, to, hit, pos, half } = this;
    from.x = pos.x;
    from.y = pos.y + half.y;
    from.z = pos.z;
    to.x = from.x + x;
    to.y = from.y + y;
    to.z = from.z + z;
    this.world.sweep(from, to, half, hit);
    if (hit.startSolid) this.stuck = true;
    pos.x = hit.end.x;
    pos.y = hit.end.y - half.y;
    pos.z = hit.end.z;
    return hit.hit;
  }

  /** Out of any wall the short way. False if it can't be done. */
  unstick(): boolean {
    this.free();
    return !this.stuck;
  }

  private free() {
    const { from, pos, half } = this;
    from.x = pos.x;
    from.y = pos.y + half.y;
    from.z = pos.z;
    if (this.world.overlaps(from, half)) {
      if (!this.world.unstick(from, half)) return;
      pos.set(from.x, from.y - half.y, from.z);
    }
    this.stuck = false;
  }

  /** Finds walkable ground up to `reach` below and stands on it. */
  private settle(reach: number): boolean {
    const { pos, hit, normal } = this;
    const { x, y, z } = pos;
    if (this.vy <= 0 && this.sweep(0, -reach, 0) && hit.normal.y >= WALKABLE) {
      normal.x = hit.normal.x;
      normal.y = hit.normal.y;
      normal.z = hit.normal.z;
      return true;
    }
    pos.set(x, y, z);
    return false;
  }

  /** Slide along the ground, retried from a step higher when something blocks the way. */
  private walk(dt: number): boolean {
    const { pos, v, hit } = this;
    const x0 = pos.x, y0 = pos.y, z0 = pos.z;
    const vx = v.x, vy = v.y, vz = v.z;
    if (!this.slide(dt, true)) return false;
    const x1 = pos.x, y1 = pos.y, z1 = pos.z;
    pos.set(x0, y0, z0);
    this.sweep(0, BODY.step, 0);
    const rise = pos.y - y0;
    v.x = vx;
    v.y = vy;
    v.z = vz;
    const blocked = this.slide(dt, true);
    const landed = this.sweep(0, -rise, 0) && hit.normal.y >= WALKABLE;
    const plain = (x1 - x0) ** 2 + (z1 - z0) ** 2;
    if (landed && (pos.x - x0) ** 2 + (pos.z - z0) ** 2 > plain + 1e-8) return blocked;
    pos.set(x1, y1, z1);
    return true;
  }

  /** Moves by v * dt along whatever is in the way. True if a wall was hit. */
  private slide(dt: number, ground: boolean): boolean {
    const { v, hit } = this;
    let left = dt;
    let walls = 0;
    let px = 0, py = 0, pz = 0;
    for (let bump = 0; bump < 4 && left > 1e-9; bump++) {
      if (!this.sweep(v.x * left, v.y * left, v.z * left)) break;
      left *= 1 - hit.fraction;
      let { x, y, z } = hit.normal;
      if (y >= WALKABLE) {
        // Walkable slopes redirect the motion without costing speed.
        v.y = Math.max(v.y, -(x * v.x + z * v.z) / y + LIFT);
        continue;
      }
      const l = Math.hypot(x, z);
      // On the ground anything steep is a wall, so it can't lift the body or press it into the floor.
      if (ground && l > 0.1) {
        x /= l;
        y = 0;
        z /= l;
      }
      const into = LIFT - (v.x * x + v.y * y + v.z * z);
      v.x += x * into;
      v.y += y * into;
      v.z += z * into;
      if (walls++ && v.x * px + v.y * py + v.z * pz < 0) {
        // Pushed back into the previous wall: only the crease between the two is left.
        const cx = y * pz - z * py, cy = z * px - x * pz, cz = x * py - y * px;
        const c = cx * cx + cy * cy + cz * cz;
        const along = c > 1e-6 && !ground ? (v.x * cx + v.y * cy + v.z * cz) / c : 0;
        v.x = cx * along;
        v.y = cy * along;
        v.z = cz * along;
      }
      px = x;
      py = y;
      pz = z;
    }
    return walls > 0;
  }
}
