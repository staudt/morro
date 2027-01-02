import { v3, type Vec3 } from '../src/core/math';
import { CONTAINERS, LOOT, type LootId } from '../src/data/loot';
import { rio } from '../src/data/maps/rio';
import { MOVEMENT } from '../src/data/movement';
import { NAV } from '../src/data/nav';
import { RAID } from '../src/data/raid';
import { wadePace, wading } from '../src/sim/water';
import { compileMap } from '../src/world/compile';
import type { MapEntity } from '../src/world/mapFormat';
import { NavGrid } from '../src/world/nav';
import { CollisionWorld, newHit, TRACE_EPSILON } from '../src/world/trace';

type Container = Extract<MapEntity, { type: 'container' }>;
type Exit = Extract<MapEntity, { type: 'extraction' }>;

interface LootStop {
  container: Container;
  value: number;
  nodes: number[];
}

interface ExitField {
  exit: Exit;
  field: RouteField;
}

interface RouteField {
  distance: Float64Array;
  /** Equivalent distance on dry ground at the same pace. */
  travel: Float64Array;
}

/** A report filter in reais. Excludes the lowest-value tables, including fridges. */
const usefulValue = 50;
/** The walk entry of NavGrid.kind. Walk edges are symmetric and carry distance without a movement penalty. */
const walkLink = 0;
const units = NAV.field.unitsPerMetre;

function expectedValue({ kind }: Container): number {
  const { finds, odds } = CONTAINERS[kind];
  let weight = 0, value = 0;
  for (const [id, chance] of Object.entries(odds) as [LootId, number][]) {
    weight += chance;
    value += chance * LOOT[id].value;
  }
  return (value / weight) * ((finds[0] + finds[1]) / 2);
}

/** A distance field from one or more nodes. Nav costs are integers bounded by maxCost, so buckets can be reused. */
function walkDistances(nav: NavGrid, sources: number[], pace: Float64Array): RouteField {
  const distance = new Float64Array(nav.size).fill(Infinity);
  const travel = new Float64Array(nav.size);
  const slots = Array.from({ length: nav.maxCost + 1 }, () => [] as number[]);
  const linksPerNode = nav.link.length / nav.size;
  for (const node of sources) {
    distance[node] = 0;
    slots[0].push(node);
  }
  let pending = sources.length;
  for (let cost = 0; pending > 0; cost++) {
    const slot = slots[cost % slots.length];
    while (slot.length) {
      const node = slot.pop()!;
      pending--;
      if (distance[node] !== cost) continue;
      const first = node * linksPerNode;
      for (let link = first; link < first + linksPerNode; link++) {
        const next = nav.link[link];
        if (next < 0 || nav.kind[link] !== walkLink) continue;
        const nextCost = cost + nav.cost[link];
        if (nextCost >= distance[next]) continue;
        distance[next] = nextCost;
        travel[next] = travel[node] + nav.cost[link] * (1 / pace[node] + 1 / pace[next]) / 2;
        slots[nextCost % slots.length].push(next);
        pending++;
      }
    }
  }
  return { distance, travel };
}

function lootStops(containers: Container[], positions: Vec3[], world: CollisionWorld): LootStop[] {
  const hit = newHit();
  const eye = v3(), point = v3();
  return containers.map((container) => {
    const [x, y, z] = container.at;
    const yaw = (container.yaw ?? 0) * Math.PI / 180;
    const frontX = Math.sin(yaw), frontZ = Math.cos(yaw);
    const { size, depth } = CONTAINERS[container.kind];
    const front = depth / 2 + 2 * TRACE_EPSILON;
    point.x = x - frontX * front;
    point.y = y + size / 2;
    point.z = z - frontZ * front;
    const nodes: number[] = [];
    for (const [node, feet] of positions.entries()) {
      const dx = x - feet.x, dz = z - feet.z;
      if (Math.abs(feet.y - y) > RAID.search.height || dx * dx + dz * dz > RAID.search.reach ** 2) continue;
      // Match the raid's front-side test and check sight to the container face in static geometry.
      if (dx * frontX + dz * frontZ < front) continue;
      eye.x = feet.x;
      eye.y = feet.y + MOVEMENT.eye.stand;
      eye.z = feet.z;
      if (!world.ray(eye, point, hit).hit) nodes.push(node);
    }
    return { container, value: expectedValue(container), nodes };
  });
}

/** From this many metres to the middle of a boat it is a step or a jump on board. */
const REACH = 4.3;

function exitNodes({ at: [x, y, z], size: [w, h, d], boat, train }: Exit, positions: Vec3[]): number[] {
  const nodes: number[] = [];
  for (const [node, p] of positions.entries()) {
    if (Math.abs(p.x - x) >= w / 2 || Math.abs(p.z - z) >= d / 2 || p.y <= y - 0.5 || p.y >= y + h) continue;
    // The call volume can include ground farther from the vehicle than boarding allows.
    if (boat && Math.hypot(p.x - boat[0], p.z - boat[2]) > REACH) continue;
    if (train && Math.abs(p.x - train[0]) > RAID.train.door) continue;
    nodes.push(node);
  }
  return nodes;
}

function nearestExit(node: number, fields: ExitField[]) {
  let result: { name: string; cost: number; travel: number } | undefined;
  for (const { exit, field } of fields) {
    const cost = field.distance[node];
    if (Number.isFinite(cost) && (result === undefined || cost < result.cost)) result = { name: exit.name, cost, travel: field.travel[node] };
  }
  return result;
}

