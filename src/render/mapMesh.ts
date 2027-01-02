import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, LinearFilter, Mesh, MeshLambertMaterial, MeshPhongMaterial, NearestFilter,
  NearestMipmapLinearFilter, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, ClampToEdgeWrapping, BackSide,
  type Material, type Object3D, type Texture, Vector3,
} from 'three';
import type { Vec3 } from '../core/math';
import { GRAPHICS, type Graphics } from '../data/graphics';
import { CUTOUT, GLOSSY, GLOWING, SCATTERED } from '../data/textures';
import { isEdge, type ConvexSolid, type Face } from '../world/convex';
import { addGrime } from './grime';

/**
 * Render meshes for a compiled map: faces merged by texture, world-aligned UVs and ambient occlusion baked into
 * vertex colours.
 */
export interface MapMeshOptions {
  /** Side of the square chunks that frustum culling works on, metres, and of those that only cast shadows. */
  chunkSize?: number;
  shadowChunk?: number;
  /** Textures with fewer triangles than this stay in one mesh: a draw call costs more than the culling saves. */
  minChunkTriangles?: number;
  /** Chunks grow, up to eight times as wide, until they hold this many triangles on average. For textures that are rare but everywhere. */
  fullChunk?: number;
  anisotropy?: number;
}

const DEFAULT_SCALE = 2;
/** Faces are cut on this world grid, so lighting has vertices to work with and neighbours share their cuts. */
const CUT = 1.5;
/** Darkest baked vertex. */
const AO_MIN = 0.14;
/** How quickly blocked samples darken: 1 / this fraction blocked reaches AO_MIN. */
const AO_GAIN = 2;
const EPS = 1e-4;

type Loader = (name: string) => Texture;
type Surface = (typeof GRAPHICS.surface)[Graphics['surface']];

interface Plane {
  nx: number;
  ny: number;
  nz: number;
  d: number;
}

interface Drawn extends Plane {
  face: Face;
  solid: number;
}

const dot = (p: Plane, v: Vec3) => p.nx * v.x + p.ny * v.y + p.nz * v.z;

/** Newell's method: stable for any convex polygon. */
function planeOf(points: Vec3[]): Plane {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  const p = { nx: nx / l, ny: ny / l, nz: nz / l, d: 0 };
  p.d = dot(p, points[0]);
  return p;
}

/** Is q (on the face's plane) inside the convex face? */
function insideFace(f: Drawn, q: Vec3): boolean {
  const pts = f.face.points;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const ez = b.z - a.z;
    // normal x edge points into the polygon
    const ix = f.ny * ez - f.nz * ey;
    const iy = f.nz * ex - f.nx * ez;
    const iz = f.nx * ey - f.ny * ex;
    if (ix * (q.x - a.x) + iy * (q.y - a.y) + iz * (q.z - a.z) < -EPS * Math.hypot(ix, iy, iz)) return false;
  }
  return true;
}

const planeKey = (nx: number, ny: number, nz: number, d: number) =>
  `${Math.round(nx * 100)},${Math.round(ny * 100)},${Math.round(nz * 100)},${Math.round(d * 100)}`;

/** Removes faces pressed flat against another solid's face that covers them completely. */
export function visibleFaces(solids: readonly ConvexSolid[]): { face: Face; solid: number }[] {
  const all: Drawn[] = [];
  solids.forEach((s, solid) => {
    for (const face of s.faces) if (face.tex !== '') all.push({ ...planeOf(face.points), face, solid });
  });
  const byPlane = new Map<string, Drawn[]>();
  for (const f of all) {
    const k = planeKey(f.nx, f.ny, f.nz, f.d);
    (byPlane.get(k) ?? byPlane.set(k, []).get(k)!).push(f);
  }
  return all.filter((f) => !byPlane.get(planeKey(-f.nx, -f.ny, -f.nz, -f.d))?.some((o) =>
    o.solid !== f.solid && !CUTOUT.has(o.face.tex) && f.face.points.every((p) => insideFace(o, p))));
}

