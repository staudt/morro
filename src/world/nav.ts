import type { Vec3 } from '../core/math';
import type { Rng } from '../core/rng';
import { NAV } from '../data/nav';
import { isEdge, type ConvexSolid } from './convex';
import { newHit, type CollisionWorld } from './trace';

/** walk: just go there, steps and ramps included. drop: walk off an edge. climb: a ledge too high to step onto. */
export type NavLink = 'walk' | 'drop' | 'climb';

/** Where to head next. */
export interface NavStep {
  /** Unit direction on the ground plane. Smoothed for 'walk', straight at the link's end otherwise. */
  dirX: number;
  dirZ: number;
  link: NavLink;
  /** Feet position at the far end of the step. */
  to: Vec3;
}

const KINDS: readonly NavLink[] = ['walk', 'drop', 'climb'];
const WALK = 0, DROP = 1, CLIMB = 2;

// Directions 0-3 are E, S, W, N. Diagonal 4 + i lies between i and i + 1. Each node has one link slot per direction.
const DIRS = 8;
const DX = [1, 0, -1, 0, 1, -1, -1, 1];
const DZ = [0, 1, 0, -1, 1, 1, -1, -1];
const E = 0, S = 1, W = 2, N = 3, SE = 4, NW = 6;

/** Heights closer than this are the same floor. */
const SAME = 0.02;
/** Clearance over an edge while climbing onto it, or while checking the way to a node. */
const LIFT = 0.05;
/** Strides per cell when trying out a walk: one per stair tread, as the body goes up at most one step per stride. */
const STRIDES = Math.ceil(NAV.cell / 0.25);
/** Body used to look for walls between a position and a node. Slim and low, so odd positions still get an answer. */
const PROBE = { halfWidth: 0.2, height: 1 };
/** The same for finding the floor below. Flat, since a noise can come from right under a ceiling. */
const FALL_HEIGHT = 0.1;
/** Nodes keep this far from walls. Touching one, rounding errors would decide whether a sweep gets past. */
const MARGIN = 0.01;
/** Walking this close beside a link's line counts as being on it. */
const OFF_LINE = 0.05;
/** What is in a column: nothing but open ground, something else, or a box this many metres high that leaves no room at all. */
const BUILT = 1, FULL = 2, SKY = 30;
/** Half width of the patch in the middle of a body that has to be over ground. */
const FOOTING = 0.05;

const { step } = NAV.body;

/** A finished grid without the world it belongs to. */
export interface NavData {
  /** First column and number of columns: x0, z0, nx, nz. */
  frame: [number, number, number, number];
  y: Float64Array<ArrayBuffer>;
  column: Int32Array<ArrayBuffer>;
  open: Uint8Array<ArrayBuffer>;
  /** As in the grid, but links are counted from their own node, 0 for none. Neighbours then look alike and compress well. */
  link: Int32Array<ArrayBuffer>;
  kind: Uint8Array<ArrayBuffer>;
  cost: Uint16Array<ArrayBuffer>;
}

function bounds(s: ConvexSolid) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const f of s.faces) for (const p of f.points) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y);
    y1 = Math.max(y1, p.y);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  return { x0, x1, y0, y1, z0, z1 };
}

/**
 * Multi-level grid of places a standing body fits, built once per map. A column holds one node per floor. Only places
 * enemies can get to are kept, so a body on an unreachable perch resolves to the floor beside it.
 */
export class NavGrid {
  /** Link tables, indexed by node * 8 + direction. For FlowField. */
  link = new Int32Array(0);
  kind = new Uint8Array(0);
  /** In 1/unitsPerMetre metres. */
  cost = new Uint16Array(0);
  maxCost = 0;
  /** Links arriving at each node, as indices into the tables above: `into` from intoStart[node] to intoStart[node + 1]. */
  intoStart = new Int32Array(0);
  into = new Int32Array(0);

  private y = new Float64Array(0);
  private column = new Int32Array(0);
  private readonly columnStart: Int32Array;
  /**
   * 1 when a node, its E, S and SE neighbours are all joined by walk links. The bodies swept along those four links
   * cover the whole square, so a body fits anywhere in it.
   */
  private open = new Uint8Array(0);
  /** BUILT where a body touches something other than open ground: elsewhere any two neighbours can be walked between. FULL inside a wall to the sky. */
  private built = new Uint8Array(0);
  /** First column and number of columns, in cells. */
  private readonly x0: number;
  private readonly z0: number;
  private readonly nx: number;
  private readonly nz: number;

  private readonly hit = newHit();
  private readonly a = { x: 0, y: 0, z: 0 };
  private readonly b = { x: 0, y: 0, z: 0 };
  private readonly half = { x: 0, y: 0, z: 0 };

  private readonly halfWidth: number;
  private readonly height: number;

