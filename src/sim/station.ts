import { copy3, v3, type Vec3 } from '../core/math';
import { BUDGETS } from '../data/budgets';
import { RAID } from '../data/raid';
import type { MapEntity } from '../world/mapFormat';
import { Militia } from './enemyMilitia';
import { Entrance } from './entrance';
import type { Sim } from './sim';
import type { Squad } from './squad';

const S = RAID.station;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

interface Duty {
  soldier: Militia;
  post: Vec3;
  sight: { time: number; at: Vec3 };
  radioAt: number;
  missingAt: number;
  response: boolean;
}

/** Only delayed reports set the search point. Player proximity can veto a departure. */
export class Station {
  private readonly gate: Entrance;
  private readonly at: Vec3;
  private readonly yard: Vec3;
  private readonly posts: Vec3[];
  private readonly roster: Duty[] = [];
  private next = 0;
  private repeatAt = 0;
  private expires = 0;
  private sendAt = 0;
  private readyAt = 0;
  private remaining = 0;
  private losses = 0;
  private team: Squad | null = null;
  private recalled = false;
  target: Vec3 | null = null;

  constructor(site: Extract<MapEntity, { type: 'station' }>) {
    this.at = v3(...site.at);
    this.yard = v3(...site.yard);
    this.posts = [v3(...site.bank), v3(...site.checkpoint)];
    this.gate = new Entrance(this.at, S.clearance);
  }

  reset(sim: Sim) {
    this.roster.length = 0;
    this.target = this.team = null;
    this.next = this.repeatAt = this.expires = this.sendAt = this.readyAt = this.remaining = this.losses = 0;
    this.recalled = false;
    for (const soldier of sim.enemies.list) {
      if (!(soldier instanceof Militia)) continue;
      // The airport's garrison answers to itself.
      if (distance(soldier.pos, this.yard) <= S.district) this.assign(soldier, this.postAt(soldier.pos), false);
    }
  }

  private postAt(at: Vec3) {
    for (const p of this.posts) if (distance(at, p) <= S.postRadius) return p;
    return this.yard;
  }

  private assign(soldier: Militia, post: Vec3, response: boolean) {
    const sight = soldier.senses.witness = { time: -Infinity, at: v3() };
    this.roster.push({ soldier, post, sight, radioAt: Infinity, missingAt: Infinity, response });
  }

  update(sim: Sim, time: number) {
    if (!this.recalled && time >= RAID.clock.dusk) {
      this.recalled = true;
      this.target = null;
      this.remaining = this.next = 0;
    }
    if (time < this.next) return;
    this.next = time + S.tick;
    if (this.recalled) {
      for (const { soldier, post, response } of this.roster) {
        if (!soldier.alive || (!response && post === this.yard)) continue;
        if (distance(soldier.pos, this.yard) > S.home || distance(soldier.search.lead, this.yard) > S.home) {
          soldier.deploy(this.yard, true);
        }
      }
      return;
    }
    if (this.target && time >= this.expires) {
      this.target = null;
      this.remaining = 0;
    }
    for (let i = this.roster.length - 1; i >= 0; i--) {
      const duty = this.roster[i];
      if (!duty.soldier.alive) {
        if (duty.missingAt === Infinity) duty.missingAt = time + S.missing;
        if (time < duty.missingAt) continue;
        this.losses++;
        if (this.losses === S.losses && this.target && (this.remaining || this.team?.alive)) {
          this.remaining += S.team - S.pair;
          this.sendAt = Math.max(this.sendAt, time + S.muster);
        }
        if (!this.target) this.receive(sim, time, duty.post, 'missing');
        this.roster.splice(i, 1);
        continue;
      }
      // Seeing somebody is no reason to call for a team. Being attacked is, and a team that is out keeps reporting.
      if (!duty.response && !duty.soldier.squad.troubled(sim.time)) duty.sight.time = -Infinity;
      if (duty.sight.time > -Infinity && duty.radioAt === Infinity) duty.radioAt = time + S.radio;
      if (time >= duty.radioAt && time >= this.repeatAt) {
        this.receive(sim, time, copy3(duty.sight.at), 'reported');
        this.repeatAt = time + S.repeat;
        for (const other of this.roster) {
          other.sight.time = -Infinity;
          other.radioAt = Infinity;
        }
      }
      if (duty.response && !this.target && distance(duty.soldier.pos, this.yard) > S.home) {
        duty.soldier.deploy(this.yard, false, true);
      }
    }
    if (this.target && this.remaining && time >= this.sendAt) this.send(sim, time, this.target);
  }

  private receive(sim: Sim, time: number, goal: Vec3, state: 'reported' | 'missing') {
    this.target = goal;
    this.expires = time + S.memory;
    sim.emit({ type: 'raid', state });
    if (this.team?.alive) {
      for (const m of this.team.members) m.deploy(goal, false);
      for (const duty of this.roster) {
        if (duty.response && duty.soldier.alive) duty.post = this.postAt(goal);
      }
    } else if (!this.remaining) {
      this.team = null;
      this.sendAt = Math.max(this.readyAt, time + S.muster);
      this.remaining = this.losses >= S.losses ? S.team : S.pair;
    }
  }

  private send(sim: Sim, time: number, goal: Vec3) {
    this.sendAt = time + S.retry;
    if (sim.enemies.alive >= BUDGETS.step.enemies || this.gate.exposed(sim) ||
        distance(sim.player.pos, this.yard) < S.clearance) return;
    const yaw = Math.atan2(this.at.x - goal.x, this.at.z - goal.z);
    const m = sim.enemies.spawn('militia', this.at, yaw, { hunting: false, exact: true, squad: this.team });
    if (!(m instanceof Militia)) return;
    if (!this.team) sim.emit({ type: 'raid', state: 'dispatch' });
    this.team = m.squad;
    this.assign(m, this.postAt(goal), true);
    m.deploy(goal, false);
    this.remaining--;
    this.sendAt = time + S.spacing;
    this.readyAt = time + S.cooldown;
  }
}