/** What can take light away. */
interface Shade {
  planes: Plane[];
  points: Vec3[];
  min: Vec3;
  max: Vec3;
  /** Drawn on all sides, so whatever is inside is never seen. */
  hides: boolean;
}

/** Finds what is in front of a piece of a face, close enough for the occlusion samples. */
function occluder(solids: readonly ConvexSolid[]) {
  const CELL = 2;
  const cells = new Map<number, Shade[]>();
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  for (const s of solids) {
    if (s.collide === false || s.faces.some((f) => CUTOUT.has(f.tex)) || isEdge(s)) continue;
    const planes = s.faces.map((f) => planeOf(f.points));
    const pts = s.faces.flatMap((f) => f.points);
    const range = (get: (p: Vec3) => number) => {
      const v = pts.map(get);
      return [Math.floor(Math.min(...v) / CELL), Math.floor(Math.max(...v) / CELL)];
    };
    const at = (pick: (...v: number[]) => number): Vec3 => ({ x: pick(...pts.map((p) => p.x)), y: pick(...pts.map((p) => p.y)), z: pick(...pts.map((p) => p.z)) });
    const shade: Shade = { planes, points: pts, min: at(Math.min), max: at(Math.max), hides: s.faces.every((f) => f.tex) };
    const [x0, x1] = range((p) => p.x);
    const [y0, y1] = range((p) => p.y);
    const [z0, z1] = range((p) => p.z);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const k = key(x, y, z);
          (cells.get(k) ?? cells.set(k, []).get(k)!).push(shade);
        }
      }
    }
  }
  /** Every solid that a sample from this piece could end up in. None for most of a map. */
  return (points: Vec3[], n: Plane): Shade[] => {
    const found: Shade[] = [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const { x, y, z } of points) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    x0 -= REACH;
    y0 -= REACH;
    z0 -= REACH;
    x1 += REACH;
    y1 += REACH;
    z1 += REACH;
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) {
      for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) {
        for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) {
          for (const s of cells.get(key(x, y, z)) ?? []) {
            if (s.min.x > x1 || s.max.x < x0 || s.min.y > y1 || s.max.y < y0 || s.min.z > z1 || s.max.z < z0) continue;
            if (!found.includes(s) && s.points.some((p) => dot(n, p) - n.d > EPS)) found.push(s);
          }
        }
      }
    }
    return found;
  };
}

const insideAny = (shades: readonly Shade[], x: number, y: number, z: number) => {
  for (const { min, max, planes } of shades) {
    if (x < min.x || x > max.x || y < min.y || y > max.y || z < min.z || z > max.z) continue;
    if (planes.every((p) => p.nx * x + p.ny * y + p.nz * z - p.d < -EPS)) return true;
  }
  return false;
};

/** Sample offsets in a face's own space (two tangents, then the normal). */
const SAMPLES: [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  const ring = (count: number, elevation: number, turn: number, distances: number[]) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + turn) / count) * 2 * Math.PI;
      const e = (elevation * Math.PI) / 180;
      for (const r of distances) out.push([Math.cos(a) * Math.cos(e) * r, Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r]);
    }
  };
  ring(8, 20, 0.5, [0.25, 0.7]);
  ring(6, 50, 0.25, [0.5, 1.2]);
  ring(3, 80, 0.1, [0.8, 1.8]);
  return out;
})();

/** Buried in one of the solids as a whole. */
const buried = (points: Vec3[], n: Plane, shades: readonly Shade[]) => shades.some(({ hides, planes }) => hides && points.every((p) =>
  planes.every((s) => dot(s, p) + (s.nx * n.nx + s.ny * n.ny + s.nz * n.nz) * 0.02 - s.d < 1e-3)));

/** No sample is farther from its vertex than this, metres. */
const REACH = 1.85;

