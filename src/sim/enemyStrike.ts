import { copy3, v3, type Vec3 } from '../core/math';
import { CROWD, REACTION as R } from '../data/enemies';
import type { Enemy } from './enemy';

const from = v3();
const to = v3();

/** Is nothing solid between the attacker and this body? */
function reaches(e: Enemy, p: Vec3): boolean {
  from.x = e.pos.x;
  from.y = e.pos.y + 1.1;
  from.z = e.pos.z;
  to.x = p.x;
  to.y = p.y + 1;
  to.z = p.z;
  return e.ctx.world.clear(from, to);
}

/** One enemy hurts another. Returns whether that killed it. */
export function wound(by: Enemy, enemy: Enemy, amount: number, pos: Vec3, dir: Vec3, force: number): boolean {
  const { ctx } = by;
  const lethal = enemy.hurt({ amount, zone: 'body', source: 'enemy', pos, dir, force, attackId: ctx.nextAttackId(), attacker: by });
  ctx.emit({ type: 'blood', pos, dir, zone: 'body', amount: R.blood, lethal });
  ctx.emit({ type: 'sound', name: 'impact_flesh', pos: copy3(pos), cue: R.hurtCue });
  return lethal;
}

/** A blow straight ahead. The first body in the way takes it, whoever it is. 'other': somebody it wasn't meant for. */
export function strike(e: Enemy, reach: number, width: number, push: number, amount = e.def.damage): 'hit' | 'guarded' | 'other' | 'none' {
  const { ctx, horde, rival } = e;
  const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
  let best = reach;
  let enemy: Enemy | null = null;
  let player = false;
  // Metres ahead, or Infinity when the blow passes by. Those it isn't aiming at are only hit near the centre line.
  const ahead = (p: Vec3, target: boolean) => {
    const x = p.x - e.pos.x, z = p.z - e.pos.z, up = p.y - e.pos.y;
    const a = x * fx + z * fz;
    const hit = a > 0 && Math.abs(x * fz - z * fx) <= (target ? width : e.radius) && up < CROWD.above && up > -CROWD.below;
    return hit ? a : Infinity;
  };
  // Blows meant for a rival have no slot, so they mustn't add to one that has.
  if (ctx.playerAlive && (!rival || horde.slots.clearAt(ctx.time, e))) {
    const a = ahead(ctx.player.pos, !rival);
    if (a <= best && reaches(e, ctx.player.pos)) {
      best = a;
      player = true;
    }
  }
  for (const o of horde.list) {
    if (o === e || !o.standing) continue;
    const a = ahead(o.pos, o === rival);
    if (a > best || !reaches(e, o.pos)) continue;
    best = a;
    enemy = o;
  }
  if (enemy) {
    const dir = { x: fx, y: 0, z: fz };
    const pos = { x: enemy.pos.x - fx * 0.2, y: enemy.pos.y + 1.15, z: enemy.pos.z - fz * 0.2 };
    wound(e, enemy, amount, pos, dir, push);
    return enemy === rival ? 'hit' : 'other';
  }
  if (!player) return 'none';
  const result = ctx.hurtPlayer({ amount, from: { x: e.pos.x, y: e.pos.y + 1.3, z: e.pos.z }, kind: 'melee', push });
  if (rival) horde.slots.landed();
  return rival && result === 'hit' ? 'other' : result;
}

/** A body thrown back with this much shove knocks into its neighbours. */
export function spill(e: Enemy, power: number) {
  if (power < R.spill) return;
  for (const o of e.horde.list) {
    if (o === e || !o.standing) continue;
    const x = o.pos.x - e.pos.x, z = o.pos.z - e.pos.z;
    const d = Math.hypot(x, z);
    if (d >= R.spillRange || d < 1e-3 || Math.abs(o.pos.y - e.pos.y) > 1) continue;
    // Hardest for those right behind.
    const ahead = (x * e.body.kx + z * e.body.kz) / (d * (e.body.shoved || 1));
    const push = power * R.spillShare * (0.5 + 0.5 * Math.max(0, ahead)) * Math.min(1, (2 * (R.spillRange - d)) / R.spillRange);
    o.body.shove((x / d) * push, (z / d) * push);
    if (push >= R.spillFlinch && ahead > 0.5 && !o.def.kneels) o.stagger(o.id % 2 ? 'FlinchL' : 'FlinchR', 1);
  }
}
