import { describe, expect, test } from 'vitest';
import { copy3, v3, type Vec3 } from '../core/math';
import { laje } from '../data/maps/laje';
import { NAV } from '../data/nav';
import { compileMap } from './compile';
import { boxSolid, type ConvexSolid } from './convex';
import { FlowField, NavGrid, PointFields, type NavLink, type NavStep } from './nav';
import { CollisionWorld, newHit } from './trace';

const { halfWidth, height, step } = NAV.body;
const HALF = v3(halfWidth, height / 2, halfWidth);
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): ConvexSolid =>
  boxSolid(v3(x0, y0, z0), v3(x1, y1, z1));
const grid = (...solids: ConvexSolid[]) => new NavGrid(new CollisionWorld(solids));
const floor = (size = 6) => box(-size, size, -0.5, 0, -size, size);

function fieldTo(nav: NavGrid, goal: Vec3): FlowField {
  const field = new FlowField(nav);
  field.setGoal(goal);
  field.finish();
  return field;
}
const distance = (nav: NavGrid, from: Vec3, to: Vec3) => fieldTo(nav, to).distance(from);

const hit = newHit();
/** Moves a body between two feet positions as far as it gets. Returns true if it got there. */
function slideTo(world: CollisionWorld, at: Vec3, x: number, y: number, z: number): boolean {
  const up = height / 2;
  world.sweep(v3(at.x, at.y + up, at.z), v3(x, y + up, z), HALF, hit);
  at.x = hit.end.x;
  at.y = hit.end.y - up;
  at.z = hit.end.z;
  return !hit.hit;
}

/**
 * Follows a field with a simple version of the enemies' mover: straight on, over steps, along walls. Fails where the
 * directions lead into a wall or off an edge, or a drop or climb is obstructed.
 */
function travel(field: FlowField, from: Vec3) {
  const { world } = field.nav;
  const at = copy3(from), out: NavStep = { dirX: 0, dirZ: 0, link: 'walk', to: v3() };
  const links: NavLink[] = [];
  const stride = 0.05;
  let metres = 0;
  while (field.next(at, out)) {
    if (metres > 200) throw new Error(`lost at ${JSON.stringify(at)}`);
    if (out.link !== links.at(-1)) links.push(out.link);
    if (out.link === 'walk') {
      metres += stride;
      const { y } = at;
      const x = at.x + out.dirX * stride, z = at.z + out.dirZ * stride;
      if (!slideTo(world, at, x, y, z)) {
        slideTo(world, at, at.x, y + step, at.z);
        if (!slideTo(world, at, x, at.y, z)) {
          slideTo(world, at, x, at.y, at.z);
          slideTo(world, at, at.x, at.y, z);
        }
      }
      if (slideTo(world, at, at.x, y - step, at.z)) throw new Error(`walked off an edge at ${JSON.stringify(at)}`);
      continue;
    }
    // Over the edge first, then down; or up first, then over.
    const top = Math.max(at.y, out.to.y) + 0.05;
    const clear = slideTo(world, at, at.x, top, at.z) && slideTo(world, at, out.to.x, top, out.to.z);
    slideTo(world, at, at.x, out.to.y, at.z);
    if (!clear || Math.abs(at.y - out.to.y) > 0.01) throw new Error(`${out.link} obstructed at ${JSON.stringify(at)}`);
  }
  return { at, links, metres };
}

test('the way between overlapping floors is the stairs, not the slab', () => {
  // An upper floor over half the room, with stairs along the wall at its far end.
  const treads = Array.from({ length: 12 }, (_, i) => box(-6, -4, 0, (i + 1) / 4, i / 4, (i + 1) / 4));
  const nav = grid(floor(), box(-6, 6, 2.75, 3, 3, 6), ...treads);
  const below = v3(5, 0, 5), above = v3(5, 3, 5);
  const up = fieldTo(nav, above);
  expect(up.distance(below)).toBeGreaterThan(18);
  expect(travel(up, below)).toMatchObject({ links: ['walk'], at: { y: expect.closeTo(3, 1) } });
  // Going down, the edge is a shortcut.
  expect(travel(fieldTo(nav, below), above).links).toContain('drop');
});

