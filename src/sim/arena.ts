import { v3 } from '../core/math';
import { ARENA } from '../data/arena';
import { ENEMIES, SIZES, type BodySize, type EnemyKind } from '../data/enemies';
import { FlowField } from '../world/nav';
import type { Sim } from './sim';

/**
 * Sends enemies at the player in the practice arena: somewhere they can walk from, not too near, and out of sight.
 * Waves with pacing replace this in round 4.
 */
export class Arena {
  private readonly fields: Record<BodySize, FlowField>;

  constructor(private readonly sim: Sim) {
    const { man, giant } = sim.enemies.ways;
    this.fields = { man: new FlowField(man.nav), giant: new FlowField(giant.nav) };
  }

  /** Returns how many found a place. */
  spawn(kind: EnemyKind, count: number): number {
    const { rng, player, world, enemies } = this.sim;
    const { size } = ENEMIES[kind];
    const { nav } = enemies.ways[size];
    const field = this.fields[size];
    const room = Math.min(count, ARENA.maxAlive - enemies.alive);
    if (room <= 0) return 0;
    field.setGoal(player.pos);
    field.finish();
    const at = v3(), chest = v3();
    const eye = v3(player.pos.x, player.pos.y + player.eye, player.pos.z);
    let placed = 0;
    for (let tries = 0; tries < ARENA.tries && placed < room; tries++) {
      const node = rng.int(0, nav.size - 1);
      if (!nav.roomy(node)) continue;
      nav.position(node, at);
      const far = field.distance(at);
      if (far < ARENA.nearest || far > ARENA.farthest) continue;
      chest.x = at.x;
      chest.y = at.y + SIZES[size].height * 0.67;
      chest.z = at.z;
      // The last tries accept a visible spot rather than nothing.
      if (tries < ARENA.tries * 0.7 && world.clear(eye, chest)) continue;
      const yaw = Math.atan2(at.x - player.pos.x, at.z - player.pos.z);
      if (enemies.spawn(kind, at, yaw, { hunting: true })) placed++;
    }
    return placed;
  }
}