  /** `body`: what has to fit. `climbs`: whether it can get onto ledges. `ready`: the same grid, worked out earlier. */
  constructor(readonly world: CollisionWorld, body: { halfWidth: number; height: number } = NAV.body, private readonly climbs = true, ready?: NavData) {
    this.halfWidth = body.halfWidth;
    this.height = body.height;
    if (ready) {
      [this.x0, this.z0, this.nx, this.nz] = ready.frame;
      this.columnStart = new Int32Array(this.nx * this.nz + 1);
      this.y = ready.y;
      this.column = ready.column;
      this.open = ready.open;
      this.kind = ready.kind;
      this.cost = ready.cost;
      this.link = ready.link.map((to, l) => (to ? (l >> 3) + to : -1));
      this.indexColumns();
      this.indexLinks();
      return;
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const s of world.solids) {
      if (s.collide === false) continue;
      for (const f of s.faces) for (const p of f.points) {
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        z0 = Math.min(z0, p.z);
        z1 = Math.max(z1, p.z);
      }
    }
    const empty = x0 > x1;
    this.x0 = empty ? 0 : Math.floor((x0 - this.halfWidth) / NAV.cell);
    this.z0 = empty ? 0 : Math.floor((z0 - this.halfWidth) / NAV.cell);
    this.nx = empty ? 0 : Math.ceil((x1 + this.halfWidth) / NAV.cell) - this.x0 + 1;
    this.nz = empty ? 0 : Math.ceil((z1 + this.halfWidth) / NAV.cell) - this.z0 + 1;
    this.columnStart = new Int32Array(this.nx * this.nz + 1);
    this.markBuilt();
    this.findFloors();
    this.findWalks();
    this.findJumps();
    this.prune();
    this.indexLinks();
  }

  get size() { return this.y.length; }

  data(): NavData {
    const { x0, z0, nx, nz, y, column, open, kind, cost } = this;
    return { frame: [x0, z0, nx, nz], y, column, open, kind, cost, link: this.link.map((to, l) => (to < 0 ? 0 : to - (l >> 3))) };
  }

  /** Feet position of a node. */
  position(node: number, out: Vec3): Vec3 {
    out.x = this.nodeX(node);
    out.y = this.y[node];
    out.z = this.nodeZ(node);
    return out;
  }

  /** Node under or right next to these feet, or -1. */
  nodeAt(feet: Vec3): number {
    const { x, z } = feet;
    // Two bodies this close overlap, so no wall or floor fits between them and there is nothing to check.
    const own = this.nodeInColumn(this.columnAt(x, z), feet.y, step);
    if (own >= 0) return own;
    // Whoever is in the air belongs to the floor they'd land on.
    const fell = this.sweep(x, feet.y + LIFT, z, x, feet.y - NAV.search.fall, z, this.halfWidth, FALL_HEIGHT);
    const y = fell ? this.hit.end.y - FALL_HEIGHT / 2 : feet.y;
    const below = fell ? this.nodeInColumn(this.columnAt(x, z), y, step) : -1;
    if (below >= 0) return below;
    const beside = this.search(x, y, z, 1, 2 * step, false);
    return beside >= 0 ? beside : this.search(x, y, z, NAV.search.reach, NAV.search.fall, true);
  }

  /** Can a body at these feet, which belong to node `from`, walk in a straight line to `to`? */
  straight(feet: Vec3, from: number, to: number): boolean {
    const x = feet.x / NAV.cell - this.x0, z = feet.z / NAV.cell - this.z0;
    const fromX = this.cellX(from), fromZ = this.cellZ(from), toX = this.cellX(to), toZ = this.cellZ(to);
    const dx = toX - x, dz = toZ - z;
    // Squares are named after their north-west node. Go through all those the line crosses; each has to be open.
    let sx = Math.floor(x), sz = Math.floor(z);
    let square = from;
    if (sx < fromX) square = sz < fromZ ? this.walkTo(square, NW) : this.walkTo(square, W);
    else if (sz < fromZ) square = this.walkTo(square, N);
    let stepsX = dx > 0 ? toX - 1 - sx : sx - toX;
    let stepsZ = dz > 0 ? toZ - 1 - sz : sz - toZ;
    if (dx === 0) stepsX = 0;
    if (dz === 0) stepsZ = 0;
    while (square >= 0 && this.open[square]) {
      if (stepsX <= 0 && stepsZ <= 0) {
        const cornerX = toX > sx, cornerZ = toZ > sz;
        return to === (cornerX ? this.walkTo(square, cornerZ ? SE : E) : cornerZ ? this.walkTo(square, S) : square);
      }
      const edgeX = stepsX > 0 ? ((dx > 0 ? sx + 1 : sx) - x) / dx : Infinity;
      const edgeZ = stepsZ > 0 ? ((dz > 0 ? sz + 1 : sz) - z) / dz : Infinity;
      if (edgeX < edgeZ) {
        square = this.walkTo(square, dx > 0 ? E : W);
        sx += Math.sign(dx);
        stepsX--;
      } else {
        square = this.walkTo(square, dz > 0 ? S : N);
        sz += Math.sign(dz);
        stepsZ--;
      }
    }
    return false;
  }

