import { v3, type Vec3 } from '../core/math';
import { ARENA } from '../data/arena';
import { WAVES } from '../data/waves';
import type { Enemy } from './enemy';
import { ENEMIES, SIZES, type BodySize, type EnemyKind } from '../data/enemies';
import { FlowField } from '../world/nav';
import type { Sim } from './sim';

/** Sends enemies at the player: from somewhere they can walk from, not too near, and out of sight. */
export class Arena {
  private readonly fields: Record<BodySize, FlowField>;

  constructor(private readonly sim: Sim) {
    const { man, giant } = sim.enemies.ways;
    this.fields = { man: new FlowField(man.nav, ARENA.farthest), giant: new FlowField(giant.nav, ARENA.farthest) };
  }

  /** From all sides, or from one when `together`. Returns how many found a place. */
  spawn(kind: EnemyKind, count: number, together = false): number {
    const room = Math.min(count, ARENA.maxAlive - this.sim.enemies.alive);
    if (together && room > 0) return room - this.squad(Array<EnemyKind>(room).fill(kind)).length;
    let placed = 0;
    if (room > 0) this.measure(kind);
    while (placed < room && this.place(kind)) placed++;
    return placed;
  }

  /** A group from one side. Returns those who found no place. */
  squad(kinds: readonly EnemyKind[]): EnemyKind[] {
    let first: Enemy | null = null;
    for (const kind of kinds) this.measure(kind);
    return kinds.filter((kind) => {
      const e = this.place(kind, first?.pos);
      first ??= e;
      return !e;
    });
  }

  /** Walking distances to where the player is now. */
  private measure(kind: EnemyKind) {
    const field = this.fields[ENEMIES[kind].size];
    field.setGoal(this.sim.player.pos);
    field.finish();
  }

  private place(kind: EnemyKind, near?: Vec3): Enemy | null {
    const { rng, player, enemies } = this.sim;
    const { size } = ENEMIES[kind];
    const { nav } = enemies.ways[size];
    const field = this.fields[size];
    const at = v3(), chest = v3();
    const eye = v3(player.pos.x, player.pos.y + player.eye, player.pos.z);
    for (let tries = 0; tries < ARENA.tries; tries++) {
      const node = nav.nodeNear(near ?? player.pos, near ? WAVES.together : ARENA.farthest, rng);
      if (node < 0) continue;
      nav.position(node, at);
      if (near && Math.hypot(at.x - near.x, at.y - near.y, at.z - near.z) > WAVES.together) continue;
      if (!nav.roomy(node)) continue;
      const far = field.distance(at);
      if (far < ARENA.nearest || far > ARENA.farthest) continue;
      chest.x = at.x;
      chest.y = at.y + SIZES[size].height * 0.67;
      chest.z = at.z;
      // The last tries accept a visible spot rather than nothing.
      if (tries < ARENA.tries * 0.7 && this.sim.sees(eye, chest)) continue;
      const yaw = Math.atan2(at.x - player.pos.x, at.z - player.pos.z);
      const e = enemies.spawn(kind, at, yaw, { hunting: true });
      if (e) return e;
    }
    return null;
  }
}
