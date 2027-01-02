import type { Surface } from '../core/events';
import type { Vec3 } from '../core/math';

/** One flat polygon of a solid, counter-clockwise seen from outside. */
export interface Face {
  points: Vec3[];
  /** Texture name in public/textures, without extension. '' is never drawn (still collides). */
  tex: string;
  /** Metres covered by one texture repeat. Default 2. */
  scale?: number;
  /** The picture is turned a quarter. Floors only. */
  turn?: boolean;
}

/**
 * A closed convex polyhedron: the only thing collision knows about. The map compiler turns blocks into these and
 * both the render meshes and the collision planes are derived from the same faces.
 */
export interface ConvexSolid {
  /** A piece of open ground: such pieces join without gaps and never overhang. Lets navigation skip checks where there is nothing else. */
  terrain?: boolean;
  faces: Face[];
  surface: Surface;
  /** Default true. False: drawn only. */
  collide?: boolean;
  /** Default true. False: bullets and sight pass (railings, fences). Bodies still collide. */
  blocksShots?: boolean;
  /** Name of the exit whose ride takes its place while it is docked. */
  gate?: string;
}

/** An invisible wall at the edge of a map. It only stops bodies: it takes no light away, and its top is not a floor. */
export const isEdge = (s: ConvexSolid) => s.blocksShots === false && s.faces.every((f) => !f.tex);

/** Axis-aligned box from two corners. */
export function boxSolid(min: Vec3, max: Vec3, tex = 'favela_concrete', surface: Surface = 'concrete'): ConvexSolid {
  const { x: a, y: b, z: c } = min;
  const { x: d, y: e, z: f } = max;
  const p = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
  const quad = (...points: Vec3[]): Face => ({ points, tex });
  return {
    surface,
    faces: [
      quad(p(a, b, f), p(d, b, f), p(d, e, f), p(a, e, f)), // +Z
      quad(p(d, b, c), p(a, b, c), p(a, e, c), p(d, e, c)), // -Z
      quad(p(d, b, f), p(d, b, c), p(d, e, c), p(d, e, f)), // +X
      quad(p(a, b, c), p(a, b, f), p(a, e, f), p(a, e, c)), // -X
      quad(p(a, e, f), p(d, e, f), p(d, e, c), p(a, e, c)), // +Y
      quad(p(a, b, c), p(d, b, c), p(d, b, f), p(a, b, f)), // -Y
    ],
  };
}