  /** A random node at most `reach` metres away in a straight line on the ground plane, or -1 when the throw misses. */
  nodeNear(at: Vec3, reach: number, rng: Rng): number {
    const column = this.columnAt(at.x + rng.range(-reach, reach), at.z + rng.range(-reach, reach));
    if (column < 0) return -1;
    const from = this.columnStart[column], count = this.columnStart[column + 1] - from;
    return count ? from + rng.int(0, count - 1) : -1;
  }

  /** Open floor on all sides, so not the top of a crate or a low wall. */
  roomy(node: number): boolean {
    for (const at of [node, this.walkTo(node, N), this.walkTo(node, W), this.walkTo(node, NW)]) if (at < 0 || !this.open[at]) return false;
    return true;
  }

  /** Is the way to a neighbouring node free of anything too high to step over? */
  clearTo(feet: Vec3, node: number): boolean {
    return !this.sweep(feet.x, feet.y + step, feet.z, this.nodeX(node), this.y[node] + step, this.nodeZ(node), this.halfWidth, this.height - step);
  }

  /** Can a body go from here up and over to a landing, or over an edge above it? */
  clearOver(feet: Vec3, node: number): boolean {
    const top = Math.max(feet.y, this.y[node]) + LIFT;
    return !this.sweep(feet.x, feet.y, feet.z, feet.x, top, feet.z, this.halfWidth, this.height)
      && !this.sweep(feet.x, top, feet.z, this.nodeX(node), top, this.nodeZ(node), this.halfWidth, this.height);
  }

  private cellX(node: number) { return this.column[node] % this.nx; }
  private cellZ(node: number) { return Math.floor(this.column[node] / this.nx); }
  private nodeX(node: number) { return (this.cellX(node) + this.x0) * NAV.cell; }
  private nodeZ(node: number) { return (this.cellZ(node) + this.z0) * NAV.cell; }

  private columnAt(x: number, z: number): number {
    return this.columnOf(Math.round(x / NAV.cell) - this.x0, Math.round(z / NAV.cell) - this.z0);
  }

  private columnOf(cx: number, cz: number): number {
    return cx >= 0 && cz >= 0 && cx < this.nx && cz < this.nz ? cz * this.nx + cx : -1;
  }

  /** Neighbour reached on foot, or -1. */
  private walkTo(node: number, dir: number): number {
    const l = node * DIRS + dir;
    return this.kind[l] === WALK ? this.link[l] : -1;
  }

  /** The node of a column closest in height, or -1 if none is within `tolerance`. */
  private nodeInColumn(column: number, y: number, tolerance: number): number {
    if (column < 0) return -1;
    let best = -1;
    for (let n = this.columnStart[column]; n < this.columnStart[column + 1]; n++) {
      const d = Math.abs(this.y[n] - y);
      if (d <= tolerance) {
        tolerance = d;
        best = n;
      }
    }
    return best;
  }

  /**
   * Nearest node in the columns around that has no wall in between. With `settle`, the nearest of all when every
   * candidate has one.
   */
  private search(x: number, y: number, z: number, reach: number, down: number, settle: boolean): number {
    const cx = Math.round(x / NAV.cell) - this.x0, cz = Math.round(z / NAV.cell) - this.z0;
    let nearest = -1, last = -1;
    for (let tries = 0; tries < NAV.search.tries; tries++) {
      // Next best after the one just rejected. Rescanning avoids keeping a sorted list.
      let best = -1, bestScore = Infinity;
      for (let iz = cz - reach; iz <= cz + reach; iz++) {
        for (let ix = cx - reach; ix <= cx + reach; ix++) {
          const column = this.columnOf(ix, iz);
          if (column < 0) continue;
          for (let n = this.columnStart[column]; n < this.columnStart[column + 1]; n++) {
            const dx = this.nodeX(n) - x, dy = this.y[n] - y, dz = this.nodeZ(n) - z;
            if (dy > 2 * step || dy < -down) continue;
            // The index breaks ties, so equally near nodes all get their turn.
            const score = dx * dx + dy * dy + dz * dz + n * 1e-9;
            if (score > last && score < bestScore) {
              best = n;
              bestScore = score;
            }
          }
        }
      }
      if (best < 0) break;
      if (nearest < 0) nearest = best;
      if (this.connects(x, y, z, best)) return best;
      last = bestScore;
    }
    return settle ? nearest : -1;
  }

  /** Could a body get from here to the node by going over and then down? */
  private connects(x: number, y: number, z: number, node: number): boolean {
    const nx = this.nodeX(node), ny = this.y[node], nz = this.nodeZ(node);
    const top = Math.max(y, ny) + LIFT;
    return !this.sweep(x, top, z, nx, top, nz, PROBE.halfWidth, PROBE.height)
      && !this.sweep(nx, top, nz, nx, ny + LIFT, nz, PROBE.halfWidth, PROBE.height);
  }

