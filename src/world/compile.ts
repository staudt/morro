import type { Surface } from '../core/events';
import type { Vec3 } from '../core/math';
import { SKIES, TEXTURES } from '../data/textures';
import { layCableway, withClearings, type Route } from './cableway';
import type { ConvexSolid, Face } from './convex';
import type { Block, MapDef, MapEntity, SeaDef, TexSet, V3 } from './mapFormat';
import { plantForest, plantPalms, plantSolids, reach, type Footprint, type Forest, type Plant } from './scatter';
import { Ground } from './terrain';
import { Undergrowth } from './undergrowth';

/**
 * Turns a MapDef into the convex solids that both collision and rendering use. Pure: runs in Node.
 * Problems are collected rather than thrown, so an editor can show all of them at once.
 */
export interface CompiledMap {
  solids: ConvexSolid[];
  entities: MapEntity[];
  /** Drawn by the forest renderer. What can be hit of it is among the solids, without pictures. */
  forest?: Forest;
  /** The line of its cable car. Stations and pylons are among the solids, the cabins aren't: they move. */
  cableway?: Route;
  /** Its surface isn't a solid: bodies wade through and bullets go in. */
  sea?: SeaDef;
  /** Planted by hand, outside any forest. Their trunks are among the solids. */
  palms?: Plant[];
  errors: string[];
}

const DEFAULT_TEX = 'favela_concrete';
const DEFAULT_CYLINDER_SIDES = 12;
const EPS = 1e-6;

