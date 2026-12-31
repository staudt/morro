import { clamp, type Vec3 } from '../core/math';
import { CABIN, CABLEWAY as C, PYLON_LAMP, pylonBlocks, STATION, stationBlocks, stationLights, type LightSpec } from '../data/cableway';
import type { ConvexSolid } from './convex';
import type { Block, CablewayDef, ForestDef, MapEntity, V3 } from './mapFormat';
import type { Ground } from './terrain';

/** Metres between two entries of the table of heights. */
const STEP = 0.5;
/** The cable stays level this far out of a station, so that cabins leave the platform before they rise. */
const LEVEL = 4;
/** Farthest from the middle of the line that anything belonging to a cabin gets. */
const REACH = C.track + CABIN.x + C.beside;

/** Pylons to try beyond the usual number. */
const MORE = 3;

interface Spot { foot: Vec3; roomy: boolean }
interface Pylon { at: number; foot: Vec3 }

/** The line two cabins run on, as laid over a map. Distances count from the first station's stop to the second's. */
export class Route {
  readonly length: number;
  /** Direction from the first station to the second, and its yaw. */
  readonly dirX: number;
  readonly dirZ: number;
  readonly yaw: number;
  /** Height of the cables every STEP metres. */
  private heights = new Float64Array(0);
  /** Distances of the pylons. */
  pylons: readonly Pylon[] = [];

  constructor(readonly def: CablewayDef) {
    const [a, b] = def.stations;
    const dx = b.at[0] - a.at[0], dz = b.at[2] - a.at[2];
    this.length = Math.hypot(dx, dz);
    this.dirX = dx / this.length;
    this.dirZ = dz / this.length;
    this.yaw = Math.atan2(-this.dirX, -this.dirZ);
  }

  /** The point `side` metres to the right of the line. */
  x(at: number, side = 0) { return this.def.stations[0].at[0] + this.dirX * at - this.dirZ * side; }
  z(at: number, side = 0) { return this.def.stations[0].at[2] + this.dirZ * at + this.dirX * side; }

  /** Height of the cable. */
  cable(at: number): number {
    const t = clamp(at / STEP, 0, this.heights.length - 1.000001), i = Math.floor(t);
    return this.heights[i] + (this.heights[i + 1] - this.heights[i]) * (t - i);
  }

  /** Where a cabin's floor is. `track`: 1 is the one on the right, seen from the first station, -1 the other. */
  floor(at: number, track: 1 | -1, out: Vec3): Vec3 {
    out.x = this.x(at, track * C.track);
    out.y = this.cable(at) - C.hang;
    out.z = this.z(at, track * C.track);
    return out;
  }

  /**
   * Hangs the cable from the stations and these pylons, as low as `need` (least cable height every STEP metres) allows.
   */
  hang(pylons: readonly Pylon[], need: Float64Array) {
    this.pylons = pylons;
    const [a, b] = this.def.stations.map((s) => s.at[1] + s.deck + C.hang), L = this.length;
    const at = [LEVEL, ...this.pylons.map((p) => p.at), L - LEVEL], last = at.length - 1;
    const top = at.map((d, i) => (i === 0 ? a : i === last ? b : Math.max(need[Math.round(d / STEP)], pylons[i - 1].foot.y + C.clearance + C.hang)));
    const sag = (i: number) => (at[i + 1] - at[i]) * C.sag;
    const between = (i: number, d: number) => {
      const t = (d - at[i]) / (at[i + 1] - at[i]);
      return top[i] + (top[i + 1] - top[i]) * t - 4 * sag(i) * t * (1 - t);
    };
    // Where it is too low, raise the pylons on either side by just enough. A few rounds settle it.
    for (let round = 0; round < 40; round++) {
      let short = 0;
      for (let i = 0; i < last; i++) {
        for (let k = Math.ceil(at[i] / STEP); k * STEP <= at[i + 1]; k++) {
          const lack = need[k] - between(i, k * STEP);
          if (lack <= 1e-3) continue;
          const t = (k * STEP - at[i]) / (at[i + 1] - at[i]);
          // Stations can't be raised.
          if (i === 0 && i + 1 === last) continue;
          short++;
          if (i === 0) top[1] += lack / Math.max(t, 0.05);
          else if (i + 1 === last) top[i] += lack / Math.max(1 - t, 0.05);
          else {
            top[i] += lack * (t < 0.5 ? 1 : (1 - t) / t);
            top[i + 1] += lack * (t < 0.5 ? t / (1 - t) : 1);
          }
        }
      }
      if (!short) break;
    }
    const n = Math.ceil(L / STEP) + 2, raw = new Float64Array(n);
    for (let k = 0, i = 0; k < n; k++) {
      const d = k * STEP;
      while (i + 1 < last && d > at[i + 1]) i++;
      raw[k] = d <= LEVEL ? a : d >= L - LEVEL ? b : between(i, d);
    }
    // Rounded bends. Less near the ends, so the stations' part stays level.
    this.heights = raw.map((_, k) => {
      const d = k * STEP, half = Math.round(Math.min(C.bend, Math.max(0, d - LEVEL / 2), Math.max(0, L - LEVEL / 2 - d)) / STEP);
      let sum = 0, weight = 0;
      for (let j = -half; j <= half; j++) {
        const w = half + 1 - Math.abs(j);
        sum += raw[clamp(k + j, 0, n - 1)] * w;
        weight += w;
      }
      return sum / weight;
    });
  }