test('drops are one way and not higher than allowed', () => {
  const { max } = NAV.drop;
  // The roof is the larger floor, so it is on the grid although nothing leads up.
  const roof = (h: number) => grid(floor(), box(-2, 6, 0, h, -6, 6));
  const low = v3(-4, 0, 0), high = (h: number) => v3(3, h, 0);
  expect(travel(fieldTo(roof(max), low), high(max)).links).toEqual(['walk', 'drop', 'walk']);
  expect(distance(roof(max), low, high(max))).toBe(Infinity);
  expect(roof(max + 0.25).nodeAt(low)).toBe(-1);
});

test('climbs a ledge up to the limit, but not a higher one', () => {
  const ledge = (h: number) => grid(floor(), box(1, 6, 0, h, -6, 6));
  const top = NAV.climb.max;
  expect(travel(fieldTo(ledge(top), v3(3, top, 0)), v3(-3, 0, 0))).toMatchObject({ links: ['walk', 'climb', 'walk'], at: { y: expect.closeTo(top, 1) } });
  const nav = ledge(top + 0.25);
  const n = nav.nodeAt(v3(3, top + 0.25, 0));
  expect(n < 0 || nav.position(n, v3()).y < 0.1).toBe(true);
  // A ceiling too low to stand on the ledge.
  expect(grid(floor(), box(0, 6, 0, 1, -6, 6), box(0, 6, 2.5, 3, -6, 6)).nodeAt(v3(3, 1, 0))).toBe(-1);
});

test('a thin fence and a gap too narrow are walls', () => {
  const nav = grid(floor(), box(0, 0.05, 0, 3, -6, 1), box(0, 0.05, 0, 3, 1.5, 6));
  // Two separate halves: only the one kept as the main floor is on the grid.
  const left = nav.nodeAt(v3(-3, 0, 0)), right = nav.nodeAt(v3(3, 0, 0));
  expect(left < 0 || right < 0).toBe(true);
  const door = grid(floor(), box(0, 0.05, 0, 3, -6, 1), box(0, 0.05, 0, 3, 2.25, 6));
  expect(distance(door, v3(-3, 0, -3), v3(3, 0, -3))).toBeGreaterThan(9);
});

test('open floor is crossed in a straight line', () => {
  const nav = grid(floor(12));
  const from = v3(-9.9, 0, -4.1), to = v3(10, 0, 3);
  const { metres, at } = travel(fieldTo(nav, to), from);
  expect(Math.hypot(at.x - to.x, at.z - to.z)).toBeLessThan(0.5);
  expect(metres).toBeLessThan(Math.hypot(to.x - from.x, to.z - from.z) * 1.02);
});

test('the old field serves until the new one is complete, and an update does bounded work', () => {
  const nav = grid(floor(20));
  const field = new FlowField(nav);
  const a = v3(-15, 0, 0), b = v3(15, 0, 0);
  field.setGoal(a);
  expect(field.ready).toBe(false);
  expect(field.distance(b)).toBe(Infinity);
  field.finish();
  expect(field.ready).toBe(true);
  field.setGoal(b);
  let updates = 0;
  for (; field.pending; updates++) {
    expect(field.distance(b)).toBeCloseTo(30, 0);
    field.update();
  }
  expect(field.distance(b)).toBe(0);
  expect(updates).toBe(Math.ceil(nav.size / NAV.field.nodesPerUpdate));
});

test('point fields: shared by goal, stand in for a moving goal, and never thrash', () => {
  const nav = grid(floor(20));
  const fields = new PointFields(nav);
  const goal = (i: number) => v3(i * 5 - 15, 0, 0);
  const first = fields.get(goal(0), 0);
  expect(first.ready).toBe(false);
  while (!first.ready) fields.update();
  expect(fields.get(goal(0), 0)).toBe(first);
  // The goal moves on by a node: the old field helps out until the new one is done.
  const moved = v3(goal(0).x + NAV.cell, 0, 0);
  expect(fields.get(moved, 0.1)).toBe(first);
  for (let i = 0; i < 20; i++) fields.update();
  expect(fields.get(moved, 0.1)).not.toBe(first);
  // More goals than slots at once: those that got one keep it.
  for (let i = 1; i < NAV.points.count - 1; i++) fields.get(goal(i), 0.2);
  fields.get(goal(0), 0.2);
  expect(fields.get(v3(0, 0, 15), 0.2).ready).toBe(false);
  expect(fields.get(goal(0), 0.2)).toBe(first);
  // Off the grid is an answer, not a wait.
  expect(fields.get(v3(500, 0, 0), 0.2).ready).toBe(true);
});

