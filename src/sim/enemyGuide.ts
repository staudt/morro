import { v3, type Vec3 } from '../core/math';
import { BODY, PATHING, type EnemyDef } from '../data/enemies';
import type { FlowField, NavGrid, NavStep } from '../world/nav';
import { newHit } from '../world/trace';
import type { EnemyBody } from './enemyBody';
import type { SimContext } from './types';

/** Finds the way for one enemy: straight at the target when the ground allows it, else along a flow field. */
export class EnemyGuide {
  /** Unit direction to walk in. */
  dirX = 0;
  dirZ = 0;
  /** Line of sight to the target, and a straight line that can be walked. Refreshed now and then. */
  sees = false;
  direct = false;
  /** No path leads there. */
  lost = false;
  /** As close as the path gets, which isn't the target itself when that is on a perch nobody can climb. */
  arrived = false;
  /** On the way down a drop or up to a ledge. Its far end is `step.to`. */
  link: NavStep['link'] = 'walk';
  readonly step: NavStep = { dirX: 0, dirZ: 0, link: 'walk', to: v3() };

  private lookIn: number;
  private pathIn = 0;
  private linkLeft = 0;
  private openIn = 0;
  private isOpen = true;

  /** Getting unstuck: where it was a moment ago, and how often it failed to get away from there. */
  private anchorX = 0;
  private anchorZ = 0;
  private window = 0;
  private wanted = 0;
  private failures = 0;
  private asideLeft = 0;
  private asideX = 0;
  private asideZ = 0;

  private readonly a = v3();
  private readonly b = v3();
  private readonly half: Vec3;
  private readonly hit = newHit();

  constructor(private readonly ctx: SimContext, private readonly body: EnemyBody, private readonly def: EnemyDef, private readonly nav: NavGrid) {
    const { halfWidth, height } = body.size;
    this.half = v3(halfWidth - 0.02, (height - 0.65) / 2, halfWidth - 0.02);
    // Spreads the checks of a crowd over time.
    this.lookIn = ctx.rng.range(0, PATHING.directEvery);
  }

  /** Forget what was known about the last target. */
  reset() {
    this.lookIn = this.pathIn = 0;
    this.sees = this.direct = this.lost = this.arrived = false;
    this.link = 'walk';
  }

  /** Keeps `sees` and `direct` fresh. `eye` is the target's eye height above its feet, `air` how far above ground it may be. */
  look(dt: number, target: Vec3, eye: number, air: number) {
    if ((this.lookIn -= dt) > 0) return;
    this.lookIn += PATHING.directEvery;
    const { a, b, body: { pos } } = this;
    a.x = pos.x;
    a.y = pos.y + this.body.size.height * 0.9;
    a.z = pos.z;
    b.x = target.x;
    b.y = target.y + eye;
    b.z = target.z;
    const clear = this.ctx.world.clear(a, b);
    this.sees = clear && (!this.ctx.wild || this.ctx.wild.clear(a, b));
    // Leaves hide the target but don't block the way.
    this.direct = clear && Math.hypot(target.x - pos.x, target.z - pos.z) < this.def.direct && this.walkable(target, air);
  }

  /** Can a body walk straight to these feet? `air`: they may be this far above the ground. */
  walkable(to: Vec3, air = 0): boolean {
    const { a, b, half, hit, ctx: { world }, body: { pos } } = this;
    const dx = to.x - pos.x, dz = to.z - pos.z;
    const n = Math.ceil(Math.hypot(dx, dz) / PATHING.probe);
    let y = pos.y;
    for (let i = 1; i <= n; i++) {
      a.x = b.x = pos.x + (dx * i) / n;
      a.z = b.z = pos.z + (dz * i) / n;
      a.y = y + PATHING.probeStep;
      b.y = y - PATHING.probeStep;
      if (!world.ray(a, b, hit).hit) return false;
      y = hit.end.y;
    }
    if (to.y < y - PATHING.probeStep || to.y > y + PATHING.probeStep + air) return false;
    // Room for the body, above whatever it can step over.
    a.x = pos.x;
    a.y = pos.y + 0.6 + half.y;
    a.z = pos.z;
    b.x = to.x;
    b.y = y + 0.6 + half.y;
    b.z = to.z;
    return !world.sweep(a, b, half, hit).hit;
  }

  /** Points `dir` at the target. `field` leads there when it can't be reached in a straight line, `direct` says whether it can. */
  steer(dt: number, target: Vec3, field: FlowField, direct = this.direct) {
    const { body, step } = this;
    const { pos } = body;
    if (this.asideLeft > 0) {
      this.asideLeft -= dt;
      this.dirX = this.asideX;
      this.dirZ = this.asideZ;
      return;
    }
    if (this.link !== 'walk') {
      const far = this.towards(step.to);
      this.linkLeft -= dt;
      const arrived = body.grounded && far < 0.5 && Math.abs(pos.y - step.to.y) < BODY.step;
      if (!arrived && this.linkLeft > 0) return;
      this.link = 'walk';
      this.pathIn = 0;
    }
    // In the air the last direction stands.
    if (!body.grounded) return;
    if (direct) {
      this.towards(target);
      this.lost = this.arrived = false;
      return;
    }
    if ((this.pathIn -= dt) > 0) return;
    this.pathIn = PATHING.every;
    if (!field.ready) return;
    this.lost = this.arrived = false;
    if (!field.next(pos, step)) {
      this.lost = field.distance(pos) === Infinity;
      this.arrived = !this.lost;
      this.towards(target);
      return;
    }
    this.dirX = step.dirX;
    this.dirZ = step.dirZ;
    if (step.link !== 'walk') {
      this.link = step.link;
      this.linkLeft = PATHING.linkTime;
    }
  }