  /** The steepest part of the cable, metres per metre, and where it is. */
  steepest(): { slope: number; at: number } {
    let slope = 0, at = 0;
    for (let k = 0; k + 1 < this.heights.length; k++) {
      const s = Math.abs(this.heights[k + 1] - this.heights[k]) / STEP;
      if (s > slope) [slope, at] = [s, k * STEP];
    }
    return { slope, at };
  }

  /** Most room for a plant at a spot, as a height above sea level. Infinity away from the line. `wide`: radius of its crown. */
  headroom(x: number, z: number, wide: number): number {
    const [a] = this.def.stations, ox = x - a.at[0], oz = z - a.at[2];
    const at = ox * this.dirX + oz * this.dirZ, side = Math.abs(oz * this.dirX - ox * this.dirZ);
    // The stations' roofs reach out behind their stops.
    const behind = STATION.back + a.deck;
    if (side > Math.max(REACH, STATION.wide) + wide || at < -behind || at > this.length + behind) return Infinity;
    return this.cable(at) - C.hang - CABIN.height * 0.2;
  }
}

/** Something solid as seen along the line. */
interface Lump { from: number; to: number; left: number; right: number; top: number; solid: ConvexSolid }

const inside = (s: ConvexSolid, x: number, y: number, z: number) => s.faces.every(({ points }) => {
  // Newell's method, as everywhere.
  let nx = 0, ny = 0, nz = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    nx += (p.y - q.y) * (p.z + q.z);
    ny += (p.z - q.z) * (p.x + q.x);
    nz += (p.x - q.x) * (p.y + q.y);
  });
  const p = points[0];
  return nx * (x - p.x) + ny * (y - p.y) + nz * (z - p.z) <= 1e-9;
});

export interface CablewayParts {
  route: Route;
  /** To be placed as given: position, yaw in degrees and the blocks in their own space. */
  parts: { at: V3; yaw: number; blocks: Block[]; name: string }[];
  lights: MapEntity[];
}

/** A forest with level open ground around the stations that stand in it. */
export function withClearings(forest: ForestDef, def: CablewayDef): ForestDef {
  const route = new Route(def), { x: [x0, x1], z: [z0, z1] } = forest;
  const more = def.stations.map(({ at }, i): ForestDef['clearings'][number] => {
    // Around the middle of the whole building, which reaches farther to the back.
    const back = i ? route.length + STATION.back / 2 : -STATION.back / 2;
    return [route.x(back), route.z(back), C.clearing, at[1]];
  });
  return { ...forest, clearings: [...forest.clearings, ...more.filter(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1)] };
}

