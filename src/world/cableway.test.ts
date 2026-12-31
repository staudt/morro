import { describe, expect, test } from 'vitest';
import { v3 } from '../core/math';
import { Rng } from '../core/rng';
import { CABIN, cabinBlocks, CABLEWAY as C, PAINTS, STATION, wheelBlocks } from '../data/cableway';
import { MAPS } from '../data/maps';
import { rideTime, travelled } from './cableway';
import { compileMap, type CompiledMap } from './compile';
import type { Block, CablewayDef } from './mapFormat';
import { reach } from './scatter';
import { CollisionWorld } from './trace';

const box = (x: number, y: number, z: number, w: number, h: number, d: number): Block => ({ shape: 'box', at: [x, y, z], size: [w, h, d], tex: 'favela_brick' });
const FLOOR = box(0, -1, 0, 400, 1, 400);
const line = (a: [number, number], b: [number, number], deck = 3): CablewayDef => ({ stations: [{ at: [a[0], 0, a[1]], deck }, { at: [b[0], 0, b[1]], deck }] });

/** Where a cabin on its way would touch something. */
function bumps(map: CompiledMap): string[] {
  const world = new CollisionWorld(map.solids), route = map.cableway!, out: string[] = [], at = v3(), tiny = v3(0.01, 0.01, 0.01), p = v3();
  for (const track of [1, -1] as const) {
    const { solids } = compileMap({ blocks: [{ shape: 'prefab', name: 'c', at: [0, 0, 0], yaw: (route.yaw * 180) / Math.PI }], prefabs: { c: cabinBlocks(track, PAINTS[0]) }, entities: [] });
    const corners = new Map(solids.filter((s) => s.collide !== false).flatMap((s) => s.faces.flatMap((f) => f.points)).map((c) => [`${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)}`, c]));
    for (let d = 0; d <= route.length; d += 0.5) {
      route.floor(d, track, at);
      for (const c of corners.values()) {
        p.x = at.x + c.x;
        p.y = at.y + c.y;
        p.z = at.z + c.z;
        if (world.overlaps(p, tiny)) out.push(`track ${track} at ${d}`);
      }
      // Out on the line there is room for somebody hanging out of it.
      const middle = v3(at.x, at.y + CABIN.height / 2, at.z), room = v3(C.track - 1, CABIN.height / 2, C.track - 1);
      if (d > 8 && d < route.length - 8 && route.pylons.every((y) => Math.abs(y.at - d) > 4) && world.overlaps(middle, room)) out.push(`beside track ${track} at ${d}`);
    }
  }
  return [...new Set(out)];
}

describe('the cable car of Morro do Sereno', () => {
  const map = compileMap(MAPS.sereno), route = map.cableway!;

  test('passes over everything', () => {
    expect(map.errors).toEqual([]);
    expect(bumps(map)).toEqual([]);
  });

  test('no tree reaches into its way', () => {
    const inTheWay = map.forest!.plants.filter((p) => {
      const [a] = route.def.stations, x = p.pos.x - a.at[0], z = p.pos.z - a.at[2];
      const at = x * route.dirX + z * route.dirZ, side = Math.abs(z * route.dirX - x * route.dirZ), { wide, tall } = reach(p.kind, p.scale);
      return at > 0 && at < route.length && side < C.track + CABIN.x + wide && p.pos.y + tall > route.cable(at) - C.hang;
    });
    expect(inTheWay).toEqual([]);
  });
});

test('its parts compile', () => {
  for (const blocks of [cabinBlocks(1, PAINTS[0]), cabinBlocks(-1, PAINTS[1]), wheelBlocks()]) expect(compileMap({ blocks, entities: [] }).errors).toEqual([]);
});

test('finds its way wherever the stations are put', () => {
  const rng = new Rng(5);
  for (let i = 0; i < 6; i++) {
    const turn = rng.range(0, Math.PI * 2), far = rng.range(60, 110), a: [number, number] = [Math.cos(turn) * far, Math.sin(turn) * far], b: [number, number] = [-a[0], -a[1]];
    const houses: Block[] = [];
    for (let x = -120; x <= 120; x += 14) {
      for (let z = -120; z <= 120; z += 14) if ([a, b].every(([p, q]) => Math.hypot(x - p, z - q) > 42)) houses.push(box(x, 0, z, 8, rng.range(3, 16), 9));
    }
    const map = compileMap({ blocks: [FLOOR, ...houses], entities: [], cableway: line(a, b) });
    expect(map.errors).toEqual([]);
    expect(bumps(map)).toEqual([]);
    expect(map.cableway!.steepest().slope).toBeLessThanOrEqual(C.steepest);
  }
});

test('says what is wrong with a place', () => {
  const errors = (...blocks: Block[]) => compileMap({ blocks: [FLOOR, ...blocks], entities: [], cableway: line([0, 60], [0, -60]) }).errors.join();
  expect(errors()).toBe('');
  expect(errors(box(0, 0, 45, 10, 30, 6))).toContain('too steep');
  expect(errors(box(4, 0, 62, 2, 5, 2))).toContain('station 0 is built into something');
  expect(errors({ ...box(0, 0, 0, 40, 60, 2), tex: '', blocksShots: false })).toContain('invisible wall');
  const hole = compileMap({ blocks: [box(0, -1, 0, 400, 1, 100 + STATION.back)], entities: [], cableway: line([0, 60], [0, -40]) }).errors.join();
  expect(hole).toContain('station 0 stands over a hole');
});

test('a trip starts and ends gently', () => {
  for (const length of [30, 250]) {
    const all = rideTime(length);
    expect(travelled(length, all)).toBeCloseTo(length);
    let last = 0, speed = 0;
    for (let t = 0.05; t <= all; t += 0.05) {
      const now = travelled(length, t), v = (now - last) / 0.05;
      expect(v).toBeLessThanOrEqual(C.speed + 1e-6);
      expect(Math.abs(v - speed)).toBeLessThan(C.accel * 0.05 + 1e-6);
      [last, speed] = [now, v];
    }
  }
});
