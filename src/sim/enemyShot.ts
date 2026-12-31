import { clamp, copy3, v3, wrapAngle, type Vec3 } from '../core/math';
import { ENEMY_SHOTS } from '../data/enemies';
import { newHit } from '../world/trace';
import type { Enemy } from './enemy';
import { wound } from './enemyStrike';
import type { SimContext } from './types';

/** What an enemy's bullet or lightning ball ran into. */
export interface Struck {
  /** Metres along the way. */
  dist: number;
  player: boolean;
  enemy: Enemy | null;
}

/** Metres along a unit direction to an upright cylinder, 0 from inside it, or -1. */
function toCylinder(from: Vec3, dir: Vec3, feet: Vec3, radius: number, height: number): number {
  const x = from.x - feet.x, z = from.z - feet.z;
  const c = x * x + z * z - radius * radius;
  let t = 0;
  if (c > 0) {
    const a = dir.x * dir.x + dir.z * dir.z;
    const b = x * dir.x + z * dir.z;
    const d = b * b - a * c;
    if (a < 1e-9 || b >= 0 || d < 0) return -1;
    t = (-b - Math.sqrt(d)) / a;
  }
  const y = from.y + dir.y * t - feet.y;
  return y >= 0 && y <= height ? t : -1;
}

/**
 * First body within `reach` metres, thickened by `pad`: shots stop at whoever is in the way, friend or not. Bodies are plain
 * cylinders here, since nobody can tell which pixel of them an enemy's bullet missed.
 */
export function firstBody(
  ctx: SimContext, list: readonly Enemy[], shooter: Enemy, from: Vec3, dir: Vec3, reach: number, pad: number, out: Struck,
): boolean {
  out.dist = reach;
  out.player = false;
  out.enemy = null;
  const { player } = ctx;
  if (ctx.playerAlive) {
    const t = toCylinder(from, dir, player.pos, ENEMY_SHOTS.playerRadius + pad, player.eye + ENEMY_SHOTS.overEye);
    if (t >= 0 && t <= out.dist) {
      out.dist = t;
      out.player = true;
    }
  }
  for (const o of list) {
    if (o === shooter || !o.standing) continue;
    const t = toCylinder(from, dir, o.pos, o.radius + pad, o.height);
    if (t < 0 || t >= out.dist) continue;
    out.dist = t;
    out.player = false;
    out.enemy = o;
  }
  return out.player || out.enemy !== null;
}

/** Where a gun's muzzle is, from the feet of whoever holds it: to the right, up and ahead. */
export interface Muzzle { right: number; up: number; ahead: number }

/** Where a gun points. It trails the target at a limited speed, which is what lets a player outrun it. */
export class Aim {
  /** Rise per metre ahead. */
  slope = 0;
  /** Distance it is set for. */
  depth = 10;

  constructor(private readonly me: Enemy) {}

  private wanted(up: number) {
    const { me } = this;
    const height = me.rival ? me.rival.height * 0.6 : me.ctx.player.eye * 0.75;
    return (me.targetPos.y + height - me.pos.y - up) / this.depth;
  }

  private measure() {
    const p = this.me.targetPos;
    this.depth = Math.max(1, Math.hypot(p.x - this.me.pos.x, p.z - this.me.pos.z));
  }

  /** Straight at the target. `up`: height of the gun. */
  set(up: number) {
    this.measure();
    this.slope = this.wanted(up);
  }

  /** `track` and `trackUp`: m/s at the target. `turn`: turns at least this fast, radians per second. */
  follow(dt: number, up: number, track: number, trackUp: number, turn = 0) {
    const { me } = this, p = me.targetPos;
    this.measure();
    const step = Math.max((track * dt) / this.depth, turn * dt), rise = (trackUp * dt) / this.depth;
    const off = wrapAngle(Math.atan2(me.pos.x - p.x, me.pos.z - p.z) - me.yaw);
    me.yaw = wrapAngle(me.yaw + clamp(off, -step, step));
    this.slope += clamp(this.wanted(up) - this.slope, -rise, rise);
  }
}

const muzzle = v3(), dir = v3(), chest = v3(), end = v3();
const hit = newHit();
const struck: Struck = { dist: 0, player: false, enemy: null };

