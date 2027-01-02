import { Vector3 } from 'three';
import { PITCH_LIMIT } from '../core/input';
import { clamp, damp, lerp, v3 } from '../core/math';
import { BODY } from '../data/enemies';
import { MOVEMENT as M } from '../data/movement';
import { WADE } from '../data/sea';
import { newHit, type CollisionWorld } from '../world/trace';
import type { SimContext } from './types';
import { splashes, wadePace, wading } from './water';

export type MoveState = 'ground' | 'air' | 'slide' | 'mantle';

const RAD = Math.PI / 180;
/** Falling bodies this close to the floor have landed. */
const TOUCH = 0.02;
/** Clipped motion leaves the surface by this many m/s, so rounding can't press it back in. */
const LIFT = 1e-4;
const MAX_PLANES = 6;

export class Player {
  /** Feet. prevPos is the previous step's, for render interpolation. */
  readonly pos = new Vector3();
  readonly prevPos = new Vector3();
  /** Total velocity, shoves included. y is 0 on the ground, also on slopes. */
  readonly vel = new Vector3();
  /** Final aim including recoil. Recoil offsets are written by the weapons (recoilYaw/recoilPitch). */
  yaw = 0;
  pitch = 0;
  recoilYaw = 0;
  recoilPitch = 0;
  /** Eye height above pos.y, eased through crouch, slide, steps and landings. Same with prev. */
  eye = M.eye.stand;
  prevEye = M.eye.stand;
  state: MoveState = 'ground';
  grounded = true;
  crouching = false;
  sprinting = false;
  tacSprint = false;
  /** Stamina 0..1: the tac sprint's charge, which machete swings and kicks also spend. */
  tacCharge = 1;
  /** Seconds in the current state. */
  stateTime = 0;
  /** Horizontal speed, m/s. */
  speed = 0;
  /** Walk cycle for camera and viewmodel bob: phase 0..1 covers a left and a right step, with footfalls at 0.25 and 0.75. */
  bobPhase = 0;
  /** Bob strength 0..1. */
  bobAmount = 0;
  /** Camera roll in radians from strafing and sliding. */
  roll = 0;
  /** Collision height right now. */
  height = M.hull.standHeight;
  /** Fell out of the map: the owner should respawn the player. Cleared by spawn(). */
  fellOut = false;

  // Written by the weapons each step, read by movement.
  /** Walk speed multiplier (ADS, heavy guns, melee). */
  speedMul = 1;
  /** True while firing, aiming, reloading or swinging: sprint is refused or cancelled. */
  blockSprint = false;
  /** Reloading: normal sprint only. */
  noTacSprint = false;
  /** Swinging or charging the machete, or kicking: stamina doesn't refill. */
  straining = false;

  /** Voluntary horizontal velocity: `vel` minus the shoves in `push`. Only valid during update(). */
  private ownX = 0;
  private ownZ = 0;
  private pushX = 0;
  private pushZ = 0;
  /** Direction the player wants to go: unit world vector times stick deflection. */
  private wishX = 0;
  private wishZ = 0;
  private readonly normal = v3(0, 1, 0);
  /** Height of the last ground stood on, which limits how high a jump can mantle. */
  private groundY = 0;
  /** Which of the world's movers this body stands on or climbs, -1 if none. Means nothing in the air. */
  on = -1;
  private stuck = true;
  /** Rubbing against an enemy since the last step. */
  private crowded = false;
  /** How deep in the sea, 0..1. */
  private wet = 0;
  /** On sand or earth. */
  private soft = false;

  private coyote = 0;
  private jumpBuffer = 0;
  private sinceShift = 9;
  private sinceSprint = 9;
  private tacWanted = false;
  private slideWait = 0;
  private slideWear = 0;
  /** In the air after a slide: landing with crouch held continues the chain. */
  private hopping = false;
  /** Crouch is ignored for this long after it cancelled a slide. */
  private crouchMuted = 0;

  private eyeBase = M.eye.stand;
  /** Eye offset that hides the jump in height of a step, eased back to 0. */
  private stepOffset = 0;
  private dip = 0;
  private dipSpeed = 0;

  private mantleWait = 0;
  private mantleTime = 0;
  private mantleLength = 1;
  private mantleExit = 0;
  /** Start, wall contact (x/z) and end of the mantle. */
  private readonly m0 = v3();
  private readonly m1 = v3();
  private readonly m2 = v3();

  // Scratch, so a step allocates nothing.
  private readonly hit = newHit();
  private readonly from = v3();
  private readonly to = v3();
  private readonly half = v3();
  /** Velocity being moved and clipped. */
  private readonly mv = v3();
  private readonly planes = new Float64Array(MAX_PLANES * 3);
  private readonly planeWalk = new Uint8Array(MAX_PLANES);
  private planeCount = 0;