describe('Laje', () => {
  const world = new CollisionWorld(compileMap(laje).solids);
  const nav = new NavGrid(world);
  const places: Record<string, Vec3> = {
    start: v3(-27, 0, 19.5), yard: v3(-10, 0, 7.5), 'ground floor': v3(4.25, 0, 12), 'first floor': v3(2.75, 3, 6),
    roof: v3(4, 6, 11), terrace: v3(0, 4, -16), alley: v3(-2.625, 0, -3), 'back court': v3(14, 0, 14),
  };

  test.each(Object.keys(places))('%s can be walked to from everywhere', (name) => {
    const field = fieldTo(nav, places[name]);
    for (const [other, from] of Object.entries(places)) {
      if (other === name) continue;
      const length = field.distance(from);
      const { at, metres } = travel(field, from);
      expect(Math.hypot(at.x - places[name].x, at.z - places[name].z)).toBeLessThan(0.5);
      expect(at.y).toBeCloseTo(places[name].y, 1);
      expect(metres).toBeLessThan(length + 1);
    }
  });

  test('no walk link passes through anything too high to step over', () => {
    const a = v3(), b = v3(), blocked: string[] = [];
    const legless = v3(halfWidth, (height - step) / 2, halfWidth);
    nav.link.forEach((to, l) => {
      if (to < 0 || nav.kind[l] !== 0) return;
      nav.position(l >> 3, a);
      nav.position(to, b);
      a.y += step + legless.y;
      b.y += step + legless.y;
      if (world.sweep(a, b, legless, hit).hit) blocked.push(JSON.stringify([a, b]));
    });
    expect(blocked).toEqual([]);
  });

  test.each<[string, Vec3, (p: Vec3) => boolean]>([
    ['against the house wall, outside', v3(-1.36, 0, 4), (p) => p.x < -1 && p.y < 0.1],
    ['against the same wall, inside', v3(-0.39, 0, 6), (p) => p.x > -0.75 && p.y < 0.1],
    ['jumping on the first floor', v3(2.75, 3.9, 6), (p) => Math.abs(p.y - 3) < 0.1],
    ['jumping under the first floor', v3(2.75, 0.9, 6), (p) => p.y < 0.1],
    ['falling beside the house', v3(0.2, 2.4, 2.2), (p) => p.y < 0.1],
    ['halfway up the indoor stairs', v3(8.1, 1.5, 6.4), (p) => Math.abs(p.y - 1.5) < 0.6 && p.z > 5 && p.z < 7.5],
    ['on the edge of a mantle ledge', v3(-19.1, 1, -0.75), (p) => p.y > 0.7],
    ['on the kiosk, out of reach', v3(15.25, 2.75, -3.5), (p) => p.y < 0.1 && Math.hypot(p.x - 15.25, p.z + 3.5) < 3],
  ])('finds the node of a body %s', (_, feet, sensible) => {
    const node = nav.nodeAt(feet);
    expect(node).toBeGreaterThanOrEqual(0);
    const p = nav.position(node, v3());
    expect(sensible(p), JSON.stringify(p)).toBe(true);
  });
});

test('a room under a tower is still a room, and the top of an invisible wall is no floor', () => {
  const tower = box(-4, 4, 3, 60, -4, 4), edge: ConvexSolid = { ...box(6, 60, -0.5, 40, -60, 60), blocksShots: false };
  edge.faces.forEach((f) => { f.tex = ''; });
  const nav = grid(floor(), tower, edge), at = nav.nodeAt(v3());
  expect(at).toBeGreaterThanOrEqual(0);
  expect(nav.position(at, v3())).toMatchObject({ x: 0, z: 0 });
  for (let n = 0; n < nav.size; n++) expect(nav.position(n, v3()).y).toBeLessThan(1);
});
