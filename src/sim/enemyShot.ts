import type { Vec3 } from '../core/math';
import { ENEMY_SHOTS } from '../data/enemies';
import type { Enemy } from './enemy';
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
