import { clamp, type Vec3 } from '../core/math';
import type { MapName } from '../data/maps';
import type { CompiledMap } from '../world/compile';
import type { Forest } from '../world/scatter';
import { species } from '../world/scatter';
import { curve } from '../world/terrain';

export interface MapBase {
  canvas: HTMLCanvasElement;
  /** North-west corner and size in world metres. Increasing z goes down the canvas. */
  x: number;
  z: number;
  width: number;
  depth: number;
}

// Authored play boundaries exclude the offshore scenery and the invisible colliders outside each level.
const BOUNDS = {
  rio: { x: -280, z: -240, width: 506, depth: 466 },
  sereno: { x: -81, z: -191, width: 162, depth: 351 },
  laje: { x: -33, z: -26, width: 58, depth: 52 },
} satisfies Record<MapName, Omit<MapBase, 'canvas'>>;

const STYLE = {
  /** Texture density in pixels per world metre. */
  density: 2.5,
  /** Faces smaller than this projected area in square metres are usually screws, leaves and trim. */
  detail: 0.09,
  /** Stage shadows and roof outlines only on footprints large enough to read at the whole-map scale. */
  roof: 9,
  /** Spacing of the forest hillshade samples in metres. */
  relief: 2,
  earth: '#444638', road: '#343839', roadLine: '#50514a', paving: '#525448',
  sand: '#827357', green: '#43533a', rock: '#53584d',
  wall: '#858776', roofEdge: '#323630', shadow: 'rgb(13 17 17 / 0.38)',
};

type Area = Omit<MapBase, 'canvas'>;

interface Top {
  points: readonly Vec3[];
  y: number;
  rise: number;
  area: number;
  solid: boolean;
  narrow: boolean;
  fill: string;
  road: boolean;
  roof: boolean;
}

function path(ctx: CanvasRenderingContext2D, points: readonly Vec3[], dx = 0, dz = 0) {
  ctx.moveTo(points[0].x + dx, points[0].z + dz);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x + dx, points[i].z + dz);
  ctx.closePath();
}

/** Clip beach and harbour slopes where they meet the actual water surface. */
function dryPart(points: readonly Vec3[], water: number): Vec3[] {
  const dry: Vec3[] = [];
  let a = points[points.length - 1];
  for (const b of points) {
    if ((a.y >= water) !== (b.y >= water)) {
      const t = (water - a.y) / (b.y - a.y);
      dry.push({ x: a.x + (b.x - a.x) * t, y: water, z: a.z + (b.z - a.z) * t });
    }
    if (b.y >= water) dry.push(b);
    a = b;
  }
  return dry;
}

/** The old favela rises one three-metre storey at every terrace. */
function grade(x: number, z: number, name: MapName, forest: Forest | undefined): number {
  if (name !== 'sereno') return name === 'rio' ? -3 : 0;
  if (forest && z < forest.ground.def.z[1]) return forest.ground.height(x, z);
  return z < 46 ? clamp(Math.floor((46 - z) / 16) * 3, 0, 12) : -3;
}

