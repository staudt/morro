import { Color } from 'three';
import type { Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import { STAINS as S } from '../data/fx';
import { NAV } from '../data/nav';
import type { NavGrid } from '../world/nav';
import { newHit, type CollisionWorld } from '../world/trace';
import { O, stainAtlas } from './fx/atlas';
import { Decals } from './fx/decals';
import { Surfaces } from './fx/surface';

/** Places looked at per stain. Most of a map can be forest floor, where there are none. */
const TRIES = 24;

type RGB = [number, number, number];
const lin = (hex: number) => new Color(hex).toArray() as RGB;
const DRIED = lin(0x4c140d), GAP = lin(0x1e1c1a), DAMP = lin(0x2a261c), OIL = lin(0x1c1a17), PAPER = lin(0x77705f);

/**
 * Old stains all over a map, in the same places every time. They never change, so they cost one draw call. Placed where an
 * enemy could stand, which keeps them off roofs nobody sees.
 */
export function buildStains(world: CollisionWorld, nav: NavGrid): Decals {
  const rng = new Rng(4711);
  const count = nav.size ? Math.min(S.most, Math.round((nav.size * NAV.cell * NAV.cell) / S.every)) : 0;
  const stains = new Decals(stainAtlas(), new Color(0), { max: Math.max(1, count), own: 0 });
  const surfaces = new Surfaces(world.solids);
  const hit = newHit(), probe = newHit();
  const at = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 }, from = { x: 0, y: 0, z: 0 };

  /** Whether a mark this large lies flat on the surface all the way to its corners. */
  const fits = (p: Vec3, n: Vec3, w: number, h: number) => {
    const wall = Math.abs(n.y) < 0.5;
    const l = wall ? Math.hypot(n.x, n.z) : 1;
    const ux = wall ? n.z / l : 1, uz = wall ? -n.x / l : 0;
    for (const a of [-0.45, 0.45]) {
      for (const b of [-0.45, 0.45]) {
        const x = p.x + ux * a * w, y = p.y + (wall ? b * h : 0), z = p.z + uz * a * w + (wall ? 0 : b * h);
        from.x = x + n.x * 0.06; from.y = y + n.y * 0.06; from.z = z + n.z * 0.06;
        to.x = x - n.x * 0.06; to.y = y - n.y * 0.06; to.z = z - n.z * 0.06;
        const t = world.ray(from, to, probe);
        if (!t.hit || t.startSolid) return false;
      }
    }
    return true;
  };

  for (let i = 0, tries = 0; i < count && tries < count * TRIES; tries++) {
    nav.position(rng.int(0, nav.size - 1), at);
    at.x += rng.range(-0.3, 0.3);
    at.z += rng.range(-0.3, 0.3);
    const wall = rng.chance(S.walls);
    const blood = rng.chance(S.blood);
    at.y += wall ? rng.range(0.7, 2.6) : 0.4;
    const turn = rng.range(0, Math.PI * 2);
    to.x = at.x + (wall ? Math.cos(turn) * S.reach : 0);
    to.y = at.y - (wall ? 0 : 1);
    to.z = at.z + (wall ? Math.sin(turn) * S.reach : 0);
    const h = world.ray(at, to, hit);
    if (!h.hit || h.startSolid || (wall ? Math.abs(h.normal.y) > 0.1 : h.normal.y < 0.9)) continue;
    if (h.surface === 'dirt' || h.surface === 'glass' || surfaces.open(h.solid)) continue;
    let cell: number, c: RGB, w: number, tall = 0, roll = rng.range(0, Math.PI * 2);
    if (blood) {
      const runs = wall && rng.chance(0.5);
      cell = rng.pick(runs ? O.run : wall || rng.chance(0.7) ? O.blood : O.smear);
      c = DRIED;
      w = rng.range(0.6, 1.7);
      if (runs) roll = 0;
    } else if (wall) {
      const leak = rng.chance(0.6);
      cell = rng.pick(leak ? O.leak : O.crack);
      c = leak ? DAMP : GAP;
      w = leak ? rng.range(0.7, 1.3) : rng.range(0.9, 2);
      if (leak) {
        roll = 0;
        tall = w * rng.range(1, 1.7);
      }
    } else {
      const kind = rng.next();
      cell = rng.pick(kind < 0.4 ? O.spill : kind < 0.7 ? O.crack : O.litter);
      c = kind < 0.4 ? OIL : kind < 0.7 ? GAP : PAPER;
      w = rng.range(0.8, 2.2);
    }
    if (!fits(h.end, h.normal, w, tall || w)) continue;
    stains.add(surfaces.settle(h.end, h.normal), h.normal, cell, w, tall || w, roll, c[0], c[1], c[2]);
    i++;
  }
  stains.mesh.name = 'stains';
  return stains;
}
