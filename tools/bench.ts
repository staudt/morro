import { Texture } from 'three';
import { emptyInput } from '../src/core/input';
import { v3 } from '../src/core/math';
import { BUDGETS } from '../src/data/budgets';
import { SIZES } from '../src/data/enemies';
import { RAID } from '../src/data/raid';
import type { MapName } from '../src/data/maps';
import { gunzipSync, gzipSync } from 'node:zlib';
import { compileNamed, prepare, type Prepared } from '../src/bake/bake';
import { pack, unpack } from '../src/core/pack';
import { buildMapMeshes, dressMap } from '../src/render/mapMesh';
import { Sim, SIM_HZ } from '../src/sim/sim';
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
  const args = process.argv.slice(2);
  const full = args.includes('--full');
  const name = (args.find((arg) => !arg.startsWith('--')) ?? 'rio') as MapName;
  if (args.includes('--transitions')) return transitions(name);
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
  if (full && !spawns.length) throw new Error('Full population needs a map with enemy spawns');
  sim.health.godMode = full;
  for (const times of full ? [1] : CROWDS) {
    // The standard run keeps casualties. --full replenishes them outside the measured step.
    const target = full ? BUDGETS.step.enemies : spawns.length * times;
    let next = 0;
    const replenish = () => {
      let remaining = target - sim.enemies.alive;
      while (remaining > 0) {
        sim.nav.position(sim.rng.int(0, sim.nav.size - 1), at);
        if (sim.enemies.spawn(spawns[next++ % spawns.length], at, 0, { hunting: false, roams: true })) remaining--;
      }
    };
    replenish();
    const ms: number[] = [];
    for (let i = 0; i < WARM + STEPS; i++) {
      if (full) replenish();
      const t = performance.now();
      sim.step(input);
      sim.drain(() => {});
      if (i >= WARM) ms.push(performance.now() - t);
    }
    ms.sort((a, b) => a - b);
    const avg = ms.reduce((a, b) => a + b) / STEPS, p99 = ms[Math.floor(STEPS * 0.99)], { step } = BUDGETS;
    const notes = full || times === CROWDS[CROWDS.length - 1] ? `  avg ${verdict(avg, step.avg)}, p99 ${verdict(p99, step.p99)}` : '';
    console.log(`  ${`${sim.enemies.alive} enemies`.padEnd(14)}avg ${avg.toFixed(2)}  p99 ${p99.toFixed(2)}  worst ${ms[STEPS - 1].toFixed(1)}${notes}`);
  }
}

/** Jump only the raid clock. The same actors keep walking between the sampled windows. */
function transitions(name: MapName) {
  const map = compileNamed(name);
  const sim = new Sim(new CollisionWorld(map.solids), map.entities, 1, map.forest?.undergrowth, map.cableway, map.sea);
  const input = emptyInput(), { clock, nest } = RAID;
  if (sim.raid.state !== 'on') throw new Error('Transitions require a raid map');
  sim.health.godMode = true;
  const sample = (label: string, start: number, seconds: number) => {
    sim.raid.time = start;
    const ms: number[] = [];
    let arrivals = 0, peak = 0;
    for (let i = 0; i < seconds * SIM_HZ; i++) {
      const before = sim.enemies.list.length, t = performance.now();
      sim.step(input);
      sim.drain(() => {});
      const cost = performance.now() - t;
      ms.push(cost);
      if (sim.enemies.list.length > before) {
        arrivals++;
        peak = Math.max(peak, cost);
      }
    }
    ms.sort((a, b) => a - b);
    const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
    const p99 = ms[Math.floor(ms.length * 0.99)];
    console.log(`${label}: ${sim.enemies.alive} alive, avg ${avg.toFixed(2)}, p99 ${p99.toFixed(2)}, worst ${ms.at(-1)!.toFixed(2)} ms, ${arrivals} steps adding enemies (peak ${peak.toFixed(2)} ms)`);
  };
  sample('Warmup', 0, 3);
  sample('Dusk', clock.dusk - 0.5, 7);
  sample('Late dusk', clock.dusk + RAID.sleeper.stagger - 5, 7);
  let index = 0;
  for (const site of map.entities) {
    if (site.type !== 'nest') continue;
    const start = clock.night + nest.delay + index * nest.offset;
    sample('Nest ' + ++index, start, Math.min(16, nest.offset));
  }
  sample('Final call', clock.finalCall - 0.5, 6);
}
