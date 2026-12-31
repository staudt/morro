import { Texture } from 'three';
import { emptyInput } from '../src/core/input';
import { v3 } from '../src/core/math';
import { BUDGETS } from '../src/data/budgets';
import { SIZES } from '../src/data/enemies';
import type { MapName } from '../src/data/maps';
import { gunzipSync, gzipSync } from 'node:zlib';
import { compileNamed, prepare, type Prepared } from '../src/bake/bake';
import { pack, unpack } from '../src/core/pack';
import { buildMapMeshes, dressMap } from '../src/render/mapMesh';
import { Sim } from '../src/sim/sim';
import { NavGrid } from '../src/world/nav';
import { CollisionWorld } from '../src/world/trace';

/** Steps to warm up and to measure. */
const WARM = 200, STEPS = 700;
/** How many times today's number of enemies. */
const CROWDS = [1, 2, 4];

const verdict = (value: number, budget: number) => (value <= budget ? 'ok' : `OVER, budget ${budget}`);

/** What opening the map and simulating it costs, without a browser. */
export function run() {
  const picture = () => new Texture();
  let total = 0;
  const timed = <T>(name: string, f: () => T): T => {
    const t = performance.now(), out = f(), ms = performance.now() - t;
    total += ms;
    console.log(`  ${name.padEnd(22)}${ms.toFixed(0).padStart(6)} ms`);
    return out;
  };
  // The map that grows is the one to watch. `npm run bench sereno` measures the old one.
  const name = (process.argv[2] ?? 'rio') as MapName;
  const file = gzipSync(pack(prepare(compileNamed(name))));
  console.log(`Opening ${name}, prepared: ${Math.round(file.length / 1024)} KB`);
  const map = timed('compile', () => compileNamed(name));
  const world = timed('collision', () => new CollisionWorld(map.solids));
  const ready = timed('unpacking', () => {
    const { buffer, byteOffset, length } = gunzipSync(file);
    return unpack<Prepared>(buffer.slice(byteOffset, byteOffset + length) as ArrayBuffer);
  });
  timed('navigation', () => [new NavGrid(world, undefined, undefined, ready.man), new NavGrid(world, SIZES.giant, SIZES.giant.climbs, ready.giant)]);
  timed('meshes', () => dressMap(ready.shape, picture));
  console.log(`  ${'together'.padEnd(22)}${total.toFixed(0).padStart(6)} ms  ${verdict(total, BUDGETS.open)}`);
  console.log('Working out what is prepared');
  timed('navigation', () => new NavGrid(world));
  timed('navigation, giants', () => new NavGrid(world, SIZES.giant, SIZES.giant.climbs));
  timed('meshes', () => buildMapMeshes(map.solids, picture));

  const sim = new Sim(world, map.entities, 1, map.forest?.undergrowth, map.cableway, map.sea);
  const spawns = map.entities.flatMap((e) => (e.type === 'enemy_spawn' ? [e.enemy] : []));
  const input = emptyInput(), at = v3();
  console.log('\nOne sim step, the player standing at the first start');
  for (const times of CROWDS) {
    // The same mix as on the map, spread over all of it.
    for (let i = 0; sim.enemies.alive < spawns.length * times; i++) {
      sim.nav.position(sim.rng.int(0, sim.nav.size - 1), at);
      sim.enemies.spawn(spawns[i % spawns.length], at, 0, { hunting: false, roams: true });
    }
    const ms: number[] = [];
    for (let i = 0; i < WARM + STEPS; i++) {
      const t = performance.now();
      sim.step(input);
      sim.drain(() => {});
      if (i >= WARM) ms.push(performance.now() - t);
    }
    ms.sort((a, b) => a - b);
    const avg = ms.reduce((a, b) => a + b) / STEPS, p99 = ms[Math.floor(STEPS * 0.99)], { step } = BUDGETS;
    const notes = times === CROWDS[CROWDS.length - 1] ? `  avg ${verdict(avg, step.avg)}, p99 ${verdict(p99, step.p99)}` : '';
    console.log(`  ${`${sim.enemies.alive} enemies`.padEnd(14)}avg ${avg.toFixed(2)}  p99 ${p99.toFixed(2)}  worst ${ms[STEPS - 1].toFixed(1)}${notes}`);
  }
}