  spawn(at: { x: number; y: number; z: number }, yaw: number): void {
    this.pos.set(at.x, at.y, at.z);
    this.prevPos.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = this.recoilYaw = this.recoilPitch = 0;
    this.eye = this.prevEye = this.eyeBase = M.eye.stand;
    this.height = M.hull.standHeight;
    this.state = 'ground';
    this.grounded = this.stuck = true;
    this.crouching = this.sprinting = this.tacSprint = this.tacWanted = this.hopping = this.fellOut = false;
    this.tacCharge = 1;
    this.stateTime = this.speed = this.bobPhase = this.bobAmount = this.roll = 0;
    this.pushX = this.pushZ = this.stepOffset = this.dip = this.dipSpeed = 0;
    this.coyote = this.jumpBuffer = this.slideWait = this.slideWear = this.crouchMuted = this.mantleWait = 0;
    this.sinceShift = this.sinceSprint = 9;
    this.groundY = at.y;
    this.on = -1;
    this.normal.x = this.normal.z = 0;
    this.normal.y = 1;
  }

  /** External shove in m/s: kicks, explosions, enemy hits. Ignored while mantling. */
  push(x: number, y: number, z: number): void {
    this.pushX += x;
    this.pushZ += z;
    this.vel.x += x;
    this.vel.y += y;
    this.vel.z += z;
  }

  /** Taken along by something that moves. No motion of its own, so nothing is checked and no speed is gained. */
  carry(x: number, y: number, z: number): void {
    for (const p of [this.pos, this.m0, this.m1, this.m2]) {
      p.x += x;
      p.y += y;
      p.z += z;
    }
    this.groundY += y;
  }

