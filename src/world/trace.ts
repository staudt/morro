import type { Vec3 } from '../core/math';
import type { Surface } from '../core/events';
import type { ConvexSolid } from './convex';

export interface TraceHit {
  hit: boolean;
  /** 0..1 along the segment where the box (or point) stops, already backed off a hair from the surface. */
  fraction: number;
  /** Position of the box centre (or point) at `fraction`. */
  end: Vec3;
  /** Outward normal of the surface that stopped it. Only meaningful when `hit`. */
  normal: Vec3;
  surface: Surface;
  /** Index into the solids array, or -1. */
  solid: number;
  /** Index of the moving thing that was hit, or -1. `solid` is -1 then. */
  mover: number;
  /** Started inside a solid. Such a solid only blocks motion that goes deeper into it. */
  startSolid: boolean;
}

export const newHit = (): TraceHit => ({
  hit: false, fraction: 1, end: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, surface: 'concrete', solid: -1, mover: -1, startSolid: false,
});

/** A piece of the world that moves without turning, such as a cabin. Its shape is given around its own origin. */
export interface Mover {
  readonly shape: CollisionWorld;
  /** Where its origin is now. */
  readonly pos: Vec3;
}

/** A stopped body rests this far from the surface, in metres. */
export const TRACE_EPSILON = 0.001;
/** Moves that stay at least this far out aren't hits. Below the back-off, so sliding along a wall can't snag on its seams. */
const KEEP_OUT = TRACE_EPSILON / 4;
/** Penetration up to this counts as touching, not as being inside. */
const SLOP = 1e-5;
const LEAF_SIZE = 4;
/** How far the plane of an opened solid moves, in metres. A power of two far beyond any map, so that it comes back to the same place. */
const OPENED = 2 ** 20;
const POINT: Vec3 = { x: 0, y: 0, z: 0 };
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;

/**
 * Supporting planes of a solid as [nx, ny, nz, d], where inside means n.p < d. Sweeping a box is the same as tracing a
 * point against these planes pushed out by the box. For that to be exact the list also needs the box's own face
 * directions (the first six planes) and every solid edge crossed with every box edge (bevels, after `faceEnd`).
 */
function solidPlanes(solid: ConvexSolid): { planes: number[]; faceEnd: number; min: number[]; max: number[] } {
  const pts = solid.faces.flatMap((f) => f.points);
  const planes: number[] = [];
  const support = (x: number, y: number, z: number) => {
    let d = -Infinity;
    for (const p of pts) d = Math.max(d, p.x * x + p.y * y + p.z * z);
    return d;
  };
  const add = (x: number, y: number, z: number) => {
    for (let i = 0; i < planes.length; i += 4) {
      if (Math.abs(planes[i] - x) + Math.abs(planes[i + 1] - y) + Math.abs(planes[i + 2] - z) < 1e-5) return;
    }
    // Adding 0 turns -0 into 0, which would leak into reported normals.
    planes.push(x + 0, y + 0, z + 0, support(x, y, z));
  };
  for (const [x, y, z] of AXES) {
    add(x, y, z);
    add(-x, -y, -z);
  }
  const max = [planes[3], planes[11], planes[19]];
  const min = [-planes[7], -planes[15], -planes[23]];

  for (const { points } of solid.faces) {
    // Newell's method: works for any polygon, even with collinear points.
    let x = 0, y = 0, z = 0;
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      x += (p.y - q.y) * (p.z + q.z);
      y += (p.z - q.z) * (p.x + q.x);
      z += (p.x - q.x) * (p.y + q.y);
    });
    const l = Math.hypot(x, y, z);
    if (l > 1e-9) add(x / l, y / l, z / l);
  }
  const faceEnd = planes.length;

  for (const { points } of solid.faces) {
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      const ex = q.x - p.x, ey = q.y - p.y, ez = q.z - p.z;
      const el = Math.hypot(ex, ey, ez);
      if (el < 1e-6) return;
      // An edge along an axis only produces directions that are already covered.
      if (Math.max(Math.abs(ex), Math.abs(ey), Math.abs(ez)) > el * (1 - 1e-9)) return;
      for (const [ax, ay, az] of AXES) {
        const x = ey * az - ez * ay, y = ez * ax - ex * az, z = ex * ay - ey * ax;
        const l = Math.hypot(x, y, z);
        if (l < el * 1e-4) continue;
        for (const s of [1 / l, -1 / l]) {
          // Keep it only if the whole solid is behind the plane through this edge.
          if (support(x * s, y * s, z * s) - (x * p.x + y * p.y + z * p.z) * s < 1e-5) add(x * s, y * s, z * s);
        }
      }
    });
  }
  return { planes, faceEnd, min, max };
}

