import { v3, type Vec3 } from '../core/math';
import { SIZES } from '../data/enemies';
import type { Sim } from './sim';

/** Checks whether the player is close enough to block a release or can see a body at its entrance. */
export class Entrance {
  private readonly eye = v3();
  private readonly probe = v3();

  constructor(private readonly at: Vec3, private readonly clearance: number) {}

  exposed(sim: Sim): boolean {
    const { pos, eye } = sim.player, { at, probe } = this;
    if (Math.hypot(pos.x - at.x, pos.z - at.z) < this.clearance) return true;
    this.eye.x = pos.x;
    this.eye.y = pos.y + eye;
    this.eye.z = pos.z;
    const { halfWidth, height } = SIZES.man;
    probe.x = at.x;
    probe.y = at.y + height / 2;
    probe.z = at.z;
    if (sim.world.clear(this.eye, probe)) return true;
    // Check the silhouette at door edges as well as the centre.
    for (let i = 0; i < 8; i++) {
      probe.x = at.x + (i & 1 ? halfWidth : -halfWidth);
      probe.z = at.z + (i & 2 ? halfWidth : -halfWidth);
      probe.y = at.y + (i & 4 ? height : halfWidth);
      if (sim.world.clear(this.eye, probe)) return true;
    }
    return false;
  }
}
