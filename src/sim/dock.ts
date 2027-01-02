import { clamp, copy3, v3, type Vec3 } from '../core/math';
import { MOVEMENT } from '../data/movement';
import { RAID } from '../data/raid';
import { boxSolid, type ConvexSolid } from '../world/convex';
import { CollisionWorld, TRACE_EPSILON, type Mover } from '../world/trace';
import type { Player } from './player';

const { boat: B, train: T } = RAID;
/** Thickness of a hull, a floor or a wall, and how much lower than the deck feet still count as on it. */
const THICK = 0.5, WALL = 0.1, UNDER = 0.15;
/** Nobody gets higher above the deck than this without having left. */
const ABOVE = 5;
/** Between platform and train. */
const GAP = 0.2;
/** Top of the train's closed side, and how far its seats reach in from the back. */
const SILL = 1.04, SEAT = { height: 0.48, depth: 0.5 };

/** How near the edges somebody may land, and how far in front of the train's door they line up. */
const EDGE = 0.4, QUEUE = 0.8;

/** How a pursuer goes on: along the paths, in a straight line, or by climbing or jumping over. */
export type Way = 'path' | 'walk' | 'climb';

/** A box around the docked vehicle's origin. */
const solid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, open = false): ConvexSolid =>
  ({ ...boxSolid(v3(x0, y0, z0), v3(x1, y1, z1), '', 'metal'), ...(open && { blocksShots: false }) });

/**
 * A boat or train that can be walked onto while it waits. It is made once, when the map opens: docking only adds its shape to the
 * world and takes away the barrier that otherwise keeps bodies out of its berth.
 */
export class Dock {
  private readonly mover: Mover;
  private readonly gate: number;
  private readonly min = v3(Infinity, Infinity, Infinity);
  private readonly max = v3(-Infinity, -Infinity, -Infinity);

  constructor(private readonly world: CollisionWorld, name: string, private readonly shore: Vec3, private readonly boat?: Vec3, train?: Vec3) {
    const pos = copy3((boat ?? train)!), { min, max } = this;
    this.gate = world.solids.findIndex((s) => s.gate === name);
    if (this.gate >= 0) {
      for (const { points } of world.solids[this.gate].faces) {
        for (const p of points) {
          for (const k of ['x', 'y', 'z'] as const) {
            min[k] = Math.min(min[k], p[k]);
            max[k] = Math.max(max[k], p[k]);
          }
        }
      }
    }
    const solids = boat ? [
      solid(-B.beam, B.beam, B.deck - 2 * THICK, B.deck, B.bow, B.stern),
      solid(-B.cabin.beam, B.cabin.beam, B.deck, B.cabin.roof, B.cabin.from, B.cabin.to),
      // The berth has no ground, so nobody may slip in between the boat and its edges.
      ...(this.gate < 0 ? [] : [solid(min.x - pos.x, max.x - pos.x, B.deck - THICK, B.deck, min.z - pos.z, max.z - pos.z)]),
    ] : [
      solid(-T.length, T.length, -THICK, 0, -T.width, T.width),
      solid(-T.length, T.length, T.height, T.height + WALL, -T.width, T.width),
      solid(-T.length, T.length, 0, T.height, T.width - WALL, T.width),
      solid(-T.length, T.length, 0, SEAT.height, T.width - SEAT.depth, T.width),
      ...[-1, 1].flatMap((side) => {
        const at = (a: number, b: number): [number, number] => (side < 0 ? [-b, -a] : [a, b]);
        return [
          solid(...at(T.length - WALL, T.length), 0, T.height, -T.width, T.width),
          solid(...at(T.door, T.length), 0, SILL, -T.width, WALL - T.width),
          // Windows without glass.
          solid(...at(T.door, T.length), SILL, T.height, -T.width, WALL - T.width, true),
        ];
      }),
    ];
    this.mover = { shape: new CollisionWorld(solids), pos };
  }