  /** Moves a body between two feet positions. True if something is in the way: `hit` then says where. With `solid`, only that one counts. */
  private sweep(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    wide: number, high: number, solid = -1,
  ): boolean {
    const { a, b, half } = this;
    half.x = half.z = wide;
    half.y = high / 2;
    a.x = ax;
    a.y = ay + half.y;
    a.z = az;
    b.x = bx;
    b.y = by + half.y;
    b.z = bz;
    return (solid < 0 ? this.world.sweep(a, b, half, this.hit) : this.world.sweepSolid(solid, a, b, half, this.hit)).hit;
  }

  private markBuilt() {
    const { solids } = this.world;
    this.built = new Uint8Array(this.nx * this.nz).fill(solids.some((s) => s.terrain) ? 0 : BUILT);
    const reach = this.halfWidth + 2 * MARGIN;
    /** Where the tall box in a column begins. */
    const under = new Float64Array(this.built.length).fill(-Infinity);
    const boxes = solids.filter((s) => s.collide !== false).map((s) => ({ s, ...bounds(s) }));
    for (const { s, x0, x1, y0, y1, z0, z1 } of boxes) {
      if (s.terrain) continue;
      const square = y1 - y0 > SKY && s.faces.every((f) => f.points.every((p) => (p.x === x0 || p.x === x1) && (p.z === z0 || p.z === z1)));
      const lastX = Math.floor((x1 + reach) / NAV.cell), lastZ = Math.floor((z1 + reach) / NAV.cell);
      for (let cz = Math.ceil((z0 - reach) / NAV.cell); cz <= lastZ; cz++) {
        for (let cx = Math.ceil((x0 - reach) / NAV.cell); cx <= lastX; cx++) {
          const c = this.columnOf(cx - this.x0, cz - this.z0), x = cx * NAV.cell, z = cz * NAV.cell;
          if (c < 0) continue;
          const full = square && x > x0 && x < x1 && z > z0 && z < z1;
          this.built[c] = Math.max(this.built[c], full ? FULL : BUILT);
          if (full) under[c] = Math.max(under[c], y0);
        }
      }
    }
    // Unless there is a floor with room to stand below it: a shop under a tower.
    for (const { x0, x1, y1, z0, z1 } of boxes) {
      const lastX = Math.floor(x1 / NAV.cell), lastZ = Math.floor(z1 / NAV.cell);
      for (let cz = Math.ceil(z0 / NAV.cell); cz <= lastZ; cz++) {
        for (let cx = Math.ceil(x0 / NAV.cell); cx <= lastX; cx++) {
          const c = this.columnOf(cx - this.x0, cz - this.z0);
          if (c >= 0 && this.built[c] === FULL && y1 <= under[c] - this.height) this.built[c] = BUILT;
        }
      }
    }
  }

  /** Finds every place where a body can stand: resting on some solid, not just by an edge, with nothing else in the way. */
  private findFloors() {
    const minNormal = Math.cos((NAV.body.maxSlope * Math.PI) / 180);
    const floors: number[][] = Array.from({ length: this.nx * this.nz }, () => []);
    const { a, half, built } = this;
    // On open ground a body rests on the highest piece below it, and nothing else can be in the way.
    const top = new Float64Array(this.nx * this.nz).fill(-Infinity), level = new Uint8Array(this.nx * this.nz);
    this.world.solids.forEach((solid, index) => {
      if (solid.collide === false || isEdge(solid)) return;
      const { x0, x1, y0, y1, z0, z1 } = bounds(solid);
      const firstX = Math.ceil((x0 - this.halfWidth) / NAV.cell), lastX = Math.floor((x1 + this.halfWidth) / NAV.cell);
      const firstZ = Math.ceil((z0 - this.halfWidth) / NAV.cell), lastZ = Math.floor((z1 + this.halfWidth) / NAV.cell);
      for (let cz = firstZ; cz <= lastZ; cz++) {
        for (let cx = firstX; cx <= lastX; cx++) {
          const x = cx * NAV.cell, z = cz * NAV.cell, at = this.columnOf(cx - this.x0, cz - this.z0);
          if (built[at] === FULL) continue;
          // On its own, a solid shows exactly where a body would rest on it, whatever its shape.
          if (!this.sweep(x, y1 + LIFT, z, x, y0, z, this.halfWidth, this.height, index)) continue;
          const y = this.hit.end.y - this.height / 2, flat = this.hit.normal.y >= minNormal;
          if (!built[at]) {
            if (y <= top[at]) continue;
            top[at] = y;
            level[at] = flat ? 1 : 0;
            continue;
          }
          if (!flat) continue;
          const column = floors[at];
          if (column.some((other) => Math.abs(other - y) < SAME)) continue;
          a.x = x;
          // Higher too, or the margin would dig into a slope.
          a.y = y + this.height / 2 + 2 * MARGIN;
          a.z = z;
          half.x = half.z = this.halfWidth + MARGIN;
          if (this.world.overlaps(a, half)) continue;
          // The middle needs ground too. Bodies hanging on by an edge would slip off sooner or later.
          if (this.sweep(x, y + LIFT, z, x, y - step, z, FOOTING, this.height)) column.push(y);
        }
      }
    });
    top.forEach((y, at) => { if (level[at]) floors[at].push(y); });
    this.y = Float64Array.from(floors.flat());
    this.column = Int32Array.from(floors.flatMap((ys, column) => ys.map(() => column)));
    this.indexColumns();
    this.link = new Int32Array(this.size * DIRS).fill(-1);
    this.kind = new Uint8Array(this.size * DIRS);
    this.cost = new Uint16Array(this.size * DIRS);
    this.open = new Uint8Array(this.size);
  }

