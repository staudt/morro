import { copy3, v3, type Vec3 } from '../core/math';
import { CONTAINERS } from '../data/loot';
import { ENEMY_CLIPS } from '../data/enemies';
import { PROWL as P } from '../data/humans';
import type { Enemy } from './enemy';
import { Human } from './enemyHuman';
import { emptyOut, type Container } from './raid';
import type { Damage } from './types';

/** Seconds between looking for possessed to stay away from, and between tries to find a hiding place. */
const WARY_EVERY = 0.3;
const RETRY = 0.5, RETRY_RUNNING = 0.15;
/** By now he knows the way to a new hiding place, seconds. */
const PATH_TIME = 0.25;
/** Added to the score of places that can be seen. More than any other score. */
const IN_THE_OPEN = 1000;
/** This close to a place counts as being there. */
const THERE = 0.45;

/**
 * Roams from container to container and takes what is in them. When he notices somebody he makes no sound and hides near their way.
 * He shoots only at an advantage: from hiding, or in the back. Found or hit he runs, and fights only when he can't get away.
 * Keeps out of the way of the possessed.
 */
export class Scavenger extends Human {
  private errand: 'stroll' | 'go' | 'search' | 'flee' = 'stroll';
  private until = this.ctx.time + this.ctx.rng.range(1, P.rest[1]);
  private box: Container | null = null;
  private readonly front = v3();
  private readonly refused = new Set<Container>();
  private emptied = 0;
  private rattleIn = 0;
  // Otherwise every scavenger scans the whole population on the same tick.
  private waryIn = this.roll * WARY_EVERY;

  /** Where he hides, or is on the way to. */
  private spot: Vec3 | null = null;
  private lookAgainAt = 0;
  /** When he chose it, and last had one. */
  private choseAt = 0;
  private hadAt = -Infinity;
  /** Is there, and how long he has been and will be. */
  private lying = false;
  private waited = 0;
  private patience = 0;
  /** Seconds the target has had him in view, up to `P.found`, and has been in sight while looking elsewhere. */
  private watched = 0;
  private turned = 0;
  private seenAt = -Infinity;
  /** Runs to the next hiding place rather than creeping there, and how long they have kept him in sight meanwhile. */
  private dash = false;
  private chased = 0;
  /** Seconds they have been right on his heels. */
  private pressed = 0;
  /** Stays away from them until then. */
  private shyUntil = -Infinity;

  protected get quiet() { return true; }
  /** He knows how to move: only running and shooting give him away. */
  get low() { return this.state !== 'attack' && !this.anim.clip.endsWith('Run'); }
  /** Goes on emptying containers wherever the player is. */
  get rests() { return false; }
  private get shy() { return this.ctx.time < this.shyUntil; }

  protected wants(foe: Enemy, dist: number): boolean {
    return foe.def.faction !== 'possessed' || (foe.rival === this && dist < P.cornered);
  }

  protected stance(gait: 'Idle' | 'Walk' | 'Run'): string {
    if (gait === 'Idle' && this.state === 'idle' && this.errand === 'search') return 'Loot';
    if (gait === 'Idle' && (this.lying || !this.roams)) return this.gun.prefix + 'Hide';
    if (gait === 'Walk' && this.state !== 'idle') return this.gun.prefix + 'Sneak';
    return super.stance(gait);
  }

  update(dt: number) {
    this.lying = false;
    if ((this.waryIn -= dt) <= 0) {
      this.waryIn += WARY_EVERY;
      if (this.alive && this.state === 'idle') this.beWary();
    }
    super.update(dt);
  }

  hurt(d: Damage): boolean {
    this.bolt();
    return super.hurt(d);
  }

  /** They know where he is: off to somewhere else. */
  private bolt() {
    this.shyUntil = this.ctx.time + P.shy;
    this.watched = this.turned = 0;
    // Already on the way.
    if (this.dash && this.spot && !this.atPost(this.spot)) return;
    if (!this.dash) this.chased = 0;
    this.dash = true;
    this.spot = null;
    this.lookAgainAt = 0;
  }

