import { v3, type Vec3 } from '../core/math';
import { SEARCH } from '../data/enemies';
import type { Enemy } from './enemy';
import type { SimContext } from './types';

type Mode = 'turn' | 'go' | 'look' | 'wander';

/** Looking for the player: turn towards the clue, walk there, look around, wander nearby. Also what they do when it is over. */
export class EnemySearch {
  /** The latest clue: a sound, a glimpse or the place where the player vanished. */
  readonly lead = v3();
  leadAt = -Infinity;
  mode: Mode = 'look';
  /** Running there: it has just been shot, or lost sight of the player. */
  hurry = false;
  private time = 0;
  private wait = 0;
  private stuck = 0;
  private scanFrom = 0;
  private readonly spot = v3();

  constructor(private readonly ctx: SimContext, private readonly me: Enemy) {}

  /** `turn`: stop and look that way first, with a reaction time. */
  start(at: Vec3, turn: boolean, react: number, hurry = false) {
    this.follow(at);
    this.hurry = hurry;
    this.enter(turn ? 'turn' : 'go');
    this.wait = react;
    this.me.guide.reset();
  }

  /** A newer clue in the same place, or while already on the way. */
  follow(at: Vec3) {
    this.lead.x = at.x;
    this.lead.y = at.y;
    this.lead.z = at.z;
    this.leadAt = this.ctx.time;
  }

  private enter(mode: Mode) {
    this.mode = mode;
    this.time = this.stuck = 0;
  }

  lookAround() {
    this.enter('look');
    this.wait = this.ctx.rng.range(...(this.me.senses.awareness === 'calm' ? SEARCH.rest : SEARCH.look));
    this.scanFrom = this.me.yaw;
    this.hurry = false;
  }

  update(dt: number) {
    const { me, spot } = this;
    this.time += dt;
    if (this.mode === 'look') {
      // Sweep the view from side to side around the bearing it arrived on.
      const calm = me.senses.awareness === 'calm' ? SEARCH.calmScan : 1;
      me.turnTo(this.scanFrom + Math.sin(this.time * SEARCH.scanRate * calm) * SEARCH.scan * calm, dt, 0.5);
      if (this.time >= this.wait) this.pickSpot();
      return;
    }
    if (this.mode === 'turn') {
      if (this.time < this.wait) return;
      me.turnTo(Math.atan2(me.pos.x - this.lead.x, me.pos.z - this.lead.z), dt, 0.6);
      if (this.time >= this.wait + SEARCH.turn) this.enter('go');
      return;
    }
    const wander = this.mode === 'wander';
    const goal = wander ? spot : this.lead;
    const flat = Math.hypot(goal.x - me.pos.x, goal.z - me.pos.z);
    this.stuck = me.body.moved < dt * 0.15 ? this.stuck + dt : 0;
    if ((flat < SEARCH.arrive && Math.abs(goal.y - me.pos.y) < 1.2) || this.stuck > SEARCH.stuck) {
      this.lookAround();
      return;
    }
    const { guide, def } = me;
    // Wandering only goes where a straight line leads, so a crowd doesn't need a path each.
    if (wander) {
      const l = flat || 1;
      me.walk((goal.x - me.pos.x) / l, (goal.z - me.pos.z) / l, def.wanderSpeed);
      return;
    }
    guide.look(dt, goal, 1, 0.5);
    // A direct walk ignores the field. Don't queue a map-wide search for a visible clue.
    guide.steer(dt, goal, guide.direct ? me.ways.field : me.ways.points.get(goal, this.ctx.time));
    if (guide.lost || guide.arrived) this.lookAround();
    else me.walk(guide.dirX, guide.dirZ, me.speed * (this.hurry ? 1 : def.searchSpeed));
  }

  /** Pick somewhere near the lead that can be walked to, or keep looking. */
  private pickSpot() {
    const { me, spot, lead, ctx: { rng } } = this;
    for (let i = 0; i < 4; i++) {
      const a = rng.range(-Math.PI, Math.PI), r = rng.range(...SEARCH.wander);
      spot.x = lead.x + Math.cos(a) * r;
      spot.y = me.pos.y;
      spot.z = lead.z + Math.sin(a) * r;
      if (Math.hypot(spot.x - me.pos.x, spot.z - me.pos.z) < SEARCH.wander[0] || me.shuns(spot) || !me.guide.walkable(spot, 1)) continue;
      this.enter('wander');
      return;
    }
    this.lookAround();
  }
}