  update(dt: number, ctx: SimContext): void {
    const input = ctx.input;
    const world = ctx.world;
    this.prevPos.copy(this.pos);
    this.prevEye = this.eye;
    this.yaw = input.yaw + this.recoilYaw;
    this.pitch = clamp(input.pitch + this.recoilPitch, -PITCH_LIMIT, PITCH_LIMIT);
    this.stateTime += dt;
    if (this.stuck) this.free(world);
    this.wet = wading(ctx.sea, this.pos);

    this.coyote -= dt;
    this.slideWait -= dt;
    this.mantleWait -= dt;
    this.jumpBuffer = ctx.pressed('jump') ? M.jump.buffer : this.jumpBuffer - dt;
    this.crouchMuted = input.crouch ? this.crouchMuted - dt : 0;

    const len = Math.max(1, Math.hypot(input.moveX, input.moveY));
    const mx = input.moveX / len, my = input.moveY / len;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.wishX = mx * cos - my * sin;
    this.wishZ = -mx * sin - my * cos;
    this.ownX = this.vel.x - this.pushX;
    this.ownZ = this.vel.z - this.pushZ;
    if (this.grounded && this.vel.y > 1) this.leaveGround(ctx);

    if (this.state !== 'mantle') this.stance(ctx);
    this.sprint(dt, ctx, my);
    if (this.state !== 'mantle' && this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) {
      if (!this.tryMantle(ctx, my)) this.jump(ctx);
    } else if (this.state === 'air') this.tryMantle(ctx, my);

    if (this.state === 'mantle') this.mantle(dt, ctx);
    else {
      if (this.state === 'slide') this.slideAccelerate(dt);
      else if (this.grounded) this.walkAccelerate(dt, mx, my);
      else this.airAccelerate(dt);
      this.capOwn();
      this.squeeze(dt, ctx);
      this.move(dt, ctx);
    }

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.pos.y < M.killY) this.fellOut = true;
    this.walkCycle(dt, ctx);
    this.camera(dt, mx);
  }

  private setState(s: MoveState) {
    if (s !== this.state) this.stateTime = 0;
    this.state = s;
  }

  private get ownSpeed() { return Math.hypot(this.ownX, this.ownZ); }

  private scaleOwn(speed: number) {
    const s = this.ownSpeed;
    if (s < 1e-6) return;
    this.ownX *= speed / s;
    this.ownZ *= speed / s;
  }

  private capOwn() {
    if (this.ownSpeed > M.speed.cap) this.scaleOwn(M.speed.cap);
  }

  // Stance, sprint and slide ------------------------------------------------------------------------------------------

  private stance(ctx: SimContext) {
    const tapped = ctx.pressed('crouch');
    if (this.state === 'slide') {
      if (tapped) {
        this.endSlide(ctx);
        this.crouchMuted = M.slide.cancelHold;
      } else if (this.ownSpeed < M.slide.endSpeed || this.wet > WADE.noSlide) this.endSlide(ctx);
    } else if (tapped && this.grounded && this.wet <= WADE.noSlide) {
      if (this.ownSpeed > (this.sprinting ? M.slide.minStartSprint : M.slide.minStart)) this.startSlide(ctx, false, false);
    }
    const low = this.state === 'slide' || (ctx.input.crouch && this.crouchMuted <= 0);
    if (low) this.height = M.hull.crouchHeight;
    else if (this.height !== M.hull.standHeight && this.fits(ctx.world, M.hull.standHeight)) this.height = M.hull.standHeight;
    this.crouching = this.state !== 'slide' && this.height !== M.hull.standHeight;
  }

  private fits(world: CollisionWorld, height: number): boolean {
    this.centre(this.from, height);
    return !world.overlaps(this.from, this.half);
  }

  private sprint(dt: number, ctx: SimContext, forward: number) {
    const held = ctx.input.sprint && !this.blockSprint;
    if (ctx.pressed('sprint') && held) {
      const again = this.sinceShift < M.tac.doubleTap || this.sinceSprint < M.tac.doubleTap;
      if (again && this.tacCharge >= M.tac.minCharge) this.tacWanted = true;
      this.sinceShift = 0;
    } else this.sinceShift += dt;
    if (!held) this.tacWanted = false;

    this.sprinting = held && forward > 0.1 && !this.crouching && this.state !== 'slide' && this.state !== 'mantle';
    this.sinceSprint = this.sprinting ? 0 : this.sinceSprint + dt;
    this.tacSprint = this.sprinting && this.tacWanted && !this.noTacSprint;
    if (this.tacSprint) {
      this.tacCharge = Math.max(0, this.tacCharge - dt / M.tac.duration);
      if (this.tacCharge === 0) this.tacWanted = false;
    } else if (!this.straining) this.tacCharge = Math.min(1, this.tacCharge + dt / M.tac.recharge);
  }

  /** `chained`: continues a slide hop. `landed`: came down from a real jump, not over a bump. */
  private startSlide(ctx: SimContext, chained: boolean, landed: boolean) {
    const s = this.ownSpeed;
    if (chained) this.scaleOwn(Math.min(M.speed.cap, s + (landed ? M.slide.hopBoost : 0)));
    else if (this.slideWait <= 0) this.scaleOwn(Math.max(M.slide.speed, s));
    this.capOwn();
    this.vel.x = this.ownX + this.pushX;
    this.vel.z = this.ownZ + this.pushZ;
    if (!chained || landed) this.slideWear = 0;
    this.height = M.hull.crouchHeight;
    this.crouching = this.sprinting = this.tacSprint = false;
    this.setState('slide');
    ctx.emit({ type: 'slide', on: true });
    ctx.emit({ type: 'sound', name: 'slide' });
    ctx.noise(this.pos, M.noise.slide * (ctx.wild?.loud(this.pos) ?? 1), true);
  }

  private endSlide(ctx: SimContext) {
    if (this.state !== 'slide') return;
    this.slideWait = M.slide.cooldown;
    this.setState(this.grounded ? 'ground' : 'air');
    ctx.emit({ type: 'slide', on: false });
  }

  // Acceleration ------------------------------------------------------------------------------------------------------

  private walkAccelerate(dt: number, mx: number, my: number) {
    const wish = Math.hypot(this.wishX, this.wishZ);
    let top: number;
    if (this.tacSprint) top = M.speed.tacSprint;
    else if (this.sprinting) top = M.speed.sprint;
    else {
      const f = wish > 0 ? my / wish : 1;
      top = (this.crouching ? M.speed.crouch : M.speed.walk) * this.speedMul
        * lerp(M.speed.strafeMul, f > 0 ? 1 : M.speed.backMul, Math.abs(f));
      if (mx === 0 && my === 0) top = 0;
    }
    top *= wadePace(this.wet);
    if (this.crowded) top = Math.min(top, M.bodies.brush);
    const tx = this.wishX * top, tz = this.wishZ * top;
    const dx = tx - this.ownX, dz = tz - this.ownZ;
    const gap = Math.hypot(dx, dz);
    let rate = M.ground.stop;
    if (wish > 0) {
      rate = M.ground.accel;
      const s = this.ownSpeed;
      if (s > top * wish + 0.01) {
        // Bleed off extra speed gently, but turn as sharply as ever.
        const along = Math.max(0, (this.ownX * this.wishX + this.ownZ * this.wishZ) / (s * wish));
        rate = lerp(M.ground.accel, M.ground.overspeed, along * along);
      }
    }
    const k = (rate * dt) / gap;
    // Land exactly on the target, so standing still is exactly 0.
    this.ownX = k < 1 ? this.ownX + dx * k : tx;
    this.ownZ = k < 1 ? this.ownZ + dz * k : tz;
  }

  private slideAccelerate(dt: number) {
    const s = this.ownSpeed;
    if (s < 1e-6) return;
    const n = this.normal;
    // Component of gravity along the slope, seen from above.
    const gx = n.x * n.y * M.slide.gravity, gz = n.z * n.y * M.slide.gravity;
    const downhill = (gx * this.ownX + gz * this.ownZ) / s;
    this.slideWear = clamp(this.slideWear + dt * clamp(1 - downhill / M.slide.friction, -1, 1), 0, M.slide.wear);
    const friction = M.slide.friction * (0.5 + this.slideWear / M.slide.wear);
    const next = Math.max(0, s + (downhill - friction) * dt);

    let a = Math.atan2(this.ownX, this.ownZ);
    if (this.wishX !== 0 || this.wishZ !== 0) {
      const cross = this.ownZ * this.wishX - this.ownX * this.wishZ;
      const dot = this.ownX * this.wishX + this.ownZ * this.wishZ;
      // Pulling backwards doesn't steer: there is no telling which way round.
      if (dot > 0) a += clamp(Math.atan2(cross, dot), -M.slide.steer * dt, M.slide.steer * dt);
    }
    // The slope also pulls sideways.
    this.ownX = Math.sin(a) * next + (gx - (downhill * this.ownX) / s) * dt;
    this.ownZ = Math.cos(a) * next + (gz - (downhill * this.ownZ) / s) * dt;
  }

  private airAccelerate(dt: number) {
    const wish = Math.hypot(this.wishX, this.wishZ);
    if (wish < 1e-6) return;
    const x = this.wishX / wish, z = this.wishZ / wish;
    const before = this.ownSpeed;
    // Holding forward at speed adds nothing and costs nothing. Holding sideways only turns the path.
    const limit = Math.max(before, M.speed.walk * wadePace(this.wet) * wish);
    const add = Math.min(M.air.accel * wish * dt, limit - (this.ownX * x + this.ownZ * z));
    if (add <= 0) return;
    this.ownX += x * add;
    this.ownZ += z * add;
    if (this.ownSpeed > limit) this.scaleOwn(limit);
  }

  // Jumping and landing -----------------------------------------------------------------------------------------------

  private slopeRise(): number {
    return -(this.normal.x * this.ownX + this.normal.z * this.ownZ) / this.normal.y;
  }

  private jump(ctx: SimContext) {
    const carry = this.grounded ? clamp(this.slopeRise(), 0, M.jump.slopeCarry) : 0;
    this.leaveGround(ctx);
    this.coyote = this.jumpBuffer = 0;
    this.vel.y = Math.sqrt(2 * M.jump.gravityUp * M.jump.height * lerp(1, WADE.jump, this.wet)) + carry;
    ctx.emit({ type: 'jump' });
    ctx.emit({ type: 'sound', name: 'jump' });
  }

  private leaveGround(ctx: SimContext) {
    this.grounded = false;
    if (this.state === 'slide') {
      this.hopping = true;
      this.endSlide(ctx);
    }
    this.setState('air');
  }

  private land(ctx: SimContext, impact: number) {
    this.grounded = true;
    this.vel.y = 0;
    this.setState('ground');
    const real = impact >= M.land.minSpeed;
    if (real) {
      this.dipSpeed += impact * M.eye.dipPerSpeed;
      ctx.emit({ type: 'land', speed: impact });
      ctx.emit({ type: 'sound', name: 'land', volume: clamp(impact / 12, 0.3, 1) });
      ctx.noise(this.pos, clamp((M.noise.land * impact) / M.land.usual, M.noise.crouch, M.noise.landMost), true);
    }
    if (ctx.input.crouch && this.crouchMuted <= 0 && this.wet <= WADE.noSlide && this.ownSpeed >= M.slide.minStart) this.startSlide(ctx, this.hopping, real);
    this.hopping = false;
  }

  /** Enemies in the way take the speed that goes into them, except for what they give way. */
  private squeeze(dt: number, ctx: SimContext) {
    const { pos } = this;
    this.crowded = false;
    // Twice, so that clearing one doesn't push into another.
    for (let pass = 0; pass < 2; pass++) {
      for (const a of ctx.actors) {
        const yields = a.yields;
        if (yields === undefined) continue;
        const x = a.pos.x - pos.x, z = a.pos.z - pos.z;
        const gap = BODY.playerGap + a.radius;
        const d2 = x * x + z * z;
        if (d2 > (gap + M.bodies.skin) ** 2 || d2 < 1e-6 || a.pos.y - pos.y > this.height || pos.y - a.pos.y > a.height) continue;
        const d = Math.sqrt(d2), nx = x / d, nz = z / d;
        const allowed = yields * clamp(1 - (gap - d) / M.bodies.soft, 0, 1);
        const own = this.ownX * nx + this.ownZ * nz;
        if (own > allowed) {
          this.crowded = true;
          this.ownX -= (own - allowed) * nx;
          this.ownZ -= (own - allowed) * nz;
        }
        const push = this.pushX * nx + this.pushZ * nz;
        if (push > allowed) {
          this.pushX -= (push - allowed) * nx;
          this.pushZ -= (push - allowed) * nz;
        }
      }
    }
    if (this.crowded && this.ownSpeed > M.bodies.brush) this.scaleOwn(damp(this.ownSpeed, M.bodies.brush, M.bodies.grip, dt));
  }

  // Moving through the world ------------------------------------------------------------------------------------------

  /** Box centre and half size for a hull of this height standing at pos. */
  private centre(out: { x: number; y: number; z: number }, height: number) {
    this.half.x = this.half.z = M.hull.halfWidth;
    this.half.y = height / 2;
    out.x = this.pos.x;
    out.y = this.pos.y + height / 2;
    out.z = this.pos.z;
  }

  /** Sweep the hull by an offset and move there. Returns true if something stopped it, described by `hit`. */
  private sweepBy(world: CollisionWorld, x: number, y: number, z: number, height = this.height): boolean {
    const { from, to, hit, pos } = this;
    this.centre(from, height);
    to.x = from.x + x;
    to.y = from.y + y;
    to.z = from.z + z;
    world.sweep(from, to, this.half, hit);
    if (hit.startSolid) this.stuck = true;
    pos.x = hit.end.x;
    pos.y += hit.end.y - from.y;
    pos.z = hit.end.z;
    return hit.hit;
  }

  /** Pushed or teleported into geometry: get out the shortest way. */
  private free(world: CollisionWorld) {
    if (!this.fits(world, this.height)) {
      this.centre(this.from, this.height);
      // Still stuck: try again next step, in case the spot was only blocked for a crouched or standing body.
      if (!world.unstick(this.from, this.half)) return;
      this.pos.set(this.from.x, this.from.y - this.height / 2, this.from.z);
    }
    this.stuck = false;
  }

  private walkable(ny: number) { return ny >= Math.cos(M.hull.maxSlope * RAD); }

  private move(dt: number, ctx: SimContext) {
    const { mv, vel, normal } = this;
    const world = ctx.world;
    const pushDrag = (this.grounded ? M.ground.pushFriction : M.ground.pushAirFriction) * dt;
    const p = Math.hypot(this.pushX, this.pushZ);
    const keep = p > pushDrag ? (p - pushDrag) / p : 0;
    this.pushX *= keep;
    this.pushZ *= keep;
    const vx = this.ownX + this.pushX, vz = this.ownZ + this.pushZ;
    mv.x = vx;
    mv.z = vz;

    if (this.grounded) {
      mv.y = -(normal.x * vx + normal.z * vz) / normal.y;
      this.stepMove(world, dt, true);
      const y = this.pos.y;
      this.splitVelocity(vx, vz);
      if (this.findGround(world, M.hull.step)) {
        this.stepOffset += y - this.pos.y;
        vel.y = 0;
      } else {
        vel.y = clamp(mv.y, -6, 0);
        this.coyote = M.jump.coyote;
        this.leaveGround(ctx);
      }
      return;
    }

    const vy = vel.y;
    const g = (vy > 0 ? M.jump.gravityUp : M.jump.gravityDown) * dt;
    // Moving at the average speed of the step makes the arc exact at any step length.
    const mid = Math.max(vy - g / 2, -M.jump.maxFall);
    mv.y = mid;
    this.stepMove(world, dt, false);
    this.splitVelocity(vx, vz);
    if (mv.y === mid) vel.y = Math.max(vy - g, -M.jump.maxFall);
    // Bumping into slopes never throws the body up.
    else vel.y = Math.min(mv.y, Math.max(vy - g, 0));
    if (vel.y <= 0.5 && this.findGround(world, TOUCH)) this.land(ctx, Math.max(0, -vy));
  }

  /** Reads the velocity left after a move. What a wall took is charged to whichever part was pressing into it. */
  private splitVelocity(vx: number, vz: number) {
    const { mv, vel } = this;
    const dx = mv.x - vx, dz = mv.z - vz;
    const shove = Math.max(0, -(this.pushX * dx + this.pushZ * dz));
    const own = Math.max(0, -(this.ownX * dx + this.ownZ * dz));
    if (shove > 0) {
      this.pushX += (dx * shove) / (shove + own);
      this.pushZ += (dz * shove) / (shove + own);
    }
    vel.x = mv.x;
    vel.z = mv.z;
    this.ownX = mv.x - this.pushX;
    this.ownZ = mv.z - this.pushZ;
  }

  /** Looks for walkable ground up to `reach` below and settles on it. Leaves pos alone if there is none. */
  private findGround(world: CollisionWorld, reach: number): boolean {
    const { pos, hit, normal } = this;
    const { x, y, z } = pos;
    if (this.sweepBy(world, 0, -reach, 0)) {
      let ok = this.walkable(hit.normal.y);
      if (!ok && y - pos.y < TOUCH) {
        // Resting on something steep: slide down it a little, the floor may be right there.
        const n = hit.normal;
        const nx = n.x, ny = n.y, nz = n.z;
        const drop = y - pos.y;
        if (this.sweepBy(world, nx * ny * TOUCH, (ny * ny - 1) * TOUCH, nz * ny * TOUCH)) {
          ok = this.walkable(hit.normal.y);
          // Wedged between steep surfaces counts as standing, or there would be no way to jump out.
          if (!ok && drop + y - pos.y < 0.004) {
            normal.x = normal.z = 0;
            normal.y = 1;
            pos.set(x, y, z);
            this.groundY = y;
            this.on = hit.mover;
            return true;
          }
        }
      }
      if (ok) {
        normal.x = hit.normal.x;
        normal.y = hit.normal.y;
        normal.z = hit.normal.z;
        this.groundY = pos.y;
        this.soft = hit.surface === 'dirt';
        this.on = hit.mover;
        return true;
      }
    }
    pos.set(x, y, z);
    return false;
  }

  /** slideMove, retried from a step higher when something blocks the way. */
  private stepMove(world: CollisionWorld, dt: number, ground: boolean) {
    const { pos, mv, hit } = this;
    const x0 = pos.x, y0 = pos.y, z0 = pos.z;
    const vx = mv.x, vy = mv.y, vz = mv.z;
    if (!this.slideMove(world, dt, ground)) return;
    const x1 = pos.x, y1 = pos.y, z1 = pos.z;
    const ux = mv.x, uy = mv.y, uz = mv.z;

    pos.set(x0, y0, z0);
    this.sweepBy(world, 0, M.hull.step, 0);
    const rise = pos.y - y0;
    mv.x = vx;
    mv.y = ground ? vy : 0;
    mv.z = vz;
    this.slideMove(world, dt, ground);
    const landed = this.sweepBy(world, 0, -rise, 0);
    const flat = landed && this.walkable(hit.normal.y);
    const plain = (x1 - x0) ** 2 + (z1 - z0) ** 2;
    const stepped = (pos.x - x0) ** 2 + (pos.z - z0) ** 2;
    if (stepped > plain + 1e-8 && (ground ? flat || !landed : flat && pos.y > y0 + 0.01)) {
      this.stepOffset -= pos.y - y1;
      if (!ground) mv.y = vy;
      return;
    }
    pos.set(x1, y1, z1);
    mv.x = ux;
    mv.y = uy;
    mv.z = uz;
  }

  /** Moves by mv * dt, sliding along whatever is in the way. mv ends as the velocity left. True if a wall was hit. */
  private slideMove(world: CollisionWorld, dt: number, ground: boolean): boolean {
    const { mv, hit } = this;
    let left = dt;
    let blocked = false;
    this.planeCount = 0;
    if (ground) this.addPlane(this.normal.x, this.normal.y, this.normal.z, 1);
    for (let bump = 0; bump < 5 && left > 1e-9; bump++) {
      if (!this.sweepBy(world, mv.x * left, mv.y * left, mv.z * left)) break;
      left *= 1 - hit.fraction;
      let { x, y, z } = hit.normal;
      const walk = this.walkable(y);
      if (!walk) {
        blocked = true;
        const l = Math.hypot(x, z);
        // On the ground anything steep is a wall, so it can't lift the body or press it into the floor.
        if (ground && l > 0.1 && !this.knowsPlane(x / l, 0, z / l)) {
          x /= l;
          y = 0;
          z /= l;
        }
      }
      if (this.knowsPlane(x, y, z)) {
        // Hit again despite clipping: rounding. Nudge away from it.
        mv.x += hit.normal.x * 0.05;
        mv.y += hit.normal.y * 0.05;
        mv.z += hit.normal.z * 0.05;
        continue;
      }
      if (this.planeCount === MAX_PLANES) {
        mv.x = mv.y = mv.z = 0;
        break;
      }
      this.addPlane(x, y, z, walk ? 1 : 0);
      this.clip();
    }
    return blocked;
  }

  private addPlane(x: number, y: number, z: number, walk: number) {
    const i = this.planeCount++;
    this.planes[i * 3] = x;
    this.planes[i * 3 + 1] = y;
    this.planes[i * 3 + 2] = z;
    this.planeWalk[i] = walk;
  }

  private knowsPlane(x: number, y: number, z: number): boolean {
    const p = this.planes;
    for (let i = 0; i < this.planeCount; i++) if (p[i * 3] * x + p[i * 3 + 1] * y + p[i * 3 + 2] * z > 0.9999) return true;
    return false;
  }

  /** Speed out of plane i: negative goes into it. */
  private out(i: number): number {
    const p = this.planes, v = this.mv;
    return p[i * 3] * v.x + p[i * 3 + 1] * v.y + p[i * 3 + 2] * v.z;
  }

  private project(i: number) {
    const p = this.planes, v = this.mv;
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    if (this.planeWalk[i]) {
      // Walkable slopes redirect the motion without costing horizontal speed.
      v.y = -(x * v.x + z * v.z) / y + LIFT;
      return;
    }
    const d = LIFT - this.out(i);
    v.x += x * d;
    v.y += y * d;
    v.z += z * d;
  }

  /** Changes mv to respect every plane hit so far: along one, or along the crease of two, or not at all. */
  private clip() {
    const p = this.planes, v = this.mv;
    const { x, y, z } = v;
    for (let i = 0; i < this.planeCount; i++) {
      v.x = x;
      v.y = y;
      v.z = z;
      if (this.out(i) >= 0) continue;
      this.project(i);
      let ok = true;
      for (let j = 0; j < this.planeCount && ok; j++) {
        if (j === i || this.out(j) >= 0) continue;
        this.project(j);
        if (this.out(i) >= 0) continue;
        const a = i * 3, b = j * 3;
        const cx = p[a + 1] * p[b + 2] - p[a + 2] * p[b + 1];
        const cy = p[a + 2] * p[b] - p[a] * p[b + 2];
        const cz = p[a] * p[b + 1] - p[a + 1] * p[b];
        const l2 = cx * cx + cy * cy + cz * cz;
        const d = l2 < 1e-8 ? 0 : (cx * x + cy * y + cz * z) / l2;
        v.x = cx * d;
        v.y = cy * d;
        v.z = cz * d;
        for (let k = 0; k < this.planeCount && ok; k++) if (k !== i && k !== j && this.out(k) < 0) ok = false;
        break;
      }
      if (!ok) v.x = v.y = v.z = 0;
      return;
    }
    v.x = x;
    v.y = y;
    v.z = z;
  }

  // Mantling ----------------------------------------------------------------------------------------------------------

  /** Sweep only the part of the body between two heights above the feet, without moving. */
  private probe(world: CollisionWorld, low: number, high: number, x: number, z: number): boolean {
    const { from, to, half, pos } = this;
    half.x = half.z = M.hull.halfWidth;
    half.y = (high - low) / 2;
    from.x = pos.x;
    from.y = to.y = pos.y + (low + high) / 2;
    from.z = pos.z;
    to.x = pos.x + x;
    to.z = pos.z + z;
    return world.sweep(from, to, half, this.hit).hit;
  }

  /** Looks for a ledge ahead and starts climbing it. Everything along the way is checked first. */
  private tryMantle(ctx: SimContext, forward: number): boolean {
    if (forward <= 0.1 || this.mantleWait > 0) return false;
    const { from, to, half, hit, pos, m0, m1, m2 } = this;
    const world = ctx.world;
    const { hull, mantle } = M;
    const w = Math.hypot(this.wishX, this.wishZ);
    const wx = this.wishX / w, wz = this.wishZ / w;
    const speed = this.ownSpeed;
    const reach = mantle.reach + speed * mantle.reachTime;

    // The wall, anywhere from above step height to the top of the body.
    if (!this.probe(world, hull.step + 0.01, this.height, wx * reach, wz * reach)) return false;
    let nx = hit.normal.x, nz = hit.normal.z;
    const flat = Math.hypot(nx, nz);
    if (Math.abs(hit.normal.y) > 0.2) return false;
    nx /= flat;
    nz /= flat;
    if (-(nx * wx + nz * wz) < Math.cos(mantle.angle * RAD)) return false;
    let dist = hit.fraction * reach;
    // Something lower and clearly nearer means stairs: those are for walking.
    if (this.probe(world, 0.05, hull.step, wx * reach, wz * reach)) {
      const low = hit.fraction * reach;
      if (low < dist - 0.1) return false;
      dist = Math.min(dist, low);
    }

    // The top: the highest spot in range where a crouched body fits, then down onto the ledge.
    m0.x = pos.x;
    m0.y = pos.y;
    m0.z = pos.z;
    m1.x = pos.x + wx * dist;
    m1.z = pos.z + wz * dist;
    m2.x = m1.x - nx * mantle.depth;
    m2.z = m1.z - nz * mantle.depth;
    let highest = Math.min(pos.y, this.groundY) + mantle.max;
    const lowest = this.grounded ? pos.y + mantle.min
      : Math.max(pos.y + hull.step, Math.min(pos.y, this.groundY) + mantle.min);
    half.y = hull.crouchHeight / 2;
    // No higher than the ceiling lets the body rise, or the top of a low roof would be found instead of the sill below it.
    from.x = to.x = pos.x;
    from.z = to.z = pos.z;
    from.y = pos.y + half.y;
    to.y = Math.max(from.y, highest + half.y);
    if (world.sweep(from, to, half, hit).hit) highest = hit.end.y - half.y - 0.02;
    from.x = m2.x;
    from.z = m2.z;
    let y = highest + 0.02;
    for (; y > lowest; y -= 0.12) {
      from.y = y + half.y;
      if (!world.overlaps(from, half)) break;
    }
    if (y <= lowest) return false;
    to.x = from.x;
    to.y = lowest + half.y - 0.01;
    to.z = from.z;
    world.sweep(from, to, half, hit);
    if (!hit.hit || hit.startSolid || !this.walkable(hit.normal.y)) return false;
    m2.y = hit.end.y - half.y;
    const ledge = hit.mover;
    const height = m2.y - pos.y;
    if (!this.grounded && speed > 2) {
      // Will clear it anyway: don't interrupt a good jump.
      const t = dist / speed;
      if (this.vel.y > 0 && this.vel.y * t - (M.jump.gravityUp * t * t) / 2 > height + 0.02) return false;
    }

    // The way there: straight up, then over the edge.
    from.x = to.x = pos.x;
    from.z = to.z = pos.z;
    from.y = pos.y + half.y;
    to.y = m2.y + half.y;
    if (world.sweep(from, to, half, hit).hit) return false;
    from.y = to.y;
    to.x = m1.x;
    to.z = m1.z;
    if (world.sweep(from, to, half, hit).hit) return false;
    from.x = to.x;
    from.z = to.z;
    to.x = m2.x;
    to.z = m2.z;
    if (world.sweep(from, to, half, hit).hit) return false;

    const vault = height <= mantle.vaultMax && speed >= M.slide.minStart;
    const t = clamp((height - mantle.min) / (mantle.max - mantle.min), 0, 1);
    this.mantleLength = vault ? mantle.timeLow : lerp(mantle.timeLow, mantle.timeHigh, t);
    this.mantleExit = Math.max(ctx.input.sprint && !this.blockSprint ? mantle.exitSprint : mantle.exitSpeed, vault ? speed * mantle.vaultKeep : 0);
    this.mantleTime = 0;
    this.on = ledge;
    this.endSlide(ctx);
    this.setState('mantle');
    this.height = hull.crouchHeight;
    this.grounded = this.crouching = this.sprinting = this.tacSprint = this.hopping = false;
    this.coyote = this.jumpBuffer = this.pushX = this.pushZ = 0;
    ctx.emit({ type: 'mantle', height });
    ctx.emit({ type: 'sound', name: 'mantle' });
    ctx.noise(this.pos, M.noise.mantle, true);
    return true;
  }

  private mantle(dt: number, ctx: SimContext) {
    const { pos, vel, m0, m1, m2 } = this;
    const world = ctx.world;
    const { x, y, z } = pos;
    this.mantleTime += dt;
    this.pushX = this.pushZ = 0;
    const k = Math.min(1, this.mantleTime / this.mantleLength);
    const up = Math.min(1, k / M.mantle.rise);
    const over = Math.max(0, (k - M.mantle.rise) / (1 - M.mantle.rise));
    // Up first, then across. Sweeping both parts keeps the body out of the world whatever the curve does.
    const ty = lerp(m0.y, m2.y, 1 - (1 - up) ** 2);
    const tx = over > 0 ? lerp(m1.x, m2.x, over) : lerp(m0.x, m1.x, up);
    const tz = over > 0 ? lerp(m1.z, m2.z, over) : lerp(m0.z, m1.z, up);
    const blocked = this.sweepBy(world, 0, ty - y, 0) || this.sweepBy(world, tx - x, 0, tz - z);
    vel.set((pos.x - x) / dt, (pos.y - y) / dt, (pos.z - z) / dt);
    if (blocked && Math.hypot(tx - pos.x, tz - pos.z) + Math.abs(ty - pos.y) > 0.02) {
      this.mantleWait = M.mantle.retry;
      vel.set(0, 0, 0);
      this.setState('air');
      return;
    }
    if (k < 1) return;

    // Leave the way the player is pushing, or straight ahead.
    let dx = m2.x - m1.x, dz = m2.z - m1.z;
    if (this.wishX * dx + this.wishZ * dz > 0) {
      dx = this.wishX;
      dz = this.wishZ;
    }
    const l = Math.hypot(dx, dz);
    vel.set((dx / l) * this.mantleExit, 0, (dz / l) * this.mantleExit);
    this.normal.x = this.normal.z = 0;
    this.normal.y = 1;
    this.grounded = true;
    this.groundY = pos.y;
    this.setState('ground');
  }

  // Feedback ----------------------------------------------------------------------------------------------------------

  private walkCycle(dt: number, ctx: SimContext) {
    const own = this.state === 'ground' ? Math.hypot(this.vel.x - this.pushX, this.vel.z - this.pushZ) : 0;
    this.bobAmount = damp(this.bobAmount, Math.min(1, own / M.speed.sprint), M.camera.bobRate, dt);
    if (own < 0.3) {
      // Start the next walk from the beginning of a stride.
      if (this.bobAmount < 0.02) this.bobPhase = 0;
      return;
    }
    const fast = this.sprinting && own > M.speed.walk;
    const stride = this.crouching ? M.steps.crouch : !fast ? M.steps.walk : this.tacSprint ? M.steps.tacSprint : M.steps.sprint;
    const next = this.bobPhase + (own * dt) / (2 * stride);
    if (Math.floor(next * 2 + 0.5) > Math.floor(this.bobPhase * 2 + 0.5)) {
      const { x, y, z } = this.pos;
      const splashing = splashes(this.wet);
      ctx.emit({ type: 'footstep', speed: own, pos: { x, y, z } });
      ctx.emit({ type: 'sound', name: splashing ? 'splash' : ctx.wild?.step(this.pos) ?? (this.soft ? 'step_earth' : fast ? 'sprint_step' : 'footstep'), volume: this.crouching ? 0.25 : fast ? 1 : 0.6 });
      const carries = this.crouching ? M.noise.crouch : !fast ? M.noise.walk : this.tacSprint ? M.noise.tacSprint : M.noise.sprint;
      ctx.noise(this.pos, carries * (splashing ? WADE.loud : ctx.wild?.loud(this.pos) ?? 1), true);
    }
    this.bobPhase = next % 1;
  }

  private camera(dt: number, strafe: number) {
    const e = M.eye;
    const sliding = this.state === 'slide';
    const target = sliding ? e.slide : this.state === 'mantle' ? e.mantle : this.height < M.hull.standHeight ? e.crouch : e.stand;
    this.eyeBase = damp(this.eyeBase, target, e.stanceRate, dt);
    this.stepOffset = damp(clamp(this.stepOffset, -0.6, 0.6), 0, e.stepRate, dt);
    this.dipSpeed -= (this.dip * e.dipSpring + this.dipSpeed * e.dipDamping) * dt;
    this.dip = Math.min(e.dipMax, this.dip + this.dipSpeed * dt);
    this.eye = Math.max(0.2, this.eyeBase + this.stepOffset - this.dip);

    // Three's camera rolls counter-clockwise for positive z, so strafing right leans right with a negative roll.
    const lean = -strafe * Math.min(1, this.speed / M.speed.walk) * M.camera.strafeRoll;
    this.roll = damp(this.roll, (sliding ? M.camera.slideRoll : lean) * RAD, M.camera.rollRate, dt);
  }
}