  // Going about his business ---------------------------------------------------------------------------------------

  protected calm(dt: number) {
    const { ctx, box } = this;
    if (!this.roams) return;
    if (this.errand === 'stroll') {
      if (ctx.time < this.until) return super.calm(dt);
      return this.choose();
    }
    if (this.errand === 'flee') {
      if (!this.spot || ctx.time > this.until || this.goTo(dt, this.spot, this.dash ? this.speed : this.def.wanderSpeed) === 'lost') return this.stroll();
      return;
    }
    if (!box || box.searched) return this.stroll();
    if (this.errand === 'go') {
      const got = this.goTo(dt, this.front, this.def.wanderSpeed);
      if (got === 'lost' || ctx.time > this.until) {
        this.refused.add(box);
        return this.stroll();
      }
      if (got !== 'there') return;
      this.errand = 'search';
      this.until = ctx.time + CONTAINERS[box.kind].time * P.slower + P.fumble;
      this.rattleIn = 0;
    }
    this.lying = false;
    this.turnTo(Math.atan2(this.pos.x - box.pos.x, this.pos.z - box.pos.z), dt);
    if ((this.rattleIn -= dt) <= 0) {
      this.rattleIn += 1.1;
      this.say('search', P.noise, 0.9, 0.7, 0.7);
    }
    if (ctx.time < this.until) return;
    this.carried.push(...emptyOut(box));
    this.emptied++;
    this.stroll();
  }

  private stroll() {
    this.errand = 'stroll';
    this.box = this.spot = null;
    this.dash = false;
    this.until = this.ctx.time + this.ctx.rng.range(...P.rest);
    this.search.follow(this.pos);
    this.search.lookAround();
  }

  /** The next container to empty: one of the nearest that nobody else is after and no possessed stands next to. */
  private choose() {
    const { pos, ctx, horde } = this;
    const far = (c: Container) => Math.hypot(c.pos.x - pos.x, (c.pos.y - pos.y) * 3, c.pos.z - pos.z);
    const near = this.emptied >= P.most ? [] : (ctx.containers ?? []).filter((c) => !c.searched && !this.refused.has(c) && far(c) < P.reach
      && CONTAINERS[c.kind].time <= P.patient && !horde.list.some((o) => o.alive && o instanceof Scavenger && o.box === c)
      && !this.possessedNear(c.pos, P.danger)).sort((a, b) => far(a) - far(b)).slice(0, P.choice);
    if (!near.length) return this.stroll();
    const c = this.box = ctx.rng.pick(near);
    const out = CONTAINERS[c.kind].depth / 2 + this.radius + 0.2;
    this.front.x = c.pos.x - Math.sin(c.yaw) * out;
    this.front.y = c.pos.y;
    this.front.z = c.pos.z - Math.cos(c.yaw) * out;
    this.errand = 'go';
    this.until = ctx.time + 20 + (far(c) * 2) / this.def.wanderSpeed;
    this.guide.reset();
  }