/** Right and up directions of a face's texture. Vertical faces keep V upright; floors and ceilings are world x/z. */
function uvAxes(n: Plane): [Vec3, Vec3] {
  if (Math.abs(n.ny) > 0.999) return [{ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: n.ny > 0 ? -1 : 1 }];
  const l = Math.hypot(n.nx, n.nz);
  const u = { x: n.nz / l, y: 0, z: -n.nx / l };
  const v = { x: n.ny * u.z - n.nz * u.y, y: n.nz * u.x - n.nx * u.z, z: n.nx * u.y - n.ny * u.x };
  return [u, v];
}

const along = (a: Vec3, p: Vec3) => a.x * p.x + a.y * p.y + a.z * p.z;

/** Cuts a convex polygon along the world grid. */
function cut(points: Vec3[]): Vec3[][] {
  let pieces = [points];
  for (const axis of ['x', 'y', 'z'] as const) {
    const values = points.map((p) => p[axis]);
    const hi = Math.max(...values);
    for (let at = (Math.floor(Math.min(...values) / CUT) + 1) * CUT; at < hi - 0.01; at += CUT) {
      pieces = pieces.flatMap((poly) => {
        const below: Vec3[] = [];
        const above: Vec3[] = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const da = a[axis] - at;
          const db = b[axis] - at;
          if (da <= EPS) below.push(a);
          if (da >= -EPS) above.push(a);
          if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
            const t = da / (da - db);
            const m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
            below.push(m);
            above.push(m);
          }
        }
        return [below, above].filter((p) => p.length >= 3);
      });
    }
  }
  return pieces;
}

type Bucket = Record<'position' | 'normal' | 'uv' | 'light' | 'index', number[]>;

/** A map ready to be drawn, but for the pictures. */
export interface MapShape {
  /** `normal` in 1/127, `light` in 1/255: what is left of the light in a corner. */
  meshes: { tex: string; chunk: string; position: Float32Array; normal: Int8Array; uv: Float32Array; light: Uint8Array; index: Uint16Array | Uint32Array }[];
  shadows: { chunk: string; position: Float32Array }[];
}

interface Piece {
  plane: Plane;
  points: Vec3[];
  uvs: number[];
  ao: number[];
}

function pixelArt(t: Texture, anisotropy: number) {
  t.magFilter = NearestFilter;
  t.minFilter = NearestMipmapLinearFilter;
  t.anisotropy = anisotropy;
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  // A texture still loading is uploaded with these settings anyway.
  if (t.image) t.needsUpdate = true;
  return t;
}