/** Where a block's local space sits in the world. */
interface Frame {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

type Side = 'top' | 'bottom' | 'px' | 'nx' | 'pz' | 'nz';
type P2 = [number, number];

/** Rounded so that faces which should be coplanar stay exactly so after rotation. */
const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0;

/** Yaw is counter-clockwise seen from above: +X turns towards -Z. */
function toWorld(f: Frame, x: number, y: number, z: number): Vec3 {
  const a = (f.yaw * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: round(f.x + x * c + z * s), y: round(f.y + y), z: round(f.z - x * s + z * c) };
}

function child(f: Frame, at: V3, yaw = 0): Frame {
  const p = toWorld(f, at[0], at[1], at[2]);
  return { x: p.x, y: p.y, z: p.z, yaw: f.yaw + yaw };
}

function texName(tex: Block['tex'], side: Side): string {
  if (tex === undefined) return DEFAULT_TEX;
  if (typeof tex === 'string') return tex;
  const vertical = side !== 'top' && side !== 'bottom';
  return tex[side] ?? (vertical ? tex.sides : undefined) ?? tex.all ?? DEFAULT_TEX;
}

/** One solid has one surface: what you mostly touch, so the top of a floor and the sides of a wall. */
function surfaceOf(b: Block, height: number): Surface {
  if (b.surface) return b.surface;
  const set: TexSet = typeof b.tex === 'string' ? { all: b.tex } : (b.tex ?? {});
  const name = set.all ?? (height <= 0.5 ? (set.top ?? set.sides) : (set.sides ?? set.top)) ?? DEFAULT_TEX;
  return TEXTURES[name] ?? 'concrete';
}

/** The side of the block's own box that an outline edge (counter-clockwise from above) faces. */
function sideOfEdge(a: P2, b: P2): Side {
  const nx = -(b[1] - a[1]);
  const nz = b[0] - a[0];
  if (Math.abs(nx) > Math.abs(nz)) return nx > 0 ? 'px' : 'nx';
  return nz > 0 ? 'pz' : 'nz';
}

function solid(b: Block, faces: Face[], height: number): ConvexSolid {
  const s: ConvexSolid = { faces, surface: surfaceOf(b, height) };
  if (b.collide === false) s.collide = false;
  if (b.blocksShots === false) s.blocksShots = false;
  if (b.gate) s.gate = b.gate;
  if (b.ground) s.terrain = true;
  return s;
}

function face(b: Block, side: Side, points: Vec3[]): Face {
  const f: Face = { points, tex: texName(b.tex, side) };
  if (b.texScale !== undefined) f.scale = b.texScale;
  if (b.texTurn && (side === 'top' || side === 'bottom')) f.turn = true;
  return f;
}

/** Vertical extrusion of a convex outline, given counter-clockwise from above in local x/z. `taper` scales its top, and 0 makes that a point. */
function extrude(b: Block, f: Frame, outline: P2[], y0: number, y1: number, taper = 1): ConvexSolid {
  const bottom = outline.map(([x, z]) => toWorld(f, x, y0, z));
  const top = outline.map(([x, z]) => toWorld(f, x * taper, y1, z * taper));
  const faces = outline.map((p, i) => {
    const j = (i + 1) % outline.length;
    return face(b, sideOfEdge(p, outline[j]), taper ? [bottom[i], bottom[j], top[j], top[i]] : [bottom[i], bottom[j], top[i]]);
  });
  if (taper) faces.push(face(b, 'top', top));
  faces.push(face(b, 'bottom', [...bottom].reverse()));
  return solid(b, faces, y1 - y0);
}

/** An extrusion lying along x: a ring at either end, the one at +x scaled by `taper` and lifted by `rise`. */
function lying(b: Block, f: Frame, [w, h, d]: V3, sides: number, taper: number, rise: number): ConvexSolid {
  // Turning the axes in a circle keeps the outline's sense, so the faces are made as in `extrude`.
  const ring = Array.from({ length: sides }, (_, i): P2 => {
    const a = ((i + 0.5) / sides) * 2 * Math.PI;
    return [(Math.cos(a) * d) / 2, (-Math.sin(a) * h) / 2];
  });
  const near = ring.map(([z, y]) => toWorld(f, -w / 2, h / 2 + y, z));
  const far = ring.map(([z, y]) => toWorld(f, w / 2, h / 2 + rise + y * taper, z * taper));
  const faces = ring.map((p, i) => {
    const j = (i + 1) % sides, up = (p[1] + ring[j][1]) / h, out = (p[0] + ring[j][0]) / d;
    const side: Side = Math.abs(up) > Math.abs(out) ? (up > 0 ? 'top' : 'bottom') : out > 0 ? 'pz' : 'nz';
    return face(b, side, taper ? [near[i], near[j], far[j], far[i]] : [near[i], near[j], far[i]]);
  });
  if (taper) faces.push(face(b, 'px', far));
  faces.push(face(b, 'nx', [...near].reverse()));
  return solid(b, faces, h);
}

function box(b: Block, f: Frame, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): ConvexSolid {
  return extrude(b, f, [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], y0, y1);
}

function ramp(b: Block, f: Frame, [w, h, d]: V3): ConvexSolid {
  const x = w / 2;
  const z = d / 2;
  const lowL = toWorld(f, -x, 0, z);
  const lowR = toWorld(f, x, 0, z);
  const backL = toWorld(f, -x, 0, -z);
  const backR = toWorld(f, x, 0, -z);
  const highL = toWorld(f, -x, h, -z);
  const highR = toWorld(f, x, h, -z);
  return solid(b, [
    face(b, 'top', [lowL, lowR, highR, highL]),
    face(b, 'nz', [backR, backL, highL, highR]),
    face(b, 'px', [lowR, backR, highR]),
    face(b, 'nx', [backL, lowL, highL]),
    face(b, 'bottom', [backL, backR, lowR, lowL]),
  ], h);
}

/**
 * Splits a wall face into solid rectangles [x0, x1, y0, y1]: slice at every opening edge, then join neighbouring
 * slices that have the same solid span.
 */
function wallPieces(length: number, height: number, holes: { x: number; y: number; w: number; h: number }[]) {
  const xs = [...new Set([0, length, ...holes.flatMap((o) => [o.x, o.x + o.w])].map(round))].sort((a, b) => a - b);
  const done: [number, number, number, number][] = [];
  let open = new Map<string, [number, number, number, number]>();
  for (let i = 0; i + 1 < xs.length; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]];
    const mid = (x0 + x1) / 2;
    const cuts = holes.filter((o) => mid > o.x && mid < o.x + o.w).sort((a, b) => a.y - b.y);
    const next = new Map<string, [number, number, number, number]>();
    const keep = (y0: number, y1: number) => {
      if (y1 - y0 <= EPS) return;
      const key = `${y0},${y1}`;
      const piece = open.get(key) ?? [x0, x1, y0, y1];
      piece[1] = x1;
      open.delete(key);
      next.set(key, piece);
    };
    let y = 0;
    for (const c of cuts) {
      keep(y, round(c.y));
      y = round(c.y + c.h);
    }
    keep(y, height);
    done.push(...open.values());
    open = next;
  }
  done.push(...open.values());
  return done;
}