  /** Nodes are sorted by column. Notes where each column starts. */
  private indexColumns() {
    this.columnStart.fill(0);
    for (const c of this.column) this.columnStart[c + 1]++;
    for (let c = 0; c < this.nx * this.nz; c++) this.columnStart[c + 1] += this.columnStart[c];
  }

  private neighbourColumn(node: number, dir: number, cells = 1): number {
    return this.columnOf(this.cellX(node) + DX[dir] * cells, this.cellZ(node) + DZ[dir] * cells);
  }

  private connect(from: number, dir: number, to: number, kind: number, extra = 0) {
    const l = from * DIRS + dir;
    // Not Math.hypot, which is many times slower: a large map has half a million links.
    const x = (this.cellX(to) - this.cellX(from)) * NAV.cell, z = (this.cellZ(to) - this.cellZ(from)) * NAV.cell, rise = this.y[to] - this.y[from];
    this.link[l] = to;
    this.kind[l] = kind;
    this.cost[l] = Math.round((Math.sqrt(x * x + z * z + rise * rise) + extra) * NAV.field.unitsPerMetre);
  }

  private findWalks() {
    // Walking works both ways, so trying E and S covers W and N.
    for (let n = 0; n < this.size; n++) {
      for (const dir of [E, S]) {
        const to = this.tryWalk(n, dir);
        if (to < 0) continue;
        this.connect(n, dir, to, WALK);
        this.connect(to, dir + 2, n, WALK);
      }
    }
    // Diagonals only exist across open squares, which is what forbids cutting corners.
    for (let n = 0; n < this.size; n++) {
      const east = this.walkTo(n, E), south = this.walkTo(n, S);
      if (east < 0 || south < 0) continue;
      const corner = this.walkTo(east, S);
      if (corner < 0 || corner !== this.walkTo(south, E)) continue;
      this.open[n] = 1;
      this.connect(n, SE, corner, WALK);
      this.connect(corner, NW, n, WALK);
      this.connect(east, SE + 1, south, WALK);
      this.connect(south, NW + 1, east, WALK);
    }
  }

  /** Node one cell over that a body can walk to, or -1. */
  private tryWalk(node: number, dir: number): number {
    // Floors of one column are a body's height apart, so there is only one candidate.
    const to = this.nodeInColumn(this.neighbourColumn(node, dir), this.y[node], STRIDES * step);
    if (to < 0) return -1;
    if (!this.built[this.column[node]] && !this.built[this.column[to]]) return to;
    const x = this.nodeX(node), y = this.y[node], z = this.nodeZ(node);
    // On level ground one sweep will do: the two footprints overlap, so there is no room for a hole between them.
    if (Math.abs(this.y[to] - y) < SAME && !this.sweep(x, y, z, this.nodeX(to), y, this.nodeZ(to), this.halfWidth, this.height)) return to;
    // Uphill, because long strides downhill would bump into ceilings that a body really passes under.
    return (this.y[to] >= y ? this.canWalk(node, to) : this.canWalk(to, node)) ? to : -1;
  }

  /** Moves a body the way it moves in the game: forward, if blocked up a step and on, then back down to the floor. */
  private canWalk(from: number, to: number): boolean {
    const { end } = this.hit;
    const strideX = (this.nodeX(to) - this.nodeX(from)) / STRIDES, strideZ = (this.nodeZ(to) - this.nodeZ(from)) / STRIDES;
    let x = this.nodeX(from), y = this.y[from], z = this.nodeZ(from);
    for (let i = 0; i < STRIDES; i++) {
      const nextX = x + strideX, nextZ = z + strideZ;
      let top = y;
      if (this.sweep(x, y, z, nextX, y, nextZ, this.halfWidth, this.height)) {
        const { x: atX, z: atZ } = end;
        top = this.sweep(atX, y, atZ, atX, y + step, atZ, this.halfWidth, this.height) ? end.y - this.height / 2 : y + step;
        if (this.sweep(atX, top, atZ, nextX, top, nextZ, this.halfWidth, this.height)) return false;
      }
      if (!this.sweep(nextX, top, nextZ, nextX, y - step - SAME, nextZ, this.halfWidth, this.height)) return false;
      x = nextX;
      y = end.y - this.height / 2;
      z = nextZ;
    }
    return Math.abs(y - this.y[to]) < SAME;
  }