/** Points `dir` from the muzzle at where the aim is set for. Returns where the shot starts. */
function point(me: Enemy, aim: Aim, at: Muzzle): Vec3 {
  const { pos, yaw } = me;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  muzzle.x = pos.x + fx * at.ahead - fz * at.right;
  muzzle.y = pos.y + at.up + aim.slope * at.ahead;
  muzzle.z = pos.z + fz * at.ahead + fx * at.right;
  // The gun is held beside his centre line, so it points a little inwards to meet his aim at the target's distance.
  dir.x = pos.x + fx * aim.depth - muzzle.x;
  dir.y = pos.y + at.up + aim.slope * aim.depth - muzzle.y;
  dir.z = pos.z + fz * aim.depth - muzzle.z;
  if (aim.depth < at.ahead * 2) {
    dir.x = fx;
    dir.y = aim.slope;
    dir.z = fz;
  }
  unit();
  chest.x = pos.x;
  chest.y = muzzle.y;
  chest.z = pos.z;
  // Pressed against a wall the muzzle is behind it.
  return me.ctx.world.clear(chest, muzzle) ? muzzle : chest;
}

function unit() {
  const l = Math.hypot(dir.x, dir.y, dir.z);
  dir.x /= l;
  dir.y /= l;
  dir.z /= l;
}

/** Would a friend stop a shot at the target? `up`: height of the gun. */
export function friendAhead(me: Enemy, up: number): boolean {
  const { pos, targetPos: p } = me;
  chest.x = pos.x;
  chest.y = pos.y + up;
  chest.z = pos.z;
  dir.x = p.x - pos.x;
  dir.y = p.y + 1.2 - chest.y;
  dir.z = p.z - pos.z;
  const far = Math.hypot(dir.x, dir.y, dir.z);
  unit();
  // Thickened, since friends move and shots spread.
  return firstBody(me.ctx, me.horde.list, me, chest, dir, far, 0.2, struck) && !!struck.enemy && !me.hostile(struck.enemy);
}

export interface Round {
  muzzle: Muzzle;
  /** Half-angle of the cone. */
  spread: number;
  pellets: number;
  /** Per pellet, to the player and to other enemies. */
  damage: number;
  toOthers: number;
  /** Shove of the whole shot: to the player, and to enemies. */
  push: number;
  force: number;
  range: number;
}

/** One pull of the trigger. Every pellet flies on its own, and those that hit the same body count as one blow. */
export function shoot(me: Enemy, aim: Aim, r: Round) {
  const { ctx } = me, { rng } = ctx;
  const from = copy3(point(me, aim, r.muzzle));
  const ax = dir.x, ay = dir.y, az = dir.z;
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  let player = 0;
  const others: { enemy: Enemy; amount: number; pos: Vec3; dir: Vec3 }[] = [];
  for (let i = 0; i < r.pellets; i++) {
    // Round spread: sideways and up.
    const a = rng.range(0, Math.PI * 2), off = r.spread * Math.sqrt(rng.next());
    const side = Math.cos(a) * off, up = Math.sin(a) * off;
    dir.x = ax - fz * side;
    dir.y = ay + up;
    dir.z = az + fx * side;
    unit();
    end.x = from.x + dir.x * r.range;
    end.y = from.y + dir.y * r.range;
    end.z = from.z + dir.z * r.range;
    ctx.world.ray(from, end, hit);
    const free = hit.fraction * r.range;
    const far = firstBody(ctx, me.horde.list, me, from, dir, free, 0, struck) ? struck.dist : free;
    const to = { x: from.x + dir.x * far, y: from.y + dir.y * far, z: from.z + dir.z * far };
    ctx.emit({ type: 'tracer', from, to, owner: 'enemy' });
    if (struck.enemy) {
      const { enemy } = struck, known = others.find((o) => o.enemy === enemy);
      if (known) known.amount += r.toOthers;
      else others.push({ enemy, amount: r.toOthers, pos: copy3(to), dir: copy3(dir) });
    } else if (struck.player) player += r.damage;
    else if (hit.hit) ctx.emit({ type: 'impact', pos: copy3(to), normal: copy3(hit.normal), surface: hit.surface, kind: r.pellets > 1 ? 'pellet' : 'bullet', moving: hit.mover >= 0 });
  }
  for (const o of others) wound(me, o.enemy, o.amount, o.pos, o.dir, r.force);
  if (player > 0) ctx.hurtPlayer({ amount: player, from, kind: 'bullet', push: r.push });
}