  /** Hides from possessed who come near, running if they are after him. */
  private beWary() {
    const { pos, horde, ctx } = this;
    let threat: Enemy | null = null, near = P.wary;
    for (const o of horde.list) {
      if (!o.standing || o.def.faction !== 'possessed' || Math.abs(o.pos.y - pos.y) > o.height) continue;
      const d = Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z);
      if (d >= near || !ctx.sees(v3(pos.x, pos.y + 1.4, pos.z), v3(o.pos.x, o.pos.y + 1.4, o.pos.z))) continue;
      near = d;
      threat = o;
    }
    if (!threat) return;
    const chased = threat.rival === this;
    if (this.errand === 'flee' && this.dash === chased && this.spot) return;
    if (this.box) this.refused.add(this.box);
    this.box = null;
    this.errand = 'flee';
    this.dash = chased;
    this.until = ctx.time + ctx.rng.range(...P.wait);
    this.takeCover(threat.pos, threat.height * 0.9);
    this.guide.reset();
  }

  /** One step of the way. */
  private goTo(dt: number, to: Vec3, speed: number): 'there' | 'lost' | 'going' {
    const { guide, pos } = this;
    if (Math.hypot(to.x - pos.x, to.z - pos.z) < THERE && Math.abs(to.y - pos.y) < 1) {
      this.lying = true;
      return 'there';
    }
    guide.steer(dt, to, this.ways[to === this.spot ? 'near' : 'points'].get(to, this.ctx.time), false);
    if (guide.lost) return 'lost';
    this.walk(guide.dirX, guide.dirZ, speed);
    return 'going';
  }

  // Lying in wait -------------------------------------------------------------------------------------------------

  /** Heard something: hides and listens instead of going to look. */
  protected seek(dt: number) {
    const { ctx, search: { lead, leadAt }, senses } = this;
    if (ctx.time - leadAt > P.calmAfter) {
      senses.awareness = 'calm';
      senses.spot = 0;
      this.stroll();
      return this.enter('idle');
    }
    if (!this.spot) this.takeCover(lead, 1.5);
    const got = this.spot ? this.goTo(dt, this.spot, this.dash ? this.speed : P.creep) : 'there';
    if (got === 'lost') this.spot = null;
    if (got !== 'there') return;
    this.lying = true;
    this.dash = false;
    this.turnTo(Math.atan2(this.pos.x - lead.x, this.pos.z - lead.z) + Math.sin(ctx.time * P.scanRate + this.phase) * P.scan, dt, 0.4);
  }

  /** Knows where they are: hides near them, or far away once they have found him. */
  protected post(dt: number): Vec3 | null {
    if (this.dash) this.chased = !this.guide.sees ? Math.max(0, this.chased - dt) : this.gains ? this.chased : this.chased + dt;
    // Nobody comes: closer, unless they know about him.
    if (this.guide.lost || this.cutOff || (this.waited > this.patience && !this.shy)) this.spot = null;
    if (!this.spot) this.takeCover(this.targetPos, this.rival ? this.rival.height * 0.9 : this.ctx.player.eye);
    if (this.spot) this.hadAt = this.ctx.time;
    return this.spot;
  }

  /** The way there leads straight past them. */
  private get cutOff(): boolean {
    const { dist, guide, pos, targetPos: p } = this;
    // Until it is worked out he goes on in the old direction.
    return this.dash && this.ctx.time - this.choseAt > PATH_TIME && guide.sees && dist < P.tooClose && guide.dirX * (p.x - pos.x) + guide.dirZ * (p.z - pos.z) > dist * 0.7;
  }

  protected atPost(post: Vec3) { return Math.hypot(post.x - this.pos.x, post.z - this.pos.z) < THERE; }

  protected stay(dt: number) {
    // Still in sight here.
    if (this.dash && this.guide.sees) return this.bolt();
    this.lying = true;
    this.dash = false;
    this.waited += dt;
    this.faceTarget(dt);
  }

  /** Nowhere to hide: keeps moving, but not towards them. */
  protected approach(dt: number) {
    if (!this.guide.sees || !this.strafe(dt, false)) this.jostle(dt);
  }

  /** Is he getting away from them? */
  private get gains(): boolean {
    const { pos, body, targetPos: p, targetVel: v } = this, x = pos.x - p.x, z = pos.z - p.z;
    return this.dash && (body.vx - v.x) * x + (body.vz - v.z) * z > P.gains * Math.hypot(x, z);
  }

  /** Is the target facing him? Of other enemies only the one that is after him counts. */
  private get faced(): boolean {
    const { rival, pos, ctx: { player } } = this;
    if (rival) return rival.rival === this;
    const x = pos.x - player.pos.x, z = pos.z - player.pos.z;
    return -Math.sin(player.yaw) * x - Math.cos(player.yaw) * z > Math.cos(P.view) * Math.hypot(x, z);
  }

  /** Keeps track of whether they have found him. */
  private beSeen() {
    const { ctx: { time }, guide: { sees } } = this, faced = sees && this.faced;
    let step = time - this.seenAt;
    this.seenAt = time;
    // After a while without a target he starts afresh.
    if (step > 1) step = this.watched = this.turned = 0;
    this.watched = Math.max(0, this.watched + (faced ? step : -step / 2));
    this.turned = sees && !faced ? this.turned + step : 0;
    const close = sees && this.dist < P.tooClose;
    if (!close) this.pressed = 0;
    else if (!this.gains) this.pressed += step;
    if (this.watched > P.found || (close && faced && !this.dash)) this.bolt();
  }

  protected get postWays() { return 'near' as const; }
  protected get postSpeed() {
    return this.dash ? this.speed : this.dist < P.low ? P.sneak : P.creep;
  }

  protected plan(): number {
    this.beSeen();
    const { dist, spot, ctx: { time } } = this;
    const advantage = !this.dash && ((!!spot && this.atPost(spot) && dist < P.spring) || (this.turned > P.turned && dist < P.behind));
    const cornered = this.pressed > P.pressed || this.chased > P.chased || (!spot && time < this.lookAgainAt && time - this.hadAt > P.trapped);
    return advantage || cornered ? super.plan() : 0;
  }

  /** From hiding he ducks and snaps the gun up, which takes longer and is what gives him away. */
  protected raise(): number {
    if (!this.spot || !this.atPost(this.spot)) return super.raise();
    this.play('Alert');
    this.say(this.gun.ready, this.gun.cue / 2, 1);
    return ENEMY_CLIPS.scavenger.Alert.seconds;
  }

  protected leave() {
    super.leave();
    this.chased = this.pressed = 0;
    this.bolt();
  }

  /** The best of a few random places nearby that can't be seen from there. On the run, one that leads away from them. */
  private takeCover(from: Vec3, eyes: number) {
    const { ctx, pos, ways: { nav } } = this;
    this.waited = 0;
    this.patience = ctx.rng.range(...P.wait);
    this.spot = null;
    if (ctx.time < this.lookAgainAt) return;
    this.lookAgainAt = ctx.time + (this.dash ? RETRY_RUNNING : RETRY);
    const eye = v3(from.x, from.y + eyes, from.z), at = v3(), body = v3();
    const runs = this.dash || this.shy, best = runs ? P.clear : P.best;
    const now = Math.hypot(pos.x - from.x, pos.z - from.z);
    let least = Infinity;
    for (let i = 0; i < P.tries; i++) {
      const node = nav.nodeNear(pos, runs ? P.bolt : P.cover, ctx.rng);
      if (node < 0) continue;
      nav.position(node, at);
      const away = Math.hypot(at.x - from.x, at.z - from.z), walk = Math.hypot(at.x - pos.x, (at.y - pos.y) * 3, at.z - pos.z);
      if (away < P.nearest || (!runs && away > P.farthest) || (this.dash && walk < P.nearest)) continue;
      const past = runs && (at.x - pos.x) * (from.x - pos.x) + (at.z - pos.z) * (from.z - pos.z) > 0;
      let score = walk + (runs ? Math.max(0, best - away) : Math.abs(away - best)) * 1.5 + (past ? P.bolt : 0);
      if (score >= least || !nav.roomy(node)) continue;
      body.x = at.x;
      body.y = at.y + 1;
      body.z = at.z;
      if (this.possessedNear(at, P.danger)) continue;
      if (ctx.sees(eye, body)) {
        // Any hiding place beats this one.
        score += IN_THE_OPEN;
        if (!this.dash || past || score >= least || away < now + P.farther) continue;
      }
      least = score;
      this.spot = copy3(at);
      this.choseAt = ctx.time;
    }
  }
}