export class CollisionWorld {
  // Everything is flat so a trace touches little memory and allocates nothing.
  private readonly planes: Float64Array;
  /** Per solid: index of its first plane, one past its face planes (rays stop here), one past its bevels. */
  private readonly first: Int32Array;
  private readonly faceEnd: Int32Array;
  private readonly last: Int32Array;
  private readonly stopsShots: Uint8Array;

  // Bounding volume tree in depth-first order: the left child of node i is i + 1.
  private readonly nodeBox: Float64Array;
  private readonly nodeRight: Int32Array;
  private readonly nodeAxis: Uint8Array;
  /** Leaves: range in `order`. Inner nodes have count 0. */
  private readonly nodeFirst: Int32Array;
  private readonly nodeCount: Int32Array;
  private readonly order: Int32Array;
  private readonly stack = new Int32Array(64);
  /** Everything that asks about this world also meets these, wherever they are at that moment. */
  readonly movers: Mover[] = [];
  private readonly localA: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly localB: Vec3 = { x: 0, y: 0, z: 0 };

  // Result of the last cast.
  private best = 1;
  private bestPlane = -1;
  private bestSolid = -1;
  private inside = false;

  constructor(readonly solids: readonly ConvexSolid[]) {
    const n = solids.length;
    this.first = new Int32Array(n);
    this.faceEnd = new Int32Array(n);
    this.last = new Int32Array(n);
    this.stopsShots = new Uint8Array(n);
    const planes: number[] = [];
    const lo: number[][] = [];
    const hi: number[][] = [];
    const used: number[] = [];
    solids.forEach((s, i) => {
      if (s.collide === false || s.faces.length === 0) return;
      const built = solidPlanes(s);
      this.first[i] = planes.length;
      this.faceEnd[i] = planes.length + built.faceEnd;
      for (const v of built.planes) planes.push(v);
      this.last[i] = planes.length;
      this.stopsShots[i] = s.blocksShots === false ? 0 : 1;
      lo[i] = built.min;
      hi[i] = built.max;
      used.push(i);
    });
    this.planes = Float64Array.from(planes);

    const box: number[] = [], right: number[] = [], axis: number[] = [], start: number[] = [], count: number[] = [];
    const order: number[] = [];
    const build = (ids: number[]) => {
      const node = count.length;
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const i of ids) {
        for (let a = 0; a < 3; a++) {
          b[a] = Math.min(b[a], lo[i][a] - TRACE_EPSILON);
          b[a + 3] = Math.max(b[a + 3], hi[i][a] + TRACE_EPSILON);
          const mid = lo[i][a] + hi[i][a];
          c[a] = Math.min(c[a], mid);
          c[a + 3] = Math.max(c[a + 3], mid);
        }
      }
      const size = [c[3] - c[0], c[4] - c[1], c[5] - c[2]];
      const split = size.indexOf(Math.max(...size));
      box.push(...b);
      right.push(0);
      axis.push(split);
      start.push(order.length);
      if (ids.length <= LEAF_SIZE) {
        count.push(ids.length);
        order.push(...ids);
        return;
      }
      count.push(0);
      ids.sort((i, j) => lo[i][split] + hi[i][split] - lo[j][split] - hi[j][split] || i - j);
      const half = ids.length >> 1;
      build(ids.slice(0, half));
      right[node] = count.length;
      build(ids.slice(half));
    };
    if (used.length) build(used);
    this.nodeBox = Float64Array.from(box);
    this.nodeRight = Int32Array.from(right);
    this.nodeAxis = Uint8Array.from(axis);
    this.nodeFirst = Int32Array.from(start);
    this.nodeCount = Int32Array.from(count);
    this.order = Int32Array.from(order);
  }

  /** Takes a solid out of the world, or puts it back. Its first plane moves far away, so traces need no check of their own. */
  setOpen(solid: number, open: boolean) {
    const d = this.first[solid] + 3, away = this.planes[d] < -OPENED / 2;
    if (away !== open) this.planes[d] += open ? -OPENED : OPENED;
  }

  /** Sweep an axis-aligned box, given by its CENTRE and half extents, from a to b. */
  sweep(a: Vec3, b: Vec3, half: Vec3, out: TraceHit): TraceHit {
    this.cast(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, half.x, half.y, half.z, false, false);
    if (!this.movers.length) return this.report(a, b, out);
    const { x, y, z } = a, dx = b.x - x, dy = b.y - y, dz = b.z - z;
    return this.meetMovers(x, y, z, dx, dy, dz, half, false, this.report(a, b, out));
  }

  /** The same against a single solid, as if it were alone in the world. */
  sweepSolid(solid: number, a: Vec3, b: Vec3, half: Vec3, out: TraceHit): TraceHit {
    this.best = 1;
    this.bestPlane = this.bestSolid = -1;
    this.inside = false;
    this.castSolid(solid, a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, half.x, half.y, half.z, this.last[solid]);
    return this.report(a, b, out);
  }

  /** Thin ray for bullets and sight. Skips solids with blocksShots === false. */
  ray(a: Vec3, b: Vec3, out: TraceHit): TraceHit {
    this.cast(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, 0, 0, 0, true, false);
    if (!this.movers.length) return this.report(a, b, out);
    const { x, y, z } = a, dx = b.x - x, dy = b.y - y, dz = b.z - z;
    return this.meetMovers(x, y, z, dx, dy, dz, POINT, true, this.report(a, b, out));
  }

  /** Shortens a finished trace to the first moving thing in its way. Where one touches the fixed world, the fixed world wins. */
  private meetMovers(ax: number, ay: number, az: number, dx: number, dy: number, dz: number, half: Vec3, shots: boolean, out: TraceHit): TraceHit {
    const { localA: a, localB: b } = this;
    for (let i = 0; i < this.movers.length; i++) {
      const { shape, pos } = this.movers[i];
      shape.cast(ax - pos.x, ay - pos.y, az - pos.z, dx, dy, dz, half.x, half.y, half.z, shots, false);
      const inside = out.startSolid || shape.inside;
      if (shape.bestSolid >= 0 && shape.best < out.fraction) {
        a.x = ax - pos.x;
        a.y = ay - pos.y;
        a.z = az - pos.z;
        b.x = a.x + dx;
        b.y = a.y + dy;
        b.z = a.z + dz;
        shape.report(a, b, out);
        out.end.x += pos.x;
        out.end.y += pos.y;
        out.end.z += pos.z;
        out.solid = -1;
        out.mover = i;
      }
      out.startSolid = inside;
    }
    return out;
  }

  /** Does a box at this centre touch any colliding solid? Resting against a surface doesn't count. */
  overlaps(center: Vec3, half: Vec3): boolean {
    return this.findOverlap(center, half) >= 0 || this.moverOverlapping(center, half) >= 0;
  }

  private moverOverlapping(center: Vec3, half: Vec3): number {
    for (let i = 0; i < this.movers.length; i++) if (this.movers[i].shape.findOverlap(this.around(i, center), half) >= 0) return i;
    return -1;
  }

  /** A point as a moving thing sees it. */
  private around(mover: number, p: Vec3): Vec3 {
    const { localA: a } = this, { pos } = this.movers[mover];
    a.x = p.x - pos.x;
    a.y = p.y - pos.y;
    a.z = p.z - pos.z;
    return a;
  }

  /** True when nothing blocks sight between two points. */
  clear(a: Vec3, b: Vec3): boolean {
    this.cast(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, 0, 0, 0, true, true);
    if (this.bestSolid >= 0 || this.inside) return false;
    for (const { shape, pos } of this.movers) {
      shape.cast(a.x - pos.x, a.y - pos.y, a.z - pos.z, b.x - a.x, b.y - a.y, b.z - a.z, 0, 0, 0, true, true);
      if (shape.bestSolid >= 0 || shape.inside) return false;
    }
    return true;
  }

  /** Move an overlapping box out the shortest way, in place. Returns false if it is still stuck. */
  unstick(center: Vec3, half: Vec3): boolean {
    for (let n = 0; n < 12; n++) {
      if (this.pushOut(center, half)) continue;
      const mover = this.moverOverlapping(center, half);
      if (mover < 0) return true;
      const { shape, pos } = this.movers[mover], local = this.around(mover, center);
      shape.pushOut(local, half);
      center.x = local.x + pos.x;
      center.y = local.y + pos.y;
      center.z = local.z + pos.z;
    }
    return !this.overlaps(center, half);
  }

  /** Out of one solid the box is inside of. False if there is none. */
  private pushOut(center: Vec3, half: Vec3): boolean {
    const s = this.findOverlap(center, half);
    if (s < 0) return false;
    const pl = this.planes;
    let depth = -Infinity, at = -1;
    for (let i = this.first[s]; i < this.last[s]; i += 4) {
      const d = this.distance(i, center, half);
      if (d > depth) depth = d, at = i;
    }
    const push = TRACE_EPSILON - depth;
    center.x += pl[at] * push;
    center.y += pl[at + 1] * push;
    center.z += pl[at + 2] * push;
    return true;
  }

  private distance(i: number, c: Vec3, h: Vec3): number {
    const pl = this.planes;
    const x = pl[i], y = pl[i + 1], z = pl[i + 2];
    return x * c.x + y * c.y + z * c.z - pl[i + 3] - Math.abs(x) * h.x - Math.abs(y) * h.y - Math.abs(z) * h.z;
  }

  private findOverlap(c: Vec3, h: Vec3): number {
    const { stack, nodeBox: nb } = this;
    let top = 0;
    if (this.nodeCount.length) stack[top++] = 0;
    while (top > 0) {
      const node = stack[--top];
      const o = node * 6;
      if (c.x + h.x < nb[o] || c.x - h.x > nb[o + 3] || c.y + h.y < nb[o + 1] || c.y - h.y > nb[o + 4]
        || c.z + h.z < nb[o + 2] || c.z - h.z > nb[o + 5]) continue;
      const count = this.nodeCount[node];
      if (count === 0) {
        stack[top++] = this.nodeRight[node];
        stack[top++] = node + 1;
        continue;
      }
      const start = this.nodeFirst[node];
      next: for (let k = start; k < start + count; k++) {
        const s = this.order[k];
        for (let i = this.first[s]; i < this.last[s]; i += 4) if (this.distance(i, c, h) >= -SLOP) continue next;
        return s;
      }
    }
    return -1;
  }

  private report(a: Vec3, b: Vec3, out: TraceHit): TraceHit {
    const f = this.best;
    out.hit = this.bestSolid >= 0;
    out.fraction = f;
    out.solid = this.bestSolid;
    out.mover = -1;
    out.startSolid = this.inside;
    // Computed before writing, because `out.end` may be the same object as a or b.
    const x = f === 1 ? b.x : a.x + (b.x - a.x) * f;
    const y = f === 1 ? b.y : a.y + (b.y - a.y) * f;
    const z = f === 1 ? b.z : a.z + (b.z - a.z) * f;
    out.end.x = x;
    out.end.y = y;
    out.end.z = z;
    if (out.hit) {
      const i = this.bestPlane;
      out.normal.x = this.planes[i];
      out.normal.y = this.planes[i + 1];
      out.normal.z = this.planes[i + 2];
      out.surface = this.solids[this.bestSolid].surface;
    }
    return out;
  }

  /** Finds the first solid along the segment. `any` stops at the first one found, near or not. */
  private cast(
    ax: number, ay: number, az: number, dx: number, dy: number, dz: number,
    hx: number, hy: number, hz: number, shots: boolean, any: boolean,
  ) {
    this.best = 1;
    this.bestPlane = this.bestSolid = -1;
    this.inside = false;
    const { stack, nodeBox: nb, nodeCount, nodeAxis, nodeRight, order } = this;
    if (nodeCount.length === 0) return;
    // A huge finite inverse instead of Infinity keeps 0 * inverse from becoming NaN.
    const ix = dx === 0 ? 1e30 : 1 / dx, iy = dy === 0 ? 1e30 : 1 / dy, iz = dz === 0 ? 1e30 : 1 / dz;
    let top = 0;
    stack[top++] = 0;
    while (top > 0) {
      const node = stack[--top];
      const o = node * 6;
      let t0 = (nb[o] - hx - ax) * ix, t1 = (nb[o + 3] + hx - ax) * ix;
      let near = t0 < t1 ? t0 : t1, far = t0 < t1 ? t1 : t0;
      // Most boxes are missed sideways already.
      if (far < 0 || near > this.best) continue;
      t0 = (nb[o + 1] - hy - ay) * iy;
      t1 = (nb[o + 4] + hy - ay) * iy;
      near = Math.max(near, t0 < t1 ? t0 : t1);
      far = Math.min(far, t0 < t1 ? t1 : t0);
      t0 = (nb[o + 2] - hz - az) * iz;
      t1 = (nb[o + 5] + hz - az) * iz;
      near = Math.max(near, t0 < t1 ? t0 : t1);
      far = Math.min(far, t0 < t1 ? t1 : t0);
      if (near > far || far < 0 || near > this.best) continue;
      const count = nodeCount[node];
      if (count === 0) {
        const axis = nodeAxis[node];
        const forward = (axis === 0 ? dx : axis === 1 ? dy : dz) >= 0;
        // Nearer child on top, so far ones are usually skipped.
        stack[top++] = forward ? nodeRight[node] : node + 1;
        stack[top++] = forward ? node + 1 : nodeRight[node];
        continue;
      }
      const start = this.nodeFirst[node];
      for (let k = start; k < start + count; k++) {
        const s = order[k];
        if (shots && this.stopsShots[s] === 0) continue;
        this.castSolid(s, ax, ay, az, dx, dy, dz, hx, hy, hz, shots ? this.faceEnd[s] : this.last[s]);
        if (any && this.bestSolid >= 0) return;
      }
    }
  }

  private castSolid(
    s: number, ax: number, ay: number, az: number, dx: number, dy: number, dz: number,
    hx: number, hy: number, hz: number, end: number,
  ) {
    const pl = this.planes;
    let enter = -1, leave = Infinity;
    let hitPlane = -1, hitD = 0, hitMove = 0;
    let depth = -Infinity, depthPlane = -1, depthMove = 0;
    for (let i = this.first[s]; i < end; i += 4) {
      const x = pl[i], y = pl[i + 1], z = pl[i + 2];
      const d = x * ax + y * ay + z * az - pl[i + 3]
        - (x < 0 ? -x : x) * hx - (y < 0 ? -y : y) * hy - (z < 0 ? -z : z) * hz;
      const move = x * dx + y * dy + z * dz;
      if (d >= -SLOP) {
        // Outside this plane: a miss unless the motion crosses it.
        if (move >= -1e-9 || d + move >= KEEP_OUT) return;
        const t = d <= 0 ? 0 : -d / move;
        if (t > enter) {
          enter = t;
          hitPlane = i;
          hitD = d;
          hitMove = move;
        }
      } else {
        if (move > 0 && -d / move < leave) leave = -d / move;
        if (d > depth) {
          depth = d;
          depthPlane = i;
          depthMove = move;
        }
      }
    }
    if (hitPlane < 0) {
      this.inside = true;
      // Never deeper through the nearest way out, but free in every other direction.
      if (depthMove < -1e-9 && this.best > 0) {
        this.best = 0;
        this.bestPlane = depthPlane;
        this.bestSolid = s;
      }
      return;
    }
    if (enter >= leave) return;
    const f = Math.max(0, (hitD - TRACE_EPSILON) / -hitMove);
    if (f < this.best) {
      this.best = f;
      this.bestPlane = hitPlane;
      this.bestSolid = s;
    }
  }
}
