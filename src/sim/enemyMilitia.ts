import { copy3, v3, type Vec3 } from '../core/math';
import { SEARCH, SENSES } from '../data/enemies';
import { FOES, HUMAN_GEAR, SQUAD as S } from '../data/humans';
import type { Enemy, EnemyState, Horde } from './enemy';
import { Human } from './enemyHuman';
import { RAID } from '../data/raid';
import { friendAhead } from './enemyShot';
import { Squad } from './squad';
import type { Damage, SimContext } from './types';

/** Somewhere to kneel out of sight, and where to stand to shoot: the same place behind something low, else a step to the side. */
interface Cover {
  hide: Vec3;
  peek: Vec3;
}

/**
 * Patrols in formation and fights as a squad. Everybody kneels behind cover and comes up to shoot. They change places a few at a
 * time while the others shoot, one goes around the side, and when the player hides they keep shooting at the spot and close in.
 * Those the map placed have a post and fight from there. Only a call for help gets them to leave it, a few at a time: see `Squad.help`.
 */
export class Militia extends Human {
  readonly squad: Squad;
  private cover: Cover | null = null;
  /** On the way to `cover`, and since when. */
  private underway = false;
  private lookIn = this.ctx.rng.range(0, S.every);
  /** Hidden, on one knee. */
  private kneels = false;
  /** Seconds in this cover, and since he could last shoot from it. */
  private settled = 0;
  private idle = 0;
  /** Until then he stands where he can shoot, and after that not before `outAgain`. */
  private outUntil = -Infinity;
  private outAgain = 0;
  /** Hit or seen behind his cover: it is none. */
  private foundOut = false;
  /** Shoots at where the player was. */
  private pinning = false;
  /** Seconds standing in his place in the formation. */
  private halted = 0;
  private marching = false;
  /** His post and which way he watches there. Null: he goes wherever the player is. */
  private home: Vec3 | null = null;
  private homeYaw = 0;
  /** Called away from it, until things are calm again. */
  private away = false;
  /** On the way back. */
  private returning = false;
  private readonly slot = v3();
  private readonly eye = v3();
  private readonly a = v3();
  private readonly b = v3();
  private readonly c = v3();
  private readonly d = v3();

  constructor(ctx: SimContext, horde: Horde, _kind: 'militia', id: number, at: Vec3, yaw: number, team?: Squad | null) {
    super(ctx, horde, 'militia', id, at, yaw);
    let squad = team;
    if (team === undefined) for (const o of horde.list) {
      if (!(o instanceof Militia) || !o.alive || o.squad.members.length >= S.size) continue;
      if (Math.hypot(o.pos.x - at.x, (o.pos.y - at.y) * 3, o.pos.z - at.z) < S.near) squad = o.squad;
    }
    if (squad) squad.members.push(this);
    this.squad = squad ?? new Squad(this);
    const kits = HUMAN_GEAR.militia.kits!;
    this.dress = { ...kits[(this.squad.members.length - 1) % kits.length] };
  }

  get posted() { return this.home !== null && !this.away; }
  get rests() { return super.rests && !this.returning; }

  stand(roams = false) {
    this.home = copy3(this.pos);
    this.homeYaw = this.yaw;
    super.stand(roams);
  }

  /** Goes to help, and comes back once things are calm. */
  leavePost(goal: Vec3) {
    this.away = true;
    this.cover = null;
    this.underway = false;
    if (this.rival || !this.unaware) return;
    this.senses.awareness = 'alert';
    this.search.start(goal, false, 0, true);
    if (this.state === 'idle') this.enter('search');
  }

  /** How far a place is from his post. Another floor counts as farther. */
  private stray(at: Vec3) {
    const { home } = this;
    return home ? Math.hypot(at.x - home.x, (at.y - home.y) * 3, at.z - home.z) : 0;
  }