  /** Over there by hand: up to a deck, or down onto one. */
  leap(to: Vec3) {
    const { step } = this;
    step.to.x = to.x;
    step.to.y = to.y;
    step.to.z = to.z;
    this.link = step.link = 'climb';
  }

  /** Drops the current link, for example because a hit interrupted it. */
  cancelLink() {
    this.link = 'walk';
    this.pathIn = this.window = this.wanted = 0;
  }

  /** Should start climbing now: close enough to the top, or pressed against the wall below it. */
  get atClimb(): boolean {
    if (this.link !== 'climb' || !this.body.grounded) return false;
    const { to } = this.step, { pos, blocked } = this.body;
    const far = Math.hypot(to.x - pos.x, to.z - pos.z);
    return far < PATHING.climbFrom || (blocked && far < PATHING.climbWall);
  }

  private towards(p: Vec3): number {
    const { pos } = this.body;
    const x = p.x - pos.x, z = p.z - pos.z;
    const d = Math.hypot(x, z);
    if (d > 0.01) {
      this.dirX = x / d;
      this.dirZ = z / d;
    }
    return d;
  }

  /** Is there room and ground for leaving the path this way? For zigzags and evasion. Remembers the answer for a moment. */
  open(dt: number, x: number, z: number, reach: number = PATHING.footing): boolean {
    if ((this.openIn -= dt) > 0) return this.isOpen;
    this.openIn = PATHING.directEvery / 2;
    return (this.isOpen = this.room(x, z, reach));
  }

  room(x: number, z: number, reach: number): boolean {
    const { a, b, ctx: { world }, body: { pos } } = this;
    a.x = pos.x;
    a.z = pos.z;
    a.y = b.y = pos.y + 0.6;
    const far = reach + this.body.size.halfWidth;
    b.x = pos.x + x * far;
    b.z = pos.z + z * far;
    if (!world.clear(a, b)) return false;
    a.x = b.x = pos.x + x * reach;
    a.z = b.z = pos.z + z * reach;
    b.y = pos.y - PATHING.footingDrop;
    return !world.clear(a, b);
  }

  /** Call with the speed it wants. When it doesn't get anywhere it steps aside, and in the end moves to the nearest node. */
  progress(dt: number, speed: number) {
    const { body: { pos }, ctx } = this;
    if (this.window === 0) {
      this.anchorX = pos.x;
      this.anchorZ = pos.z;
    }
    this.window += dt;
    this.wanted += speed * dt;
    if (this.window < PATHING.stuckAfter) return;
    const moved = Math.hypot(pos.x - this.anchorX, pos.z - this.anchorZ);
    const stuck = this.wanted > 0.4 && moved < this.wanted * PATHING.stuckShare;
    this.window = this.wanted = 0;
    if (!stuck) {
      this.failures = Math.max(0, this.failures - 0.25);
      return;
    }
    this.failures++;
    this.link = 'walk';
    this.pathIn = 0;
    if (this.failures > PATHING.rescueAfter && this.body.blocked && this.rescue()) {
      this.failures = 0;
      return;
    }
    const side = ctx.rng.sign(), back = ctx.rng.range(-0.2, 0.7);
    const x = -this.dirZ * side - this.dirX * back, z = this.dirX * side - this.dirZ * back;
    const l = Math.hypot(x, z) || 1;
    this.asideX = x / l;
    this.asideZ = z / l;
    this.asideLeft = PATHING.sidestep;
  }

  /** Last resort: step onto the nearest place that is known to be good. */
  private rescue(): boolean {
    const { a, b, nav, body } = this;
    for (let i = 0; i < 9; i++) {
      const r = i === 0 ? 0 : 0.6;
      a.x = body.pos.x + Math.cos((i * Math.PI) / 4) * r;
      a.y = body.pos.y;
      a.z = body.pos.z + Math.sin((i * Math.PI) / 4) * r;
      const node = nav.nodeAt(a);
      if (node < 0) continue;
      nav.position(node, b);
      const far = Math.hypot(b.x - body.pos.x, b.y - body.pos.y, b.z - body.pos.z);
      if (far < 0.05 || far > PATHING.rescueReach || !body.fits(b)) continue;
      body.place(b);
      return true;
    }
    return false;
  }

  /** Share of this speed that doesn't overshoot the end of a drop. */
  linkShare(speed: number): number {
    if (this.link !== 'drop' || this.body.grounded || speed === 0) return 1;
    const { to } = this.step, { pos } = this.body;
    return Math.min(1, (Math.hypot(to.x - pos.x, to.z - pos.z) * 5) / speed);
  }
}