  /** Drops and climbs, wherever a node has no neighbour to walk to. */
  private findJumps() {
    for (let n = 0; n < this.size; n++) {
      for (const dir of [E, S, W, N]) {
        if (this.link[n * DIRS + dir] >= 0) continue;
        const up = this.climbs ? this.tryClimb(n, dir) : -1;
        if (up >= 0) {
          this.connect(n, dir, up, CLIMB, NAV.climb.cost);
          continue;
        }
        const down = this.tryDrop(n, dir);
        if (down >= 0) this.connect(n, dir, down, DROP, NAV.drop.cost);
      }
    }
  }

  private tryClimb(node: number, dir: number): number {
    const x = this.nodeX(node), y = this.y[node], z = this.nodeZ(node);
    // Nothing right ahead: a ledge further on is across a gap.
    if (!this.sweep(x, y, z, x + DX[dir] * NAV.cell, y, z + DZ[dir] * NAV.cell, this.halfWidth, this.height)) return -1;
    for (let cells = 1; cells <= NAV.jumpSpan; cells++) {
      const column = this.neighbourColumn(node, dir, cells);
      if (column < 0) break;
      for (let to = this.columnStart[column]; to < this.columnStart[column + 1]; to++) {
        const rise = this.y[to] - y;
        if (rise < SAME || rise > NAV.climb.max + SAME) continue;
        const top = this.y[to] + LIFT, toX = this.nodeX(to), toZ = this.nodeZ(to);
        if (!this.sweep(x, y, z, x, top, z, this.halfWidth, this.height) && !this.sweep(x, top, z, toX, top, toZ, this.halfWidth, this.height)) return to;
      }
    }
    return -1;
  }

  private tryDrop(node: number, dir: number): number {
    const x = this.nodeX(node), y = this.y[node], z = this.nodeZ(node);
    for (let cells = 1; cells <= NAV.jumpSpan; cells++) {
      const toX = x + DX[dir] * NAV.cell * cells, toZ = z + DZ[dir] * NAV.cell * cells;
      if (this.sweep(x, y, z, toX, y, toZ, this.halfWidth, this.height)) return -1;
      if (!this.sweep(toX, y, toZ, toX, y - NAV.drop.max - SAME, toZ, this.halfWidth, this.height)) continue;
      const landed = this.hit.end.y - this.height / 2;
      // Still holding on to the edge.
      if (y - landed < SAME) continue;
      const to = this.nodeInColumn(this.neighbourColumn(node, dir, cells), landed, SAME);
      if (to >= 0) return to;
    }
    return -1;
  }

  /** Marks everything that can be reached from `start` and returns how many nodes that is. */
  private flood(start: number, seen: Uint8Array, jumps: boolean): number {
    const todo = [start];
    seen[start] = 1;
    let count = 0;
    while (todo.length) {
      const n = todo.pop()!;
      count++;
      for (let l = n * DIRS; l < (n + 1) * DIRS; l++) {
        const to = this.link[l];
        if (to < 0 || seen[to] || (!jumps && this.kind[l] !== WALK)) continue;
        seen[to] = 1;
        todo.push(to);
      }
    }
    return count;
  }

  /** Keeps the largest connected floor and all that can be reached from it. The rest is house tops and the like. */
  private prune() {
    const seen = new Uint8Array(this.size);
    let start = -1, most = 0;
    for (let n = 0; n < this.size; n++) {
      if (seen[n]) continue;
      const count = this.flood(n, seen, false);
      if (count > most) {
        most = count;
        start = n;
      }
    }
    if (start < 0) return;
    const keep = new Uint8Array(this.size);
    this.flood(start, keep, true);
    const renamed = new Int32Array(this.size).fill(-1);
    let count = 0;
    for (let n = 0; n < this.size; n++) if (keep[n]) renamed[n] = count++;
    // Everything moves down to its new place. A kept node only links to kept nodes, since those are reachable too.
    for (let n = 0; n < this.size; n++) {
      const to = renamed[n];
      if (to < 0) continue;
      this.y[to] = this.y[n];
      this.column[to] = this.column[n];
      this.open[to] = this.open[n];
      for (let d = 0; d < DIRS; d++) {
        const from = n * DIRS + d, at = to * DIRS + d;
        this.kind[at] = this.kind[from];
        this.cost[at] = this.cost[from];
        this.link[at] = this.link[from] < 0 ? -1 : renamed[this.link[from]];
      }
    }
    this.y = this.y.slice(0, count);
    this.column = this.column.slice(0, count);
    this.open = this.open.slice(0, count);
    this.kind = this.kind.slice(0, count * DIRS);
    this.cost = this.cost.slice(0, count * DIRS);
    this.link = this.link.slice(0, count * DIRS);
    this.indexColumns();
  }

  private indexLinks() {
    this.intoStart = new Int32Array(this.size + 1);
    let count = 0;
    for (const to of this.link) {
      if (to < 0) continue;
      this.intoStart[to + 1]++;
      count++;
    }
    for (let n = 0; n < this.size; n++) this.intoStart[n + 1] += this.intoStart[n];
    this.into = new Int32Array(count);
    const at = this.intoStart.slice();
    this.link.forEach((to, l) => {
      if (to < 0) return;
      this.into[at[to]++] = l;
      this.maxCost = Math.max(this.maxCost, this.cost[l]);
    });
  }
}