  /** Orders are search points. Only a real contact lets this soldier engage. `stays`: this is his post from now on. */
  deploy(goal: Vec3, retreat: boolean, stays = retreat) {
    if (!this.alive || this.rival || !this.standing || this.state === 'attack' || this.state === 'climb') return;
    if (!this.unaware) {
      if (!retreat) return;
      const p = this.ctx.player.pos;
      if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) <= RAID.station.defend) return;
    }
    if (this.state === 'search' && this.search.lead.x === goal.x && this.search.lead.z === goal.z &&
        (this.search.mode === 'turn' || this.search.mode === 'go')) return;
    this.home = stays ? copy3(goal) : null;
    this.homeYaw = this.yaw;
    this.away = true;
    this.cover = null;
    this.underway = false;
    this.senses.spot = 0;
    this.senses.awareness = 'alert';
    this.search.start(goal, false, 0, true);
    this.enter('search');
  }

  /** Seconds since any of them saw the player, once that is long enough to matter. 0: they know where the player is. */
  private get unseen(): number {
    const since = this.ctx.time - this.squad.seenAt;
    return this.rival || since < S.blind || since === Infinity ? 0 : since;
  }
  /** The others don't tell him more than they know themselves. */
  get targetPos(): Vec3 {
    const guesses = !this.rival && (this.pinning || (this.unseen > 0 && this.unseen < S.press));
    return guesses ? this.squad.spot : super.targetPos;
  }

  protected wants(foe: Enemy, dist: number) {
    return foe.def.faction !== 'possessed' || dist < S.clear || (dist < FOES.awake && foe.roused);
  }

  protected stance(gait: 'Idle' | 'Walk' | 'Run'): string {
    if (gait !== 'Idle') return super.stance(gait);
    if (this.kneels) return this.gun.prefix + 'Hide';
    // At a corner the gun stays up, whether anybody is in sight or not.
    return this.cover && this.state === 'chase' ? this.gun.prefix + 'Aim' : super.stance(gait);
  }

  protected enter(state: EnemyState) {
    if (state !== 'attack' && this.pinning) {
      this.pinning = false;
      // What he sees of the spot isn't the player.
      this.guide.reset();
    }
    if (state === 'idle' && this.home) {
      this.away = false;
      this.returning = this.stray(this.pos) > S.strayed;
      // He strolls around his post, not around the last clue.
      this.search.follow(this.home);
    }
    super.enter(state);
  }

  update(dt: number) {
    this.kneels = false;
    super.update(dt);
    if (this.alive) this.squad.send(this.ctx.time);
  }

  hurt(d: Damage): boolean {
    if (!this.alive) return false;
    if (this.kneelsNow) this.foundOut = true;
    const dead = super.hurt(d), { time, rng } = this.ctx;
    // A friend's stray bullet is no attack.
    if (d.attacker && !this.hostile(d.attacker as Enemy)) return dead;
    // Killed before he could shout, only those close by notice.
    if (this.squad.help(this, dead ? SENSES.death : SENSES.shout, time, rng) && !dead) {
      this.say(this.def.voice.alert, S.callCue);
      this.noise(SENSES.shout);
    }
    return dead;
  }
  private get kneelsNow() { return this.state === 'chase' && this.anim.clip.endsWith('Hide'); }

  // Knowing together ----------------------------------------------------------------------------------------------

  protected watch(dt: number) {
    if (this.pinning) return super.watch(dt);
    const { guide, ctx: { player, time, playerAlive }, squad } = this;
    if (this.rival) return super.watch(dt);
    // Looks for the player rather than at the place where the squad thinks they are.
    guide.look(dt, player.pos, player.eye, 0);
    if (guide.sees && playerAlive) squad.report(player.pos, time);
    if (this.hunting || time - squad.seenAt > S.press) return;
    // Until then nobody runs off on his own to search.
    this.at(squad.spot, 0, this.senses.lastSeen);
    this.senses.lastSeenAt = time;
  }

  protected engage() {
    super.engage();
    this.squad.report(this.ctx.player.pos, this.ctx.time);
    for (const m of this.squad.members) if (m !== this) m.join();
  }

  /** One of the others found the player. He doesn't shout about it again. */
  private join() {
    if (!this.alive || !this.unaware) return;
    this.alerted = true;
    this.senses.awareness = 'combat';
    this.senses.spot = 1;
    this.at(this.squad.spot, 0, this.senses.lastSeen);
    this.senses.lastSeenAt = this.ctx.time;
    if (this.state === 'idle' || this.state === 'search') this.enter('chase');
  }

  /** They go and look together. */
  protected investigate(at: Vec3, distance: number, hurry = false) {
    super.investigate(at, distance, hurry);
    for (const m of this.squad.members) {
      if (m !== this && m.alive && m.unaware && !m.rival && m.senses.awareness === 'calm') m.follow(at, distance, hurry);
    }
  }
  private follow(at: Vec3, distance: number, hurry: boolean) { super.investigate(at, distance, hurry); }

  protected setRival(enemy: Enemy | null) {
    const before = this.rival;
    super.setRival(enemy);
    if (!this.rival || this.rival === before) return;
    this.cover = null;
    for (const m of this.squad.members) if (m !== this && m.alive && m.unaware && !m.rival && m.standing) m.assist(this.rival);
  }
  private assist(enemy: Enemy) { super.setRival(enemy); }

  // On patrol -----------------------------------------------------------------------------------------------------

  /** At his post he only watches where the clue came from. */
  protected seek(dt: number) {
    if (!this.posted) return super.seek(dt);
    const { pos, search: { lead }, stateTime } = this;
    this.cover = null;
    // From his post, not from wherever the fight or the way back left him.
    this.returning ||= this.stray(pos) > S.strayed;
    if (this.returning) return this.goHome(dt);
    const sweep = Math.sin(stateTime * SEARCH.scanRate) * SEARCH.scan * SEARCH.calmScan;
    this.turnTo(Math.atan2(pos.x - lead.x, pos.z - lead.z) + sweep, dt, 0.5);
  }

  private goHome(dt: number) {
    const { guide, home, ctx: { time } } = this;
    if (this.stray(this.pos) < S.strayed / 2 || this.stateTime > S.giveUp) {
      this.returning = false;
      return;
    }
    guide.look(dt, home!, 1, 0.5);
    guide.steer(dt, home!, guide.direct ? this.ways.field : this.ways.points.get(home!, time));
    if (!guide.lost) this.walkSpread(guide.dirX, guide.dirZ, this.def.wanderSpeed * S.keepUp);
  }

  protected calm(dt: number) {
    const { squad, guide, pos, slot } = this, { leader } = squad;
    this.cover = null;
    if (this.returning) return this.goHome(dt);
    // Nobody follows a leader who was called away.
    if (this.home && !this.roams || (leader !== this && this.home && (leader.state !== 'idle' || leader.returning))) {
      this.halted += dt;
      this.kneels = leader !== this && this.halted > S.kneel;
      return this.turnTo(this.homeYaw, dt, 0.3);
    }
    if (leader === this) {
      if (this.body.moved > dt * 0.3) squad.heading = this.yaw;
      return super.calm(dt);
    }
    const place = S.formation[Math.min(squad.rank(this), S.formation.length - 1)];
    const s = Math.sin(squad.heading), c = Math.cos(squad.heading);
    slot.x = leader.pos.x + c * place.right + s * place.back;
    slot.y = leader.pos.y;
    slot.z = leader.pos.z - s * place.right + c * place.back;
    let far = Math.hypot(slot.x - pos.x, slot.z - pos.z);
    guide.look(dt, slot, 1, 0.5);
    let goal: Vec3 = slot;
    if (!guide.direct) {
      // His place is inside a wall or around a corner: behind the leader will do.
      goal = leader.pos;
      far = Math.max(0, Math.hypot(goal.x - pos.x, goal.z - pos.z) - place.back);
    }
    this.marching = far > (this.marching ? S.inPlace : S.slack);
    if (!this.marching) {
      this.halted += dt;
      this.kneels = this.halted > S.kneel;
      this.turnTo(squad.heading + place.watch, dt, 0.3);
      return;
    }
    this.halted = 0;
    guide.steer(dt, goal, guide.direct ? this.ways.field : this.ways.near.get(goal, this.ctx.time));
    if (!guide.lost) this.walkSpread(guide.dirX, guide.dirZ, far > S.behind ? this.speed : this.def.wanderSpeed * S.keepUp);
  }

  // Taking cover --------------------------------------------------------------------------------------------------

  protected get postWays() { return 'near' as const; }

  protected post(dt: number): Vec3 | null {
    const { rival, guide, squad, ctx: { time } } = this;
    const close = guide.sees && this.dist < S.close;
    if (close || rival?.def.faction === 'possessed') {
      this.cover = null;
      this.underway = false;
      squad.stop(this);
      return null;
    }
    this.settled += dt;
    this.idle += dt;
    if (this.underway && (guide.lost || !squad.mayRun(this, time, false))) {
      this.underway = false;
      this.cover = null;
    }
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = S.every;
      this.consider();
    }
    const { cover } = this;
    if (!cover) return !this.posted && this.unseen > 0 && this.unseen < S.press ? squad.spot : null;
    if (this.underway) return cover.hide;
    return this.comesUp ? cover.peek : cover.hide;
  }

  /** Ready to shoot, and there is room for another shooter. Once out he gives it a moment, rather than swaying back and forth. */
  private get comesUp() {
    const { time } = this.ctx;
    if (time < this.gunAt) return false;
    if (time < this.outUntil) return true;
    if (time < this.outAgain || (!this.rival && !this.horde.slots.canShoot)) return false;
    this.outUntil = time + S.out;
    this.outAgain = this.outUntil + S.back;
    return true;
  }

  /** Is this the place to be, and may he go to a better one? */
  private consider() {
    const { cover, squad, ctx, ctx: { time } } = this;
    if (this.underway) return;
    if (cover && !this.unseen && ctx.sees(this.targetEye(), this.at(cover.hide, S.kneeling, this.b))) this.foundOut = true;
    const around = squad.flanker === this && this.settled > S.flankAfter
      && Math.abs(squad.aside(this, this.targetPos, this.pos)) < S.flank * S.wideEnough;
    if (cover && !this.foundOut && !around && this.idle < (this.unseen > 0 ? S.restless : S.patience)) return;
    if (!squad.mayRun(this, time, !!cover && this.foundOut)) return;
    const next = this.findCover();
    if (!next) {
      // Nothing better: what he has will do, unless it is none.
      if (this.foundOut) this.cover = null;
      this.idle = 0;
      return;
    }
    this.cover = next;
    this.underway = true;
    this.foundOut = false;
    this.guide.cancelLink();
    if (squad.run(this, time)) this.say(this.def.voice.groan, S.callCue, this.def.pitch * 1.15);
  }

  /** At his post he waits for them to come. */
  protected approach(dt: number) {
    if (!this.posted || (this.guide.sees && this.dist <= this.gun.hold && this.stray(this.pos) < S.leash)) return super.approach(dt);
    this.jostle(dt);
  }

  protected beside(post: Vec3) {
    const { cover } = this;
    return !!cover && !this.underway && Math.hypot(post.x - this.pos.x, post.z - this.pos.z) < S.step * 1.5;
  }

  protected atPost(post: Vec3) {
    const there = Math.hypot(post.x - this.pos.x, post.z - this.pos.z) < (this.cover ? S.there : S.close);
    if (there && this.underway) {
      this.underway = false;
      this.settled = this.idle = 0;
      this.squad.stop(this);
    }
    return there;
  }

  protected stay(dt: number) {
    const { cover } = this;
    this.faceTarget(dt);
    // Behind something low he stays down until it is his turn. At a corner he has stepped out to look.
    this.kneels = !!cover && (cover.hide === cover.peek || !this.comesUp);
  }

  private targetEye(): Vec3 {
    const { eye, targetPos: p, rival } = this;
    eye.x = p.x;
    eye.y = p.y + (rival ? rival.height * 0.9 : this.ctx.player.eye);
    eye.z = p.z;
    return eye;
  }

  private at(feet: Vec3, up: number, out: Vec3): Vec3 {
    out.x = feet.x;
    out.y = feet.y + up;
    out.z = feet.z;
    return out;
  }

  /** Can he shoot at the target from here, standing? Both his eyes and his gun need a line. */
  private firesFrom(feet: Vec3): boolean {
    const eye = this.targetEye();
    return this.ctx.sees(this.at(feet, S.standing, this.b), eye) && this.ctx.world.clear(this.at(feet, this.gun.muzzle.up, this.b), eye);
  }

  /** The best of a few random places nearby: out of sight on one knee, with a shot standing up or a step aside. */
  private findCover(): Cover | null {
    const { ctx, pos, squad, a, ways: { nav }, targetPos: p } = this, posted = this.posted ? this.home : null;
    const eye = this.targetEye();
    const weak = this.hp < this.def.hp * S.weak && squad.alive > 1;
    const best = Math.max(S.nearest, this.gun.hold * S.best + (weak ? S.fallBack : 0) - this.unseen * S.closeIn);
    const flanks = !weak && squad.flanker === this;
    let least = Infinity, found: Cover | null = null;
    // Where he would like to be, but no farther than he runs at once.
    let bearing = Math.atan2(pos.x - p.x, pos.z - p.z);
    const aside = flanks ? squad.aside(this, p, pos) : NaN;
    if (Math.abs(aside) < S.flank) bearing += (aside < 0 ? -S.flank : S.flank) - aside;
    const x = p.x + Math.sin(bearing) * best - pos.x, z = p.z + Math.cos(bearing) * best - pos.z;
    const share = Math.min(1, S.reach / (Math.hypot(x, z) || 1)), wish = this.at(pos, 0, this.c);
    wish.x += x * share;
    wish.z += z * share;
    for (let i = 0, n = posted ? S.postTries : S.tries; i < n; i++) {
      const node = posted ? nav.nodeNear(posted, S.leash, ctx.rng) : i % 2 ? nav.nodeNear(wish, S.ahead, ctx.rng) : nav.nodeNear(pos, S.reach, ctx.rng);
      if (node < 0) continue;
      nav.position(node, a);
      if (posted && this.stray(a) > S.leash) continue;
      const away = Math.hypot(a.x - p.x, a.z - p.z);
      if (away < S.nearest || away > this.gun.range) continue;
      let score = Math.hypot(a.x - pos.x, (a.y - pos.y) * 3, a.z - pos.z)
        + Math.abs(away - best) * (this.unseen > 0 ? S.offClosing : S.off);
      if (flanks) {
        const angle = Math.abs(squad.aside(this, p, a));
        if (angle < S.flank) score += (S.flank - angle) * S.flankPull;
      }
      for (const m of squad.members) {
        if (m === this || !m.alive) continue;
        const q = m.cover?.hide ?? m.pos, room = Math.hypot(q.x - a.x, q.z - a.z);
        if (room < S.apart) score += (S.apart - room) * S.crowded;
      }
      if (score >= least || this.passes(a) || !nav.roomy(node) || ctx.sees(eye, this.at(a, S.kneeling, this.b))) continue;
      const cover = this.peekFrom(a);
      if (!cover) continue;
      if (cover.hide !== cover.peek) score += S.low;
      if (score >= least) continue;
      least = score;
      found = cover;
    }
    return found;
  }

  /** Does the straight way there lead right past the target? */
  private passes(to: Vec3): boolean {
    const { pos, targetPos: p } = this;
    const x = to.x - pos.x, z = to.z - pos.z, l = x * x + z * z;
    const t = l > 0 ? Math.min(1, Math.max(0, ((p.x - pos.x) * x + (p.z - pos.z) * z) / l)) : 0;
    return t > 0 && Math.hypot(pos.x + x * t - p.x, pos.z + z * t - p.z) < S.past;
  }

  private peekFrom(place: Vec3): Cover | null {
    const { ways: { nav }, ctx: { world }, targetPos: p } = this;
    if (this.firesFrom(place)) {
      const hide = copy3(place);
      return { hide, peek: hide };
    }
    const x = p.x - place.x, z = p.z - place.z, l = Math.hypot(x, z) || 1;
    for (const side of [1, -1]) {
      const peek = v3(place.x - (z / l) * side * S.step, place.y, place.z + (x / l) * side * S.step);
      const node = nav.nodeAt(peek);
      if (node < 0) continue;
      const floor = nav.position(node, this.d).y;
      if (Math.abs(floor - place.y) > 0.3 || !world.clear(this.at(place, 0.9, this.d), this.at(peek, 0.9, this.b))) continue;
      peek.y = floor;
      if (this.firesFrom(peek)) return { hide: copy3(place), peek };
    }
    return null;
  }

  // Shooting ------------------------------------------------------------------------------------------------------

  protected plan(): number {
    // Running he only shoots at somebody right in front of him.
    if (this.underway && this.dist > S.close) return 0;
    const delay = super.plan();
    if (delay > 0) this.idle = 0;
    return delay || this.pin();
  }

  /** Nobody sees the player: shoots at where they were, so that they stay there while another one runs. */
  private pin(): number {
    const { gun, squad, ctx, cover, unseen } = this;
    if (!cover || unseen === 0 || unseen > S.pin || ctx.time < this.gunAt || this.dist > gun.range) return 0;
    if (this.dress!.gun !== 'lmg' && !squad.covering(this, ctx.time)) return 0;
    if (Math.hypot(cover.peek.x - this.pos.x, cover.peek.z - this.pos.z) > S.there * 1.5 || !this.firesFrom(this.pos)) return 0;
    return friendAhead(this, gun.muzzle.up) ? 0 : gun.aim;
  }

  /** Somebody ran into the line of fire: he lets go of the trigger. */
  protected get holdsFire() { return friendAhead(this, this.gun.muzzle.up); }

  beginAttack() {
    this.pinning = !this.rival && this.unseen > 0;
    this.outUntil = -Infinity;
    this.outAgain = 0;
    this.kneels = false;
    super.beginAttack();
  }
}