/** Lays a cable car over a map: over everything built so far, and over the ground of its forest. Problems go to `errors`. */
export function layCableway(def: CablewayDef, solids: readonly ConvexSolid[], entities: readonly MapEntity[], ground: Ground | undefined, errors: string[]): CablewayParts | null {
  const fail = (msg: string) => { errors.push(`cableway: ${msg}`); };
  for (const [i, s] of def.stations.entries()) if (!(s.deck > 0) || Math.abs(s.deck * 4 - Math.round(s.deck * 4)) > 1e-6) return fail(`station ${i}: deck must be a positive multiple of 0.25`), null;
  const route = new Route(def), L = route.length;
  if (L < 2 * (LEVEL + STATION.back)) return fail('the stations are too close to each other'), null;

  const [{ at: [ox, , oz] }] = def.stations;
  const lumps: Lump[] = [];
  /** Invisible walls around the map. */
  const limits: Lump[] = [];
  for (const solid of solids) {
    if (solid.collide === false) continue;
    const l: Lump = { from: Infinity, to: -Infinity, left: Infinity, right: -Infinity, top: -Infinity, solid };
    for (const f of solid.faces) for (const p of f.points) {
      const x = p.x - ox, z = p.z - oz, at = x * route.dirX + z * route.dirZ, side = z * route.dirX - x * route.dirZ;
      l.from = Math.min(l.from, at);
      l.to = Math.max(l.to, at);
      l.left = Math.min(l.left, side);
      l.right = Math.max(l.right, side);
      l.top = Math.max(l.top, p.y);
    }
    if (l.to < 0 || l.from > L || l.left > REACH || l.right < -REACH) continue;
    (solid.blocksShots === false && solid.faces.every((f) => f.tex === '') ? limits : lumps).push(l);
  }

  def.stations.forEach((s, i) => {
    const wrong = site(route, i, s.deck, solids, ground);
    if (wrong) fail(`station ${i} ${wrong}`);
  });

  // How high the cable has to be: above what is built, above the ground, and above the trees where it can.
  const n = Math.ceil(L / STEP) + 2, need = new Float64Array(n).fill(-Infinity);
  const raise = (from: number, to: number, y: number) => {
    for (let k = Math.max(0, Math.floor(from / STEP)); k <= Math.min(n - 1, Math.ceil(to / STEP)); k++) need[k] = Math.max(need[k], y + C.clearance + C.hang);
  };
  // A cabin is as long as this, and passes a thing while any part of it is above.
  for (const l of lumps) raise(l.from - CABIN.z, l.to + CABIN.z, l.top);
  for (const e of entities) {
    if (e.type !== 'light') continue;
    const x = e.at[0] - ox, z = e.at[2] - oz, at = x * route.dirX + z * route.dirZ;
    if (Math.abs(z * route.dirX - x * route.dirZ) < REACH) raise(at - CABIN.z, at + CABIN.z, e.at[1] + 0.3);
  }
  for (let k = 0; k < n && ground; k++) {
    const at = k * STEP;
    for (let side = -REACH; side <= REACH; side += REACH / 3) {
      const x = route.x(at, side), z = route.z(at, side);
      if (ground.inside(x, z)) raise(at, at, ground.height(x, z) + clamp((Math.min(at, L - at) - LEVEL * 2) * C.sink, 0, C.canopy));
    }
  }
  // Nothing is asked for right in front of a station, where the cabins haven't risen yet.
  const near = (k: number) => Math.min(k * STEP, L - k * STEP);
  for (let k = 0; k < n; k++) if (near(k) < LEVEL + CABIN.z) need[k] = -Infinity;

  // Pylons, evenly spread, each moved to where it stands best. If they leave a stretch too steep, more of them may help.
  const spots = new Map<number, Spot | null>();
  const spot = (at: number) => {
    const key = Math.round(at / STEP);
    if (!spots.has(key)) spots.set(key, footing(route, key * STEP, lumps, entities, ground));
    return spots.get(key)!;
  };
  const usual = Math.max(1, Math.round(L / C.span) - 1);
  let steep = { slope: Infinity, at: 0 }, least: Pylon[] | null = null, homeless = L / 2;
  for (let count = usual; count <= usual + MORE && steep.slope > C.steepest; count++) {
    const pylons = stake(count, L, spot);
    if (typeof pylons === 'number') {
      homeless = pylons;
      continue;
    }
    route.hang(pylons, need);
    const now = route.steepest();
    if (now.slope < steep.slope) [steep, least] = [now, pylons];
  }
  if (!least) return fail(`no place for a pylon around ${Math.round(route.x(homeless))}, ${Math.round(route.z(homeless))}: move a station`), null;
  route.hang(least, need);
  if (steep.slope > C.steepest) fail(`too steep (${steep.slope.toFixed(2)}) around ${Math.round(route.x(steep.at))}, ${Math.round(route.z(steep.at))}: move a station away from what is there`);
  for (const l of limits) {
    const low = Math.min(route.cable(clamp(l.from, 0, L)), route.cable(clamp(l.to, 0, L))) - C.hang;
    if (l.top > low) fail(`runs through the invisible wall around ${Math.round(route.x((l.from + l.to) / 2))}, ${Math.round(route.z((l.from + l.to) / 2))}`);
  }

  const turn = (route.yaw * 180) / Math.PI;
  const parts: CablewayParts['parts'] = [], lights: MapEntity[] = [];
  const place = (at: V3, yaw: number, name: string, blocks: Block[], lamps: LightSpec[]) => {
    parts.push({ at, yaw, name, blocks });
    const a = (yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    for (const { at: [x, y, z], ...rest } of lamps) lights.push({ type: 'light', ...rest, bare: true, at: [at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c] });
  };
  def.stations.forEach((s, i) => place(s.at, turn + i * 180, `station ${i}`, stationBlocks(s.deck), stationLights(s.deck)));
  route.pylons.forEach(({ at, foot }, i) => {
    const high = route.cable(at) - foot.y;
    place([foot.x, foot.y, foot.z], turn, `pylon ${i}`, pylonBlocks(high), [{ at: [0, high + PYLON_LAMP, 0], intensity: 7, radius: 11, color: '#ff2a1c', flicker: 0.4, beacon: C.beacon.pylon }]);
  });
  return { route, parts, lights };
}

/** What is wrong with the place of a station, if anything. */
function site(route: Route, index: number, deck: number, solids: readonly ConvexSolid[], ground: Ground | undefined): string | null {
  const { back, wide, tip } = STATION, { at: [x, y, z] } = route.def.stations[index], far = back + deck + 2;
  const around = (s: ConvexSolid, axis: 'x' | 'z', c: number) => s.faces.some((f) => f.points.some((p) => p[axis] > c - far)) && s.faces.some((f) => f.points.some((p) => p[axis] < c + far));
  const near = solids.filter((s) => s.collide !== false && around(s, 'x', x) && around(s, 'z', z));
  /** Is there something solid `behind` metres behind the stop, `side` metres from the middle, at a height? */
  const filled = (behind: number, side: number, h: number) => {
    const at = index ? route.length + behind : -behind, px = route.x(at, side), pz = route.z(at, side);
    return ground?.inside(px, pz) ? h < ground.height(px, pz) : near.some((s) => inside(s, px, h, pz));
  };
  // Below the posts and the foot of the stairs. They go this deep into the ground.
  for (const [behind, side] of [[back + deck, 0], [back, wide], [back, -wide], [tip, 0]]) if (!filled(behind, side, y - 0.5)) return 'stands over a hole';
  // Room to stand, on the deck and on the stairs.
  for (let behind = tip; behind <= back + deck; behind += 0.5) {
    const floor = y + Math.min(deck, back + deck - behind), half = behind > back ? 1.5 : wide;
    for (let side = -half; side <= half; side += 0.5) if (filled(behind, side, floor + 1)) return 'is built into something';
  }
  return null;
}

/** The best places for some pylons, or where there is none for one of them. */
function stake(count: number, length: number, spot: (at: number) => Spot | null): Pylon[] | number {
  const out: Pylon[] = [], between = length / (count + 1), shift = Math.min(C.shift, between * 0.4);
  for (let i = 1; i <= count; i++) {
    let best: Pylon | null = null, least = Infinity;
    // Better a little off than where people can't get past it.
    for (let off = 0; off <= shift; off += STEP) {
      for (const side of off ? [-1, 1] : [1]) {
        const at = Math.round((i * between + off * side) / STEP) * STEP, found = spot(at), score = off + (found?.roomy ? 0 : C.shift * 0.6);
        if (found && score < least) [least, best] = [score, { at, foot: found.foot }];
      }
    }
    if (!best) return i * between;
    out.push(best);
  }
  return out;
}

/** Whether a pylon can stand there: on one flat surface, clear of everything the map placed. */
function footing(route: Route, at: number, lumps: readonly Lump[], entities: readonly MapEntity[], ground: Ground | undefined): Spot | null {
  const x = route.x(at), z = route.z(at);
  for (const e of entities) if ((e.at[0] - x) ** 2 + (e.at[2] - z) ** 2 < C.apart ** 2) return null;
  const flat = (half: number, y: number | null): number | null => {
    const near = lumps.filter((l) => l.from < at + half && l.to > at - half && l.left < half && l.right > -half);
    const wild = !!ground?.inside(x, z, half);
    // Something may stand in the forest too, but then it isn't open ground.
    if (!near.length) return wild ? y ?? ground!.height(x, z) : null;
    if (wild) return null;
    const top = Math.max(...near.map((l) => l.top));
    if (y !== null && top > y + 0.2) return null;
    const under = near.filter((l) => l.top > top - 0.02 || (y !== null && l.top > y - 0.2));
    for (const a of [-half, 0, half]) for (const s of [-half, 0, half]) {
      if (!under.some((l) => inside(l.solid, route.x(at + a, s), l.top - 0.01, route.z(at + a, s)))) return null;
    }
    return top;
  };
  const y = flat(C.foot, null);
  if (y === null) return null;
  return { foot: { x, y, z }, roomy: flat(C.passage, y) !== null };
}

/** Seconds from one stop to the other. */
export function rideTime(length: number): number {
  const ramp = C.speed / C.accel;
  // Short lines never reach full speed.
  return length > C.speed * ramp ? length / C.speed + ramp : 2 * Math.sqrt(length / C.accel);
}

/** Metres covered `t` seconds after leaving. */
export function travelled(length: number, t: number): number {
  const all = rideTime(length), ramp = Math.min(C.speed / C.accel, all / 2);
  if (t <= 0) return 0;
  if (t >= all) return length;
  if (t < ramp) return (C.accel * t * t) / 2;
  if (t > all - ramp) return length - (C.accel * (all - t) ** 2) / 2;
  return C.accel * ramp * (t - ramp / 2);
}