const FAR = 0x3fffffff;

/** Distances to one goal over the whole grid. Many enemies share one. */
export class FlowField {
  /** Goal node of the finished field, of the one being built and of the one asked for. -1 for none. */
  private goal = -1;
  private building = -1;
  private wanted = -1;
  private lost = false;

  // The finished field and the one being built: distance to the goal, and which of a node's links leads there.
  private dist = new Int32Array(0);
  private via = new Uint8Array(0);
  private newDist = new Int32Array(0);
  private newVia = new Uint8Array(0);

  // Queue: one linked list per distance, reused in a circle since no link is longer than the circle.
  private readonly bucket: Int32Array;
  private entryNode = new Int32Array(0);
  private entryNext = new Int32Array(0);
  private entries = 0;
  private queued = 0;
  private now = 0;

  private readonly limit: number;
  private readonly ahead = new Int32Array(NAV.lookahead);
  private readonly own = { x: 0, y: 0, z: 0 };

  /** `reach`: places with a longer way than this, in metres, count as having none. Saves work on large maps. */
  constructor(readonly nav: NavGrid, reach = Infinity) {
    this.limit = reach * NAV.field.unitsPerMetre;
    this.bucket = new Int32Array(2 ** Math.ceil(Math.log2(nav.maxCost + 2)));
  }

  /** Room for the results, once there is something to work out. Many fields never get that far. */
  private prepare() {
    const { size } = this.nav;
    if (this.dist.length === size) return;
    this.dist = new Int32Array(size);
    this.newDist = new Int32Array(size);
    this.via = new Uint8Array(size);
    this.newVia = new Uint8Array(size);
    this.grow(size + 1);
  }

  private grow(room: number) {
    const node = new Int32Array(room), next = new Int32Array(room);
    node.set(this.entryNode);
    next.set(this.entryNext);
    this.entryNode = node;
    this.entryNext = next;
  }

  /** False until the first result is in. From then on, no direction and Infinity mean there is no path. */
  get ready() { return this.goal >= 0 || this.lost; }

  /** Moves the goal. The old result stays in use until update() has finished the new one. */
  setGoal(feet: Vec3): void { this.setGoalNode(this.nav.nodeAt(feet)); }

  /** The same for a known node. -1, a goal off the grid, keeps the last good one. */
  setGoalNode(node: number): void {
    if (node >= 0) this.wanted = node;
    this.lost = this.wanted < 0;
  }

  /** Forgets everything, so the field can serve an unrelated goal. */
  reset(): void {
    this.goal = this.building = this.wanted = -1;
    this.lost = false;
  }

  get goalNode() { return this.wanted; }

  /** True while there is work left for update(). */
  get pending() { return this.building >= 0 || this.wanted !== this.goal; }

  /** Does a bounded amount of work, so a rebuild never costs a whole frame. Call once per sim step. */
  update(): void { this.work(NAV.field.nodesPerUpdate); }

  /** Finish the pending rebuild now. */
  finish(): void { while (this.pending) this.work(Infinity); }

  /** Path length in metres plus the extra cost of drops and climbs, or Infinity. */
  distance(feet: Vec3): number {
    const node = this.goal < 0 ? -1 : this.nav.nodeAt(feet);
    return node < 0 || this.dist[node] === FAR ? Infinity : this.dist[node] / NAV.field.unitsPerMetre;
  }

  /** False when there is no path or the goal's node is reached. */
  next(feet: Vec3, out: NavStep): boolean {
    const { nav } = this;
    const node = this.goal < 0 ? -1 : nav.nodeAt(feet);
    if (node < 0 || node === this.goal || this.dist[node] === FAR) return false;
    const l = node * DIRS + this.via[node];
    let kind = nav.kind[l], target = nav.link[l];
    if (kind === WALK) {
      target = this.lookAhead(feet, node);
    } else if (!nav.clearOver(feet, target)) {
      // Beside a corner or under a lintel. It is clear from the middle of the node.
      target = node;
      kind = WALK;
    }
    nav.position(target, out.to);
    out.link = KINDS[kind];
    const dx = out.to.x - feet.x, dz = out.to.z - feet.z;
    const length = Math.hypot(dx, dz);
    // Right above the landing there is no direction left, so keep the link's own.
    out.dirX = length > 1e-3 ? dx / length : DX[this.via[node]];
    out.dirZ = length > 1e-3 ? dz / length : DZ[this.via[node]];
    return true;
  }

  /** The farthest node of the path that can be walked to in a straight line. */
  private lookAhead(feet: Vec3, node: number): number {
    const { nav, ahead } = this;
    let count = 0;
    for (let n = node; count < ahead.length && n !== this.goal;) {
      const l = n * DIRS + this.via[n];
      if (nav.kind[l] !== WALK) break;
      n = nav.link[l];
      ahead[count++] = n;
    }
    for (let i = count - 1; i > 0; i = Math.floor(i * 0.75)) if (nav.straight(feet, node, ahead[i])) return ahead[i];
    // Beside a wall or in a doorway. If a corner is in the way, line up with the own node first.
    return nav.clearTo(feet, ahead[0]) || !this.besideLink(feet, node) ? ahead[0] : node;
  }