function route(startNode: number, field: RouteField, loot: LootStop[], exits: ExitField[]) {
  let best: { stop: LootStop; first: number; second: number; exit: string; travel: number } | undefined;
  for (const stop of loot) for (const node of stop.nodes) {
    const first = field.distance[node];
    if (!Number.isFinite(first) || (best && first > best.first)) continue;
    const exit = nearestExit(node, exits);
    if (exit && (!best || first < best.first || exit.cost < best.second)) {
      best = { stop, first, second: exit.cost, exit: exit.name, travel: field.travel[node] + exit.travel };
    }
  }
  if (!best) return 'No reachable loot and exit pair';

  const { stop: { container, value }, first, second, exit, travel } = best;
  const { time } = CONTAINERS[container.kind];
  const direct = nearestExit(startNode, exits);
  const m = (cost: number) => (cost / units).toFixed(1);
  const walk = travel / units / MOVEMENT.speed.walk, sprint = travel / units / MOVEMENT.speed.sprint;
  const total = (seconds: number) => (seconds + time + RAID.exit.time).toFixed(1);
  return [
    `${container.kind} (${container.at.join(', ')}, ~R$${Math.round(value)})`, m(first), exit, m(second),
    sprint.toFixed(1), time.toFixed(1), total(walk), total(sprint), direct ? `${direct.name}, ${m(direct.cost)}` : 'unreachable',
  ].join(' | ');
}

/** `node tools/raidRoutes.mjs` measures routes from current Rio geometry without running a raid. */
export function run() {
  const map = compileMap(rio);
  if (map.errors.length) throw new Error(`Map Rio: ${map.errors.join('; ')}`);
  const world = new CollisionWorld(map.solids);
  const { halfWidth, standHeight: height } = MOVEMENT.hull;
  const nav = new NavGrid(world, { halfWidth, height }, false);
  const positions = Array.from({ length: nav.size }, (_, node) => nav.position(node, v3()));
  const pace = Float64Array.from(positions, (p) => wadePace(wading(map.sea, p)));
  const loot = lootStops(map.entities.filter((e) => e.type === 'container'), positions, world);
  const exits = map.entities.filter((e) => e.type === 'extraction').map((exit) => ({
    exit, field: walkDistances(nav, exitNodes(exit, positions), pace),
  }));
  const starts = map.entities.filter((e) => e.type === 'player_start').map(({ at }, i) => {
    const node = nav.nodeAt(v3(...at));
    if (node < 0) throw new Error(`Rio start ${i + 1} has no navigation node`);
    return { at, node, field: walkDistances(nav, [node], pace) };
  });

  console.log(`Rio route baseline. Nearest searchable container with expected finds worth at least R$${usefulValue} and an onward exit.`);
  console.log(`Walk links at ${NAV.cell} m resolution. Totals cover travel with the sim's depth modifier, search and ${RAID.exit.time} s waiting for the vehicle at the boarding point.`);
  console.log('Estimates omit acceleration, inventory, fighting and enemy pressure. Expected value excludes supplies.');
  const persistent = exits.filter(({ exit }) => !exit.boat);
  const landings = exits.filter(({ exit }) => exit.boat);
  console.log('\nDirect walk to each boarding point in metres. Metro and one beach landing are active per raid.');
  const stops = [...persistent, ...landings];
  console.log(`Start | ${stops.map(({ exit }) => exit.name).join(' | ')}`);
  for (const [i, { node }] of starts.entries()) {
    const distances = stops.map(({ field }) => Number.isFinite(field.distance[node]) ? (field.distance[node] / units).toFixed(1) : 'unreachable');
    console.log(`?start=${i + 1} | ${distances.join(' | ')}`);
  }

  const columns = 'Route | Container (x, y, z, expected value) | To loot (m) | Exit | From loot (m) | Sprint travel (s) | Search (s) | Walk to board (s) | Sprint to board (s) | Direct exit (m)';
  const useful = loot.filter((stop) => stop.value >= usefulValue);
  for (const landing of landings) {
    const active = [...persistent, landing];
    console.log(`\n${landing.exit.name} active`);
    console.log(columns);
    for (const [i, { at, node, field }] of starts.entries()) {
      console.log(`?start=${i + 1} (${at.join(', ')}) | ${route(node, field, useful, active)}`);
    }
  }

  // The site bounds here pick authored targets from each named area. Default routes use every container on the map.
  const examples: { name: string; start: number; loot: LootStop[]; exit: string }[] = [
    { name: 'Bank vault', start: 9, loot: loot.filter(({ container: { kind, at: [x, , z] } }) => kind === 'vault' && x > 12 && x < 30 && z > 102 && z < 118), exit: 'Metro' },
    { name: 'Promenade kiosk', start: 7, loot: useful.filter(({ container: { kind, at: [x, , z] } }) => kind === 'till' && x > 30 && x < 45 && z === 166), exit: 'Pier' },
    { name: 'Fort safe', start: 1, loot: loot.filter(({ container: { kind, at: [x] } }) => kind === 'safe' && x < -250), exit: 'West beach' },
    { name: 'Harbour cargo', start: 4, loot: loot.filter(({ container: { kind, at: [x, , z] } }) => kind === 'cargo' && x > 175 && z > 150), exit: 'Harbour quay' },
    { name: 'Checkpoint cargo', start: 8, loot: loot.filter(({ container: { kind, at: [x, , z] } }) => kind === 'cargo' && x > -8 && x < 10 && z > 63 && z < 80), exit: 'Metro' },
  ];
  console.log('\nNamed routes when their destination is active');
  console.log(columns);
  for (const example of examples) {
    const { node, field } = starts[example.start - 1];
    const result = route(node, field, example.loot, exits.filter(({ exit }) => exit.name === example.exit));
    console.log(`${example.name} (?start=${example.start}) | ${result}`);
  }
}