function tops(map: CompiledMap, name: MapName, bounds: Area): Top[] {
  const out: Top[] = [];
  for (const solid of map.solids) for (const face of solid.faces) {
    if (!face.tex) continue;
    const { points } = face;
    const [first, second, third] = points;
    // Most compiled faces are vertical or underneath. Skip those before measuring the polygon.
    if ((second.x - first.x) * (third.z - first.z) >= (second.z - first.z) * (third.x - first.x)) continue;
    let twice = 0, y = 0, low = first.y, top = first.y;
    let x0 = first.x, x1 = first.x, z0 = first.z, z1 = first.z;
    let last = points[points.length - 1];
    for (const p of points) {
      twice += last.x * p.z - p.x * last.z;
      last = p;
      y += p.y;
      low = Math.min(low, p.y); top = Math.max(top, p.y);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    // The XZ projection of an upward-facing polygon has negative signed area.
    const area = -twice / 2;
    if (area < STYLE.detail || x1 < bounds.x || x0 > bounds.x + bounds.width || z1 < bounds.z || z0 > bounds.z + bounds.depth) continue;
    if (solid.collide === false && area < STYLE.roof) continue;

    const sea = map.sea;
    const onShore = sea && z1 >= sea.shore - 9;
    if (onShore && top < sea.y) continue;
    const dry = onShore && low < sea.y ? dryPart(points, sea.y) : points;
    if (dry.length < 3) continue;
    y /= points.length;
    const rise = y - grade((x0 + x1) / 2, (z0 + z1) / 2, name, map.forest);
    const tex = face.tex;
    const road = /asphalt|road_|runway/.test(tex);
    const sand = solid.terrain && /sand|praia_wet/.test(tex);
    const green = /_turf|_grass/.test(tex);
    const rock = /praia_rock|centro_rock|mata_stone/.test(tex);
    const solidTop = !solid.terrain && rise > 0.42 && !road && !green && !rock;
    const narrow = Math.min(x1 - x0, z1 - z0) < 0.7;
    const roof = solidTop && !narrow && area >= STYLE.roof;
    const light = Math.round(clamp(38 + rise * 0.6 + (area >= STYLE.roof ? 1 : -4), 34, 55));
    const fill = road ? (tex === 'road_double' ? STYLE.roadLine : STYLE.road) : sand ? STYLE.sand
      : green ? STYLE.green : rock ? STYLE.rock : solidTop ? (narrow ? STYLE.wall : `hsl(66 7% ${light}%)`)
        : /gravel|dirt|ground/.test(tex) ? STYLE.earth : STYLE.paving;
    out.push({ points: dry, y, rise, area, solid: solidTop, narrow, fill, road, roof });
  }
  return out.sort((a, b) => a.y - b.y || b.area - a.area);
}

function wash(ctx: CanvasRenderingContext2D, area: Area, sea: CompiledMap['sea']) {
  const land = ctx.createLinearGradient(0, area.z, 0, area.z + area.depth);
  land.addColorStop(0, '#252923');
  land.addColorStop(1, '#191e1e');
  ctx.fillStyle = land;
  ctx.fillRect(area.x, area.z, area.width, area.depth);
  if (!sea) return;

  const start = sea.shore - 10, end = area.z + area.depth;
  const water = ctx.createLinearGradient(0, start, 0, end);
  water.addColorStop(0, '#3d5d58');
  water.addColorStop(0.4, '#315654');
  water.addColorStop(1, '#224246');
  ctx.fillStyle = water;
  ctx.fillRect(area.x, start, area.width, end - start);
  ctx.strokeStyle = 'rgb(169 184 147 / 0.18)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(area.x, sea.shore + 0.6);
  ctx.lineTo(sea.sand[1], sea.shore + 0.6);
  ctx.stroke();
}

/** Soft elevation shading, with the mapped trails, stream and tree canopy laid over it. */
function wooded(ctx: CanvasRenderingContext2D, forest: Forest) {
  const { ground } = forest;
  const { x: [x, east], z: [z, south] } = ground.def;
  const width = east - x, depth = south - z, step = STYLE.relief;
  const shade = document.createElement('canvas');
  shade.width = Math.ceil(width / step);
  shade.height = Math.ceil(depth / step);
  const ink = shade.getContext('2d')!;
  const pixels = ink.createImageData(shade.width, shade.height);
  for (let j = 0; j < shade.height; j++) for (let i = 0; i < shade.width; i++) {
    const px = x + (i + 0.5) * step, pz = z + (j + 0.5) * step;
    const h = ground.height(px, pz);
    const slope = ground.height(px + step, pz + step) - h;
    const light = clamp(slope * 5 + (h - 12) * 0.28, -13, 14);
    const k = (j * shade.width + i) * 4;
    pixels.data[k] = 53 + light;
    pixels.data[k + 1] = 62 + light;
    pixels.data[k + 2] = 47 + light * 0.7;
    pixels.data[k + 3] = 255;
  }
  ink.putImageData(pixels, 0, 0);
  ctx.drawImage(shade, x, z, width, depth);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, z, width, depth);
  ctx.clip();

  ctx.fillStyle = 'rgb(34 50 34 / 0.43)';
  ctx.beginPath();
  for (const p of forest.plants) {
    const { layer, crown } = species(p.kind);
    if (layer !== 'tree' || !crown) continue;
    const { x: px, z: pz } = p.pos, r = crown[0] * p.scale * 0.88;
    ctx.moveTo(px + r, pz);
    ctx.arc(px, pz, r, 0, 2 * Math.PI);
  }
  ctx.fill();

  const line = (points: readonly (readonly [number, number])[], width: number, fill: string) => {
    if (!points.length) return;
    ctx.strokeStyle = fill;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (const [px, pz] of points) ctx.lineTo(px, pz);
    ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const trail of ground.def.trails) line(curve(trail.points, step), trail.width * 0.8, '#68664a');
  if (ground.def.stream) line(ground.stream, ground.def.stream.width, '#486763');
  ctx.restore();
}

/** Draws the static plan once at level load. The map overlay owns every marker and annotation. */
export function mapBase(map: CompiledMap, name: MapName): MapBase {
  const area = BOUNDS[name];
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(area.width * STYLE.density);
  canvas.height = Math.ceil(area.depth * STYLE.density);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const sx = canvas.width / area.width, sz = canvas.height / area.depth;
  ctx.setTransform(sx, 0, 0, sz, -area.x * sx, -area.z * sz);
  wash(ctx, area, map.sea);
  if (map.forest) wooded(ctx, map.forest);
  const faces = tops(map, name, area);

  // High paving belongs below the structure on it. Shadow under the roof instead of over the street details.
  for (const face of faces) if (!face.solid) {
    ctx.beginPath();
    path(ctx, face.points);
    ctx.fillStyle = face.fill;
    ctx.fill();
    if (face.road) {
      ctx.lineWidth = 0.22;
      ctx.strokeStyle = 'rgb(41 44 43 / 0.35)';
      ctx.stroke();
    }
  }
  ctx.fillStyle = STYLE.shadow;
  ctx.beginPath();
  for (const face of faces) if (face.roof) {
    const offset = clamp(face.rise * 0.2, 0.55, 3);
    path(ctx, face.points, offset, offset * 0.75);
  }
  ctx.fill();
  for (const face of faces) if (face.solid) {
    ctx.beginPath();
    path(ctx, face.points);
    ctx.fillStyle = face.fill;
    ctx.fill();
    if (face.roof || face.narrow) {
      ctx.strokeStyle = STYLE.roofEdge;
      ctx.lineWidth = face.roof ? 0.42 : 0.18;
      ctx.stroke();
    }
  }
  return { canvas, ...area };
}
