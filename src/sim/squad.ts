import { v3, wrapAngle, type Vec3 } from '../core/math';
import { SQUAD as S } from '../data/humans';
import type { Militia } from './enemyMilitia';

/** What a few men share: where the player is, whose turn it is to run, and who goes around. */
export class Squad {
  readonly members: Militia[] = [];
  /** Where one of them last saw the player, and when. */
  readonly spot = v3();
  seenAt = -Infinity;
  /** Where the leader is heading on patrol. The formation is laid out along it. */
  heading: number;
  /** Those on the run to another place, and until when they may be. */
  private readonly running: { who: Militia; until: number }[] = [];
  private calledAt = -Infinity;

  constructor(first: Militia) {
    this.heading = first.yaw;
    this.members.push(first);
  }

  get leader(): Militia { return this.members.find((m) => m.alive) ?? this.members[0]; }
  get alive() {
    let n = 0;
    for (const m of this.members) if (m.alive) n++;
    return n;
  }

  /** Place in the formation, counting only the living. */
  rank(me: Militia) {
    let n = 0;
    for (const m of this.members) {
      if (m === me) break;
      if (m.alive) n++;
    }
    return n;
  }

  /** One of them sees the player: now they all know. */
  report(at: Vec3, time: number) {
    this.spot.x = at.x;
    this.spot.y = at.y;
    this.spot.z = at.z;
    this.seenAt = time;
  }

  /** Somebody else is on the run, so the others keep shooting. */
  covering(me: Militia, time: number) {
    this.tidy(time);
    return this.running.some((r) => r.who !== me);
  }

  /** May he leave his place now? `urgent`: he can't stay, whoever else is running. */
  mayRun(me: Militia, time: number, urgent: boolean): boolean {
    this.tidy(time);
    if (this.running.some((r) => r.who === me)) return true;
    return urgent || this.running.length < Math.max(1, Math.floor(this.alive * S.movers));
  }

  /** He runs. True when he should call out, so that the others, and the player, know. */
  run(me: Militia, time: number): boolean {
    this.stop(me);
    this.running.push({ who: me, until: time + S.runTime });
    if (this.alive < 2 || time - this.calledAt < S.callEvery) return false;
    this.calledAt = time;
    return true;
  }

  stop(me: Militia) {
    const i = this.running.findIndex((r) => r.who === me);
    if (i >= 0) this.running.splice(i, 1);
  }

  private tidy(time: number) {
    for (let i = this.running.length - 1; i >= 0; i--) {
      const { who, until } = this.running[i];
      if (!who.alive || who.state !== 'chase' || time > until) this.running.splice(i, 1);
    }
  }

  /** The one who goes around: the healthiest but the leader, as long as somebody stays to shoot. */
  get flanker(): Militia | null {
    const { leader } = this;
    let best: Militia | null = null;
    for (const m of this.members) if (m.alive && m !== leader && m.hp > (best?.hp ?? 0)) best = m;
    return best;
  }

  /** From the target, how far to the side of the others is this place? Radians, to either side, or NaN with nobody else around. */
  aside(me: Militia, target: Vec3, at: Vec3): number {
    let x = 0, z = 0;
    for (const m of this.members) {
      if (m === me || !m.alive) continue;
      const dx = m.pos.x - target.x, dz = m.pos.z - target.z, l = Math.hypot(dx, dz) || 1;
      x += dx / l;
      z += dz / l;
    }
    if (x === 0 && z === 0) return NaN;
    return wrapAngle(Math.atan2(at.x - target.x, at.z - target.z) - Math.atan2(x, z));
  }
}
