import { lerp, type Vec3 } from '../core/math';
import { RAID } from '../data/raid';
import type { Enemy } from './enemy';
import { Possessed } from './enemyPossessed';
import type { Nest } from './nest';
import type { Sim } from './sim';

const A = RAID.answer, N = RAID.nest;

/** A value between those of `A.at`, by how dark it is. */
function byTime(values: readonly number[], time: number): number {
  const { at } = A;
  let i = 1;
  while (i < at.length - 1 && time > at[i]) i++;
  return lerp(values[i - 1], values[i], Math.min(1, Math.max(0, (time - at[i - 1]) / (at[i] - at[i - 1]))));
}

/** How many possessed a call keeps busy at this time of the raid. */
export const wanted = (time: number) => Math.round(byTime(A.wanted, time));

/** Possessed that come out of the nearest nests to answer a called ride, as many as are missing from those already on their way. */
export class Summons {
  private readonly sent: Possessed[] = [];
  /** Nests in reach of the call, nearest first. */
  private readonly near: Nest[] = [];
  private call: { readonly pos: Vec3 } | null = null;
  private from: Nest | null = null;
  private turn = 0;
  private remaining = 0;
  private next = 0;

  constructor(private readonly nests: readonly Nest[]) {}

  reset() {
    this.sent.length = this.near.length = 0;
    this.call = this.from = null;
    this.turn = this.remaining = this.next = 0;
  }

  update(sim: Sim, time: number, call: { readonly pos: Vec3 } | null) {
    if (!this.nests.length) return;
    if (call !== this.call) this.start(call, time);
    if (!call || time < this.next) return;
    if (!this.from) {
      this.remaining = Math.min(A.group, wanted(time) - this.responding(sim, call.pos));
      this.from = this.remaining > 0 ? this.pick(sim) : null;
      if (this.from) this.from.warn(sim);
      this.next = time + (this.from ? N.warning : A.retry);
      return;
    }
    // The player may have come to the door since the warning.
    const walker = this.from.ready(sim) ? this.from.release(sim, call.pos) : null;
    if (walker instanceof Possessed) this.sent.push(walker);
    else this.remaining = 0;
    if (walker && --this.remaining > 0) {
      this.next = time + N.spacing;
      return;
    }
    this.from = null;
    this.next = time + (walker ? byTime(A.interval, time) : A.retry);
  }

  private start(call: { readonly pos: Vec3 } | null, time: number) {
    this.call = call;
    this.from = null;
    this.next = time + A.delay;
    for (let i = this.sent.length - 1; i >= 0; i--) {
      if (this.sent[i].alive) this.sent[i].answer(call?.pos ?? null);
      else this.sent.splice(i, 1);
    }
    this.near.length = this.turn = 0;
    if (!call) return;
    const far = ({ at }: Nest) => Math.hypot(at.x - call.pos.x, at.z - call.pos.z);
    this.near.push(...this.nests.filter((n) => far(n) <= A.range).sort((a, b) => far(a) - far(b)).slice(0, A.nests));
  }

  /** The nests take turns. One the player is watching is passed over. */
  private pick(sim: Sim): Nest | null {
    for (let i = 0; i < this.near.length; i++) {
      const nest = this.near[this.turn++ % this.near.length];
      if (nest.ready(sim)) return nest;
    }
    return null;
  }

  private responding(sim: Sim, at: Vec3): number {
    let n = 0;
    for (const e of sim.enemies.list) if (e.def.faction === 'possessed' && e.alive && !e.dormant && this.comes(e, at)) n++;
    return n;
  }

  /** Was it sent, is it fighting there, or has it gone to look by itself? */
  private comes(e: Enemy, at: Vec3): boolean {
    if (e instanceof Possessed && e.answering) return true;
    if (!e.roused && e.senses.awareness === 'calm') return false;
    const p = e.roused ? e.pos : e.search.lead;
    return Math.hypot(p.x - at.x, p.z - at.z) <= A.near;
  }
}