function convexOutline(points: P2[]): P2[] | null {
  const n = points.length;
  if (n < 3) return null;
  let sign = 0;
  let turned = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const c = points[(i + 2) % n];
    const ux = b[0] - a[0];
    const uz = b[1] - a[1];
    const vx = c[0] - b[0];
    const vz = c[1] - b[1];
    const cross = ux * vz - uz * vx;
    if (Math.abs(cross) < EPS || (sign && Math.sign(cross) !== sign)) return null;
    sign = Math.sign(cross);
    turned += Math.atan2(cross, ux * vx + uz * vz);
  }
  // A star turns the same way at every corner too, but goes round more than once.
  if (Math.abs(Math.abs(turned) - 2 * Math.PI) > 1e-3) return null;
  // Counter-clockwise from above is a negative turn in x/z, because +Z points down the screen.
  return sign < 0 ? points : [...points].reverse();
}

function footprint(s: ConvexSolid): Footprint {
  const x = s.faces.flatMap((f) => f.points.map((p) => p.x)), z = s.faces.flatMap((f) => f.points.map((p) => p.z));
  return { x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) };
}

/** Needs only what stands in the map, so that parts of one can be compiled on their own. */
export function compileMap(def: Pick<MapDef, 'blocks' | 'entities'> & Partial<MapDef>): CompiledMap {
  const solids: ConvexSolid[] = [];
  const errors: string[] = [];
  const positive = (...v: number[]) => v.every((n) => Number.isFinite(n) && n > 0);

  const add = (b: Block, parent: Frame, where: string, stack: string[]) => {
    const fail = (msg: string) => errors.push(`${where}${b.note ? ` (${b.note})` : ''}: ${msg}`);
    const f = child(parent, b.at, b.yaw);

    if (b.shape === 'prefab') {
      const blocks = def.prefabs?.[b.name];
      if (!blocks) return fail(`unknown prefab '${b.name}'`);
      if (stack.includes(b.name)) return fail(`prefab cycle ${[...stack, b.name].join(' > ')}`);
      blocks.forEach((c, i) => add(c, f, `${where} > ${b.name} block ${i}`, [...stack, b.name]));
      return;
    }

    const names = b.tex === undefined ? [] : typeof b.tex === 'string' ? [b.tex] : Object.values(b.tex);
    for (const n of names) if (n !== '' && !(n in TEXTURES)) return fail(`unknown texture '${n}'`);
    if (b.texScale !== undefined && !positive(b.texScale)) return fail('texScale must be positive');

    if (b.shape === 'prism') {
      if (!positive(b.height)) return fail('height must be positive');
      const outline = convexOutline(b.points);
      if (!outline) return fail('prism outline is not convex');
      solids.push(extrude(b, f, outline, 0, b.height));
      return;
    }

    const [w, h, d] = b.size;
    if (!positive(w, h, d)) return fail('size must be positive');
    switch (b.shape) {
      case 'box':
        solids.push(box(b, f, -w / 2, w / 2, 0, h, -d / 2, d / 2));
        break;
      case 'ramp':
        solids.push(ramp(b, f, b.size));
        break;
      case 'stairs': {
        if (!Number.isInteger(b.steps) || b.steps < 1) return fail('steps must be a positive integer');
        for (let i = 0; i < b.steps; i++) {
          const z1 = d / 2 - (i * d) / b.steps;
          const z0 = d / 2 - ((i + 1) * d) / b.steps;
          solids.push(box(b, f, -w / 2, w / 2, 0, ((i + 1) * h) / b.steps, z0, z1));
        }
        break;
      }
      case 'wall': {
        const holes = b.openings;
        for (const [i, o] of holes.entries()) {
          if (!positive(o.w, o.h)) return fail(`opening ${i} must have a positive size`);
          if (o.x < -EPS || o.y < -EPS || o.x + o.w > w + EPS || o.y + o.h > h + EPS) return fail(`opening ${i} is out of range`);
          const clash = holes.findIndex((p, j) => j < i
            && o.x < p.x + p.w - EPS && p.x < o.x + o.w - EPS && o.y < p.y + p.h - EPS && p.y < o.y + o.h - EPS);
          if (clash >= 0) return fail(`openings ${clash} and ${i} overlap`);
        }
        for (const [x0, x1, y0, y1] of wallPieces(w, h, holes)) {
          solids.push(box(b, f, x0 - w / 2, x1 - w / 2, y0, y1, -d / 2, d / 2));
        }
        break;
      }
      case 'cylinder': {
        const sides = b.sides ?? DEFAULT_CYLINDER_SIDES;
        if (!Number.isInteger(sides) || sides < 3) return fail('sides must be 3 or more');
        if (b.taper !== undefined && !(b.taper >= 0)) return fail('taper must not be negative');
        if (b.lying) {
          solids.push(lying(b, f, b.size, sides, b.taper ?? 1, b.rise ?? 0));
          break;
        }
        // Half a step of offset puts flat faces, not corners, on the axes.
        const outline = Array.from({ length: sides }, (_, i): P2 => {
          const a = ((i + 0.5) / sides) * 2 * Math.PI;
          return [(Math.cos(a) * w) / 2, (-Math.sin(a) * d) / 2];
        });
        solids.push(extrude(b, f, outline, 0, h, b.taper));
        break;
      }
    }
  };

  const ground = def.forest && new Ground(def.cableway ? withClearings(def.forest, def.cableway) : def.forest);
  /** Height that things placed on the ground are lifted by. */
  const lift = (on: boolean | undefined, [x, , z]: V3) => (on && ground ? ground.height(x, z) : 0);
  def.blocks.forEach((b, i) => add(b, { x: 0, y: lift(b.onGround, b.at), z: 0, yaw: 0 }, `block ${i}`, []));

  const entities = def.entities.map((e): MapEntity => ({ ...e, at: [e.at[0], e.at[1] + lift(e.onGround, e.at), e.at[2]] }));

  // Goes over everything built so far, and before the forest, which leaves room for it.
  const line = def.cableway && layCableway(def.cableway, solids, entities, ground, errors);
  for (const p of line?.parts ?? []) p.blocks.forEach((b, i) => add(b, { x: p.at[0], y: p.at[1], z: p.at[2], yaw: p.yaw }, `cableway ${p.name} block ${i}`, []));

  let forest: Forest | undefined;
  if (ground) {
    const built = solids.filter((s) => s.collide !== false && s.blocksShots !== false).map(footprint).filter((f) => ground.touches(f));
    const plants = plantForest(ground, built, line?.route);
    for (const p of plants.slice(0, def.forest!.placed?.length)) {
      const { wide, tall } = reach(p.kind, p.scale);
      if (line && p.pos.y + tall > line.route.headroom(p.pos.x, p.pos.z, wide)) errors.push(`cableway: runs through the ${p.kind} at ${p.pos.x}, ${p.pos.z}`);
    }
    solids.push(...ground.solids(), ...plantSolids(plants));
    forest = { ground, plants, undergrowth: new Undergrowth(ground, plants) };
  }

  const palms = def.palms && plantPalms(def.palms);
  if (palms) solids.push(...plantSolids(palms));

  // Parts have neither a name nor a sky.
  if (def.sky !== undefined && !SKIES.includes(def.sky)) errors.push(`unknown sky '${def.sky}'`);
  if (def.name !== undefined && !def.entities.some((e) => e.type === 'player_start')) errors.push(`map '${def.name}': no player_start`);
  return { solids, entities: [...entities, ...(line?.lights ?? [])], ...(forest && { forest }), ...(line && { cableway: line.route }), ...(def.sea && { sea: def.sea }), ...(palms && { palms }), errors };
}