  /** Is a body beside the line of its node's link? Only along that line is a walk sure to be clear. */
  private besideLink(feet: Vec3, node: number): boolean {
    const { x, z } = this.nav.position(node, this.own);
    const dir = this.via[node];
    return Math.abs((feet.x - x) * DZ[dir] - (feet.z - z) * DX[dir]) > OFF_LINE;
  }

  /** Dijkstra from the goal, against the direction of the links. Settles up to `budget` nodes. */
  private work(budget: number) {
    if (this.building < 0) {
      if (this.wanted === this.goal) return;
      // A goal that moves again meanwhile waits for this one. Starting over each time might never finish.
      this.building = this.wanted;
      this.prepare();
      this.newDist.fill(FAR);
      this.bucket.fill(-1);
      this.entries = this.queued = this.now = 0;
      this.newDist[this.building] = 0;
      this.push(this.building, 0);
    }
    const { nav: { into, intoStart, cost }, newDist, newVia, bucket } = this;
    const mask = bucket.length - 1;
    while (this.queued > 0 && budget > 0 && this.now <= this.limit) {
      const entry = bucket[this.now & mask];
      if (entry < 0) {
        this.now++;
        continue;
      }
      bucket[this.now & mask] = this.entryNext[entry];
      this.queued--;
      const node = this.entryNode[entry];
      // Queued again since, with a shorter way.
      if (newDist[node] !== this.now) continue;
      budget--;
      for (let i = intoStart[node]; i < intoStart[node + 1]; i++) {
        const l = into[i];
        const from = l >> 3;
        const d = this.now + cost[l];
        if (d >= newDist[from]) continue;
        newDist[from] = d;
        newVia[from] = l & 7;
        this.push(from, d);
      }
    }
    if (this.queued > 0 && this.now <= this.limit) return;
    [this.dist, this.newDist] = [newDist, this.dist];
    [this.via, this.newVia] = [newVia, this.via];
    this.goal = this.building;
    this.building = -1;
  }

  private push(node: number, dist: number) {
    if (this.entries === this.entryNode.length) this.grow(this.entries * 2);
    const b = dist & (this.bucket.length - 1);
    this.entryNode[this.entries] = node;
    this.entryNext[this.entries] = this.bucket[b];
    this.bucket[b] = this.entries++;
    this.queued++;
  }
}

/** A few shared fields towards places other than the player: noises, last known positions, rivals. */
export class PointFields {
  private readonly slots: { field: FlowField; used: number }[];
  /** Handed out when there is nothing to give: one never becomes ready, the other says there is no path. */
  private readonly busy: FlowField;
  private readonly nowhere: FlowField;
  private readonly p = { x: 0, y: 0, z: 0 };

  /** `reach`: see FlowField. */
  constructor(readonly nav: NavGrid, count = NAV.points.count, reach = Infinity) {
    this.slots = Array.from({ length: count }, () => ({ field: new FlowField(nav, reach), used: -Infinity }));
    this.busy = new FlowField(nav);
    this.nowhere = new FlowField(nav);
    this.nowhere.setGoalNode(-1);
  }

  /**
   * The field towards a goal. Ask again every step rather than keeping it: it is recycled soon after nobody asks.
   * Check `ready` to tell a new field from one without a path.
   */
  get(goal: Vec3, time: number): FlowField {
    const node = this.nav.nodeAt(goal);
    if (node < 0) return this.nowhere;
    let slot = this.slots[0];
    for (const s of this.slots) {
      if (s.field.goalNode === node) {
        slot = s;
        break;
      }
      if (s.used < slot.used) slot = s;
    }
    if (slot.field.goalNode !== node) {
      // All in use: wait, rather than have two goals throw each other out for ever.
      if (time - slot.used < NAV.points.hold) return this.standIn(node, time) ?? this.busy;
      slot.field.reset();
      slot.field.setGoalNode(node);
    }
    slot.used = time;
    return slot.field.ready ? slot.field : this.standIn(node, time) ?? slot.field;
  }

  /** Call once per sim step. Works on one field at a time to keep the cost of a step bounded. */
  update(): void {
    for (const { field } of this.slots) {
      if (field.pending) return field.update();
    }
  }

  /** The finished field whose goal is nearest, if it is close enough to be useful. */
  private standIn(node: number, time: number): FlowField | undefined {
    const { x, y, z } = this.nav.position(node, this.p);
    let best: PointFields['slots'][number] | undefined;
    let bestDist = NAV.points.standIn;
    for (const s of this.slots) {
      if (!s.field.ready) continue;
      const q = this.nav.position(s.field.goalNode, this.p);
      const d = Math.hypot(q.x - x, q.y - y, q.z - z);
      if (d > bestDist) continue;
      best = s;
      bestDist = d;
    }
    if (best) best.used = time;
    return best?.field;
  }
}