function material(name: string, map: Texture, { dirt, shine }: Surface) {
  const gloss = shine && GLOSSY[name];
  // The picture doubles as the gloss map: puddles and smooth tiles are its bright parts, joints stay dull.
  const m = gloss ? new MeshPhongMaterial({ map, vertexColors: true, specularMap: map, shininess: 45, specular: new Color().setScalar(gloss) })
    : new MeshLambertMaterial({ map, vertexColors: true });
  if (CUTOUT.has(name)) {
    m.alphaTest = 0.5;
    m.side = DoubleSide;
  }
  if (GLOWING.has(name)) {
    m.emissive.set(0xffffff);
    m.emissiveMap = map;
    m.emissiveIntensity = 0.9;
    // Only the bright parts of the picture are lamps and lit glass; the wall around them must stay dark.
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        vec3 glow = texture2D( emissiveMap, vEmissiveMapUv ).rgb;
        totalEmissiveRadiance *= glow * smoothstep( 0.12, 0.55, dot( glow, vec3( 0.3, 0.6, 0.1 ) ) );`);
    };
    m.customProgramCacheKey = () => 'map-glow';
  }
  if (dirt && !CUTOUT.has(name)) addGrime(m, shine && SCATTERED.has(name));
  return m;
}

/** Gives all map meshes in `root` other materials. They are compiled when they are next drawn. */
export function setSurface(root: Object3D, surface: Surface) {
  const made = new Map<Material, Material>();
  root.traverse((o) => {
    const name = o.userData.texture as string | undefined;
    if (!name) return;
    const mesh = o as Mesh, old = mesh.material as MeshLambertMaterial;
    let m = made.get(old);
    if (!m) made.set(old, (m = material(name, old.map!, surface)));
    mesh.material = m;
  });
  for (const old of made.keys()) old.dispose();
}

/** What only shadow maps see is on this layer. `Stage` shows it to the camera while it draws them, and hides it from the picture, where it would cost a draw call for nothing. */
export const SHADOW_LAYER = 1;

/** Nothing of it is drawn: every corner is outside the picture. Shadow maps have a material of their own. */
const UNSEEN = new ShaderMaterial({
  vertexShader: 'void main() { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }',
  fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
  colorWrite: false, depthWrite: false,
});

/**
 * What casts the shadows of all solid faces: one mesh per chunk, whatever their textures. Lamps draw the scene six times, so
 * this saves far more draw calls than the ones it adds. Faces are whole here, as there is no shading to work out.
 */
function shadowShapes(faces: readonly { face: Face }[], minX: number, minZ: number, chunkSize: number): MapShape['shadows'] {
  const chunks = new Map<string, number[]>();
  for (const { face: { tex, points } } of faces) {
    if (CUTOUT.has(tex)) continue;
    let x = 0, z = 0;
    for (const p of points) {
      x += p.x / points.length;
      z += p.z / points.length;
    }
    const key = `${Math.floor((x - minX) / chunkSize)}:${Math.floor((z - minZ) / chunkSize)}`;
    let position = chunks.get(key);
    if (!position) chunks.set(key, (position = []));
    for (let i = 1; i + 1 < points.length; i++) {
      for (const p of [points[0], points[i], points[i + 1]]) position.push(p.x, p.y, p.z);
    }
  }
  return [...chunks].map(([chunk, position]) => ({ chunk, position: Float32Array.from(position) }));
}

/** Leaves out the pieces that are behind the mist as a whole. */
export function hideFar(map: Group, eye: Vector3, sight: number) {
  for (const o of map.children) {
    const { center, radius } = (o as Mesh).geometry.boundingSphere!;
    o.visible = center.distanceTo(eye) - radius < sight;
  }
}

/** The slow part, which needs neither pictures nor a browser. */
export function shapeMap(solids: readonly ConvexSolid[], opts: MapMeshOptions = {}): MapShape {
  const { chunkSize = 24, shadowChunk = 64, minChunkTriangles = 2000, fullChunk = 2400 } = opts;
  const inFrontOf = occluder(solids);
  /** By direction, then by place to the centimetre. */
  const aoCache = new Map<string, Map<number, number>>();

  /** Openness at a vertex, looking out from the face. */
  const occlusion = (p: Vec3, n: Plane, centre: Vec3, shades: readonly Shade[], known: Map<number, number>) => {
    // A vertex buried under another block (a floor running under a wall) samples from the nearest open point inwards.
    let { x, y, z } = p;
    for (const t of [0.02, 0.2, 0.4, 0.6, 0.8, 1]) {
      x = p.x + (centre.x - p.x) * t + n.nx * 0.02;
      y = p.y + (centre.y - p.y) * t + n.ny * 0.02;
      z = p.z + (centre.z - p.z) * t + n.nz * 0.02;
      if (!insideAny(shades, x, y, z)) break;
    }
    const key = ((Math.round(x * 100) + 65536) * 131072 + Math.round(y * 100) + 65536) * 131072 + Math.round(z * 100) + 65536;
    let ao = known.get(key);
    if (ao === undefined) {
      const [u, v] = uvAxes(n);
      let blocked = 0;
      for (const [a, b, c] of SAMPLES) {
        if (insideAny(shades, x + u.x * a + v.x * b + n.nx * c, y + u.y * a + v.y * b + n.ny * c, z + u.z * a + v.z * b + n.nz * c)) blocked++;
      }
      ao = 1 - (1 - AO_MIN) * Math.min(1, (blocked / SAMPLES.length) * AO_GAIN);
      known.set(key, ao);
    }
    return ao;
  };

  const byTexture = new Map<string, Piece[]>(), faces = visibleFaces(solids);
  for (const { face, solid } of faces) {
    const plane = planeOf(face.points);
    // Nobody gets below the ground.
    if (solids[solid].terrain && plane.ny < -0.5) continue;
    const scale = face.scale ?? DEFAULT_SCALE;
    let [u, v] = uvAxes(plane);
    if (face.turn) [u, v] = [v, { x: -u.x, y: -u.y, z: -u.z }];
    // A square face exactly one repeat across is a picture (door, window, crate side): fit it instead of world-aligning.
    const us = face.points.map((p) => along(u, p));
    const vs = face.points.map((p) => along(v, p));
    const u0 = Math.min(...us);
    const v0 = Math.min(...vs);
    const fit = Math.abs(Math.max(...us) - u0 - scale) < 1e-3 && Math.abs(Math.max(...vs) - v0 - scale) < 1e-3;
    let list = byTexture.get(face.tex);
    if (!list) byTexture.set(face.tex, (list = []));
    const facing = `${plane.nx.toFixed(1)},${plane.ny.toFixed(1)},${plane.nz.toFixed(1)}`;
    const known = aoCache.get(facing) ?? aoCache.set(facing, new Map()).get(facing)!;
    for (const points of cut(face.points)) {
      const centre = { x: 0, y: 0, z: 0 };
      for (const p of points) {
        centre.x += p.x / points.length;
        centre.y += p.y / points.length;
        centre.z += p.z / points.length;
      }
      const shades = inFrontOf(points, plane);
      if (buried(points, plane, shades)) continue;
      list.push({
        plane,
        points,
        uvs: points.flatMap((p) => [(along(u, p) - (fit ? u0 : 0)) / scale, (along(v, p) - (fit ? v0 : 0)) / scale]),
        ao: points.map((p) => (shades.length ? occlusion(p, plane, centre, shades, known) : 1)),
      });
    }
  }

  const meshes: MapShape['meshes'] = [];
  let minX = Infinity;
  let minZ = Infinity;
  for (const s of solids) {
    for (const f of s.faces) {
      for (const p of f.points) {
        minX = Math.min(minX, p.x);
        minZ = Math.min(minZ, p.z);
      }
    }
  }
  for (const [tex, pieces] of byTexture) {
    const triangles = pieces.reduce((n, p) => n + p.points.length - 2, 0);
    const buckets = new Map<string, Bucket>();
    let size = chunkSize;
    const chunkOf = ({ points: [a, b, c] }: Piece) => (triangles < minChunkTriangles ? 'all'
      : `${Math.floor((a.x + b.x + c.x - 3 * minX) / 3 / size)}:${Math.floor((a.z + b.z + c.z - 3 * minZ) / 3 / size)}`);
    while (size < chunkSize * 8 && triangles / new Set(pieces.map(chunkOf)).size < fullChunk) size *= 2;
    for (const piece of pieces) {
      const chunk = chunkOf(piece);
      let b = buckets.get(chunk);
      if (!b) buckets.set(chunk, (b = { position: [], normal: [], uv: [], light: [], index: [] }));
      const first = b.light.length;
      piece.points.forEach((p, k) => {
        b.position.push(p.x, p.y, p.z);
        b.normal.push(Math.round(piece.plane.nx * 127), Math.round(piece.plane.ny * 127), Math.round(piece.plane.nz * 127));
        b.uv.push(piece.uvs[k * 2], piece.uvs[k * 2 + 1]);
        b.light.push(Math.round(piece.ao[k] * 255));
      });
      for (let i = 1; i + 1 < piece.points.length; i++) b.index.push(first, first + i, first + i + 1);
    }
    for (const [chunk, b] of buckets) {
      meshes.push({
        tex, chunk, position: Float32Array.from(b.position), normal: Int8Array.from(b.normal), uv: Float32Array.from(b.uv), light: Uint8Array.from(b.light),
        index: b.light.length > 0xffff ? Uint32Array.from(b.index) : Uint16Array.from(b.index),
      });
    }
  }
  return { meshes, shadows: shadowShapes(faces, minX, minZ, shadowChunk) };
}

/** Joins corners that are the same in every way: about a third is left, for the same picture. Worth the time only once, at build time. */
export function weld(shape: MapShape): MapShape {
  return {
    ...shape,
    meshes: shape.meshes.map((m) => {
      const { position: p, normal: n, uv, light } = m, at = new Map<string, number>(), kept: number[] = [];
      const to = Array.from(light, (l, i) => {
        const key = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2], uv[i * 2], uv[i * 2 + 1], l].join();
        let j = at.get(key);
        if (j === undefined) {
          at.set(key, (j = kept.length));
          kept.push(i);
        }
        return j;
      });
      const pick = <T extends Float32Array | Int8Array | Uint8Array>(from: T, size: number) => {
        const out = from.slice(0, kept.length * size) as T;
        kept.forEach((i, j) => { for (let k = 0; k < size; k++) out[j * size + k] = from[i * size + k]; });
        return out;
      };
      const index = Array.from(m.index, (i) => to[i]);
      return {
        ...m, position: pick(p, 3), normal: pick(n, 3), uv: pick(uv, 2), light: pick(light, 1),
        index: kept.length > 0xffff ? Uint32Array.from(index) : Uint16Array.from(index),
      };
    }),
  };
}

export function buildMapMeshes(solids: readonly ConvexSolid[], loadTexture: Loader, opts: MapMeshOptions = {}): Group {
  return dressMap(shapeMap(solids, opts), loadTexture, opts);
}

/** Gives the shapes their pictures. */
export function dressMap({ meshes, shadows }: MapShape, loadTexture: Loader, { anisotropy = 8 }: MapMeshOptions = {}): Group {
  const group = new Group(), materials = new Map<string, Material>();
  group.name = 'map';
  for (const { tex, chunk, position, normal, uv, light, index } of meshes) {
    let m = materials.get(tex);
    if (!m) materials.set(tex, (m = material(tex, pixelArt(loadTexture(tex), anisotropy), GRAPHICS.surface.full)));
    const color = new Uint8Array(light.length * 3);
    for (let i = 0; i < light.length; i++) color[i * 3] = color[i * 3 + 1] = color[i * 3 + 2] = light[i];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3, true));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('color', new BufferAttribute(color, 3, true));
    g.setIndex(new BufferAttribute(index, 1));
    g.computeBoundingSphere();
    const mesh = new Mesh(g, m);
    mesh.name = `map:${tex}:${chunk}`;
    mesh.userData.texture = tex;
    mesh.receiveShadow = true;
    // Wire and leaves need their picture to cast the right shadow.
    mesh.castShadow = CUTOUT.has(tex);
    group.add(mesh);
  }
  for (const { chunk, position } of shadows) {
    const g = new BufferGeometry().setAttribute('position', new BufferAttribute(position, 3));
    g.computeBoundingSphere();
    const mesh = new Mesh(g, UNSEEN);
    mesh.layers.set(SHADOW_LAYER);
    mesh.name = `shadow:${chunk}`;
    mesh.castShadow = true;
    group.add(mesh);
  }
  for (const mesh of group.children) mesh.matrixAutoUpdate = false;
  return group;
}

/**
 * A panorama on a dome that stays centred on the camera. The picture wraps once around the horizon;
 * above and below it the sky fades into the average colour of its top and bottom rows. The uniforms `mist` and `misty` (0..1)
 * hide its lower part behind the air of a forest. Set `nightMix` to blend to the optional night panorama.
 */
export function buildSky(name: string, loadTexture: Loader, nightName?: string): Mesh<SphereGeometry, ShaderMaterial> {
  const panorama = (texture: string) => {
    const map = loadTexture(texture);
    map.colorSpace = SRGBColorSpace;
    map.magFilter = NearestFilter;
    // No mipmaps: they would draw a line where the angle wraps around.
    map.minFilter = LinearFilter;
    map.generateMipmaps = false;
    map.wrapS = RepeatWrapping;
    map.wrapT = ClampToEdgeWrapping;
    if (map.image) map.needsUpdate = true;
    return map;
  };
  const map = panorama(name), nightMap = nightName && nightName !== name ? panorama(nightName) : null;

  const material = new ShaderMaterial({
    defines: nightMap ? { SKY_TRANSITION: 1 } : {},
    uniforms: {
      map: { value: map }, nightMap: { value: nightMap }, nightMix: { value: 0 },
      sunDir: { value: new Vector3() }, mist: { value: new Color() }, misty: { value: 0 },
    },
    side: BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        // Rotation only, so the sky never gets closer; z = w puts it behind everything.
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform vec3 sunDir;
      uniform float nightMix;
      #ifdef SKY_TRANSITION
        uniform sampler2D nightMap;
      #endif
      uniform vec3 mist;
      uniform float misty;
      varying vec3 dir;
      // The panorama is 4:1, so once around it is a quarter turn tall (in units of the dome's radius).
      const float HEIGHT = 1.5708;
      const float BOTTOM = -0.22;
      vec3 rowColour(sampler2D skyMap, float v) {
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 16; i++) sum += texture2D(skyMap, vec2((float(i) + 0.5) / 16.0, v)).rgb;
        return sum / 16.0;
      }
      vec3 panorama(sampler2D skyMap, float u, float v) {
        vec3 c = texture2D(skyMap, vec2(u, clamp(v, 0.002, 0.998))).rgb;
        // Above the skyline, project the cloud strip across the dome on a plane.
        // Longitude becomes ambiguous at the pole, so never stretch a row into a cap.
        if (v > 0.75) {
          vec2 top = vec2(0.574, 0.801) + normalize(dir).xz * vec2(0.064, 0.234);
          c = mix(c, texture2D(skyMap, top).rgb, smoothstep(0.75, 0.995, v));
        }
        if (v < 0.08) c = mix(c, rowColour(skyMap, 0.002), 1.0 - smoothstep(-0.12, 0.08, v));
        return c;
      }
      vec3 daylight(float u, float v, vec3 ray) {
        vec3 c = panorama(map, u, v);
        // Rio's original sun is baked into the panorama. Borrow clear sky at the same elevation.
        vec2 offset = (vec2(u, v) - vec2(0.340, 0.561)) * vec2(4.0, 1.0);
        float mask = 1.0 - smoothstep(0.06, 0.18, length(offset));
        if (mask > 0.0) c = mix(c, texture2D(map, vec2(0.302 + offset.x * 0.018, v)).rgb, mask);
        float r = distance(ray, sunDir);
        float warm = 1.0 - smoothstep(0.12, 0.52, sunDir.y);
        vec3 light = mix(vec3(1.0, 0.94, 0.76), vec3(1.0, 0.36, 0.085), warm);
        float visible = smoothstep(0.055, 0.14, sunDir.y);
        c = mix(c, c * vec3(1.0, 0.60, 0.37), warm * exp(-r * 2.2));
        c += light * (0.32 * exp(-r * 8.0) + 0.48 * exp(-r * 28.0)) * visible;
        vec3 disc = mix(vec3(1.6, 1.5, 1.16), vec3(1.7, 0.74, 0.11), warm);
        return mix(c, disc, visible * (1.0 - smoothstep(0.034, 0.037, r)));
      }
      void main() {
        vec3 ray = normalize(dir);
        float u = length(dir.xz) < 1e-5 ? 0.0 : atan(dir.x, -dir.z) / 6.2831853;
        float v = (dir.y / max(length(dir.xz), 1e-4) - BOTTOM) / HEIGHT;
        vec3 c;
        #ifdef SKY_TRANSITION
          // The uniform branches sample both panoramas only while the sky is changing.
          if (nightMix >= 1.0) {
            c = panorama(nightMap, u, v);
          } else {
            c = daylight(u, v, ray);
            if (nightMix > 0.0) c = mix(c, panorama(nightMap, u, v), nightMix);
          }
        #else
          c = nightMix > 0.0 ? panorama(map, u, v) : daylight(u, v, ray);
        #endif
        c = mix(c, mist, misty * (1.0 - smoothstep(0.12, 0.75, ray.y)));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new Mesh(new SphereGeometry(100, 32, 16), material);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}
