import { v3 } from '../core/math';
import { ARENA } from '../data/arena';
import type { EnemyKind } from '../data/enemies';
import { FlowField } from '../world/nav';
import type { Sim } from './sim';

/**
 * Sends enemies at the player in the practice arena: somewhere they can walk from, not too near, and out of sight.
 * Waves with pacing replace this in round 4.
 */
export class Arena {
  private readonly field: FlowField;

  constructor(private readonly sim: Sim) {
    this.field = new FlowField(sim.nav);
  }

  /** Returns how many found a place. */
  spawn(kind: EnemyKind, count: number): number {
    const { nav, rng, player, world, enemies } = this.sim;
    const room = Math.min(count, ARENA.maxAlive - enemies.alive);
    if (room <= 0) return 0;
    this.field.setGoal(player.pos);
    this.field.finish();
    const at = v3(), chest = v3();
    const eye = v3(player.pos.x, player.pos.y + player.eye, player.pos.z);
    let placed = 0;
    for (let tries = 0; tries < ARENA.tries && placed < room; tries++) {
      const node = rng.int(0, nav.size - 1);
      if (!nav.roomy(node)) continue;
      nav.position(node, at);
      const far = this.field.distance(at);
      if (far < ARENA.nearest || far > ARENA.farthest) continue;
      chest.x = at.x;
      chest.y = at.y + 1.2;
      chest.z = at.z;
      // The last tries accept a visible spot rather than nothing.
      if (tries < ARENA.tries * 0.7 && world.clear(eye, chest)) continue;
      const yaw = Math.atan2(at.x - player.pos.x, at.z - player.pos.z);
      if (enemies.spawn(kind, at, yaw, { hunting: true })) placed++;
    }
    return placed;
  }
}
