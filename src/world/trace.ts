// CONTRACT STUB. Owned by the movement agent, which replaces the bodies and keeps the exported signatures.
import type { Vec3 } from '../core/math';
import type { Surface } from '../core/events';
import type { ConvexSolid } from './convex';

export interface TraceHit {
  hit: boolean;
  /** 0..1 along the segment where the box (or point) stops, already backed off a hair from the surface. */
  fraction: number;
  /** Position of the box centre (or point) at `fraction`. */
  end: Vec3;
  /** Outward normal of the surface that stopped it. */
  normal: Vec3;
  surface: Surface;
  /** Index into the solids array, or -1. */
  solid: number;
  startSolid: boolean;
}

export const newHit = (): TraceHit => ({
  hit: false, fraction: 1, end: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, surface: 'concrete', solid: -1, startSolid: false,
});

export class CollisionWorld {
  constructor(readonly solids: readonly ConvexSolid[]) {}
  /** Sweep an axis-aligned box, given by its CENTRE and half extents, from a to b. */
  sweep(_a: Vec3, _b: Vec3, _half: Vec3, _out: TraceHit): TraceHit { throw new Error('stub'); }
  /** Thin ray for bullets and sight. Skips solids with blocksShots === false. */
  ray(_a: Vec3, _b: Vec3, _out: TraceHit): TraceHit { throw new Error('stub'); }
  /** Does a box at this centre touch any colliding solid? */
  overlaps(_center: Vec3, _half: Vec3): boolean { throw new Error('stub'); }
  /** True when nothing blocks sight between two points. */
  clear(_a: Vec3, _b: Vec3): boolean { throw new Error('stub'); }
}