  /** Firm ground next to it. Where the signal is given, unless the boat lies right on top of that. */
  get beside(): Vec3 {
    const { shore } = this, { pos } = this.mover, z = shore.z - pos.z;
    if (!this.boat || z < B.bow - EDGE || z > B.stern + EDGE || Math.abs(shore.x - pos.x) > B.beam + EDGE) return shore;
    return v3(pos.x + B.beam + 2 * EDGE, shore.y, shore.z);
  }

  /** Are these feet on it? */
  holds(p: Vec3) {
    const { pos } = this.mover, x = Math.abs(p.x - pos.x), y = p.y - pos.y, z = p.z - pos.z;
    if (this.boat) return x <= B.beam && z >= B.bow && z <= B.stern && y > B.deck - UNDER && y < B.deck + ABOVE;
    // The gap to the platform counts too: whoever stands in the doorway is on it.
    return x < T.length && z > -T.width - GAP && z < T.width && y > -UNDER && y < T.height;
  }

  /**
   * No path knows the boat or the train, so this says how somebody at `from` gets to a player on board: `out` is where to go next.
   * Null: as usual.
   */
  way(from: Vec3, player: Vec3, out: Vec3): Way | null {
    const { pos } = this.mover, x = from.x - pos.x, z = from.z - pos.z, aboard = this.holds(from);
    if (!this.boat) {
      out.y = pos.y;
      if (aboard) {
        out.x = player.x;
        out.z = player.z;
        return 'walk';
      }
      const facing = Math.abs(x) < T.door - EDGE && z > -T.width - 2 * QUEUE;
      out.x = pos.x;
      out.z = facing ? pos.z : pos.z - T.width - QUEUE;
      return facing ? 'walk' : 'path';
    }
    const { cabin } = B, roof = pos.y + cabin.roof, middle = (cabin.from + cabin.to) / 2;
    if (aboard) {
      // Over the roof when the cabin is in between, and off it by walking on.
      if (from.y > roof - UNDER || (player.y < roof - UNDER && z < middle === player.z - pos.z < middle)) {
        out.x = player.x;
        out.y = player.y;
        out.z = player.z;
        return 'walk';
      }
      out.x = pos.x + clamp(x, EDGE - cabin.beam, cabin.beam - EDGE);
      out.y = roof;
      out.z = pos.z + clamp(z, cabin.from + EDGE, cabin.to - EDGE);
      return 'climb';
    }
    out.x = pos.x + clamp(x, EDGE - B.beam, B.beam - EDGE);
    out.y = pos.y + B.deck;
    out.z = pos.z + (z < middle ? clamp(z, B.bow + EDGE, cabin.from - EDGE) : clamp(z, cabin.to + EDGE, B.stern - EDGE));
    return Math.hypot(out.x - from.x, out.z - from.z) < B.leap ? 'climb' : null;
  }

  open() {
    const { movers } = this.world;
    if (!movers.includes(this.mover)) movers.push(this.mover);
    if (this.gate >= 0) this.world.setOpen(this.gate, true);
  }

  /** It leaves. Whoever stands in the gateway is put back ashore, before the barrier closes around them. */
  close(player?: Player) {
    const { movers } = this.world, i = movers.indexOf(this.mover);
    if (i < 0) return;
    movers.splice(i, 1);
    if (this.gate < 0) return;
    this.world.setOpen(this.gate, false);
    if (player) this.ashore(player);
  }

  private ashore(player: Player) {
    const { min, max } = this, { pos } = this.mover, p = player.pos, half = MOVEMENT.hull.halfWidth + TRACE_EPSILON;
    if (p.y >= max.y || p.y + player.height <= min.y) return;
    // Land lies where the signal is given.
    const west = Math.abs(this.shore.x - pos.x) > Math.abs(this.shore.z - pos.z);
    const inside = (k: 'x' | 'z') => p[k] + half > min[k] && p[k] - half < Math.max(max[k], pos[k] + (k === 'z' ? T.width : B.beam));
    if (!inside('x') || !inside('z')) return;
    if (west) player.carry(min.x - half - p.x, 0, 0);
    else player.carry(0, 0, min.z - half - p.z);
  }
}
