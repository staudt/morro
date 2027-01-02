import { Vector3 } from 'three';
import type { SoundName } from '../data/sounds';
import { clamp, copy3, damp, lerp, v3, wrapAngle, type Vec3 } from '../core/math';
import {
  BODY, CROWD, ENEMIES, ENEMY_CLIPS, PATHING, REACTION as R, SEARCH, SENSES, SIZES, VANTAGE,
  type BodySize, type EnemyDef, type EnemyKind,
} from '../data/enemies';
import { FOES, HUMAN_GUNS } from '../data/humans';
import { MOVEMENT } from '../data/movement';
import type { FlowField, NavGrid, PointFields } from '../world/nav';
import { EnemyBody } from './enemyBody';
import { splashes, wadePace, wading } from './water';
import { EnemyGuide } from './enemyGuide';
import { EnemyHitboxes } from './enemyHitboxes';
import { EnemySearch } from './enemySearch';
import { EnemyVantage } from './enemyVantage';
import { EnemySenses } from './enemySenses';
import type { AttackSlots } from './enemySlots';
import { spill, strike } from './enemyStrike';
import type { Item } from './inventory';
import type { Orbs } from './orbs';
import type { Actor, ActorAnim, Damage, Dress, Hitbox, Noise, SimContext } from './types';

export type EnemyState =
  | 'idle' | 'search' | 'alert' | 'chase' | 'attack' | 'climb'
  /** Hit reactions. fall, lie and rise are the stages of a knockdown. */
  | 'flinch' | 'fall' | 'lie' | 'rise' | 'dead';

/** How to get anywhere, for bodies of one size. */
export interface Ways {
  readonly nav: NavGrid;
  /** Leads to the player. */
  readonly field: FlowField;
  /** Lead to anything else. */
  readonly points: PointFields;
  /** The same for places close by, at once rather than after a while. For those who run. */
  readonly near: PointFields;
}

/** What enemies share. Implemented by Enemies. */
export interface Horde {
  readonly list: readonly Enemy[];
  readonly ways: Record<BodySize, Ways>;
  readonly slots: AttackSlots;
  readonly orbs: Orbs;
  /** Limit how often the crowd as a whole groans and steps. True: go ahead. */
  mayGroan(): boolean;
  mayStep(): boolean;
}

/**
 * One enemy: what it knows, where it goes, how it takes hits. Subclasses add how it approaches and attacks. A new kind needs
 * an entry in ENEMIES and ENEMY_CLIPS, a subclass, and a line in CLASSES in enemies.ts.
 */
export abstract class Enemy implements Actor {
  readonly material = 'flesh';
  readonly radius: number;
  readonly height: number;
  readonly anim: ActorAnim = { clip: 'Idle', loop: true, seq: 0, speed: 1, time: 0 };
  readonly def: EnemyDef;
  readonly ways: Ways;
  readonly body: EnemyBody;
  readonly guide: EnemyGuide;
  readonly senses: EnemySenses;
  readonly search: EnemySearch;
  /** What humans carry and wear. */
  dress?: Dress;
  /** Finds he has on him, for whoever kills him. */
  readonly carried: Item[] = [];
  alive = true;
  hp: number;
  yaw = 0;
  state: EnemyState = 'idle';
  /** Seconds in the current state. */
  stateTime = 0;
  /** Always knows where the player is. */
  hunting = true;
  diedAt = -Infinity;
  /** Another enemy it is fighting. */
  rival: Enemy | null = null;
  /** Metres to the target, on the ground plane. */
  dist = Infinity;

  // For the attack slots.
  askedSince = Infinity;
  growledAt = -Infinity;
  blowDelay = 0;
  blowAt = -Infinity;
  /** The attack it is planning is a shot rather than a blow. */
  aims = false;

  /** Not updated for now: see `Enemies.sleeps`. */
  asleep = false;
  /** A map-authored sleeper still hears sounds, even while lying motionless. */
  dormant = false;

  // Written by the crowd pass before each update: steering away from neighbours, being pushed out of them, and which
  // way to walk around whoever is in front (1 left, -1 right).
  spreadX = 0;
  spreadZ = 0;
  pressX = 0;
  pressZ = 0;
  detour = 0;
  /** Where it stands around the player, and which way to go for more room there (positive left). */
  bearing = NaN;
  around = 0;

  protected readonly pose: EnemyHitboxes;
  protected cooldown = 0;
  /** Seconds it has had the target in sight while chasing. */
  protected seen = 0;
  /** Which way it goes around the target: 1 left, -1 right. */
  protected side: number;
  /** Has screamed at the player once. */
  protected alerted = false;
  /** Different for every enemy, so a crowd doesn't move as one. */
  protected readonly phase: number;
  /** Result of veer(). */
  protected readonly way = v3();
  protected readonly roll: number;
  private dt = 0;
  private goX = 0;
  private goZ = 0;
  private going = 0;
  private readonly vantage: EnemyVantage | null;
  /** Velocity was set directly this step. */
  private driven = false;
  private holding = false;
  private pace = 0;
  private gaitWait = 0;
  private stepped = 0;
  private groanIn: number;
  protected roams = false;
  private rivalUntil = 0;
  private foeIn: number;
  /** Looks in a row at the same foe. */
  private foeLooks = 0;
  /** Length of the current flinch or rest on the ground. */
  private hold = 0;
  private fallYaw = 0;
  private spillPower = 0;
  private pain = 0;
  private painAt = 0;
  private flinchedAt = -Infinity;
  private flinches = 0;
  private legDamage = 0;
  private kneelsAgain = -Infinity;
  private slowLeft = 0;
  private criedAt = -Infinity;
  private lastAttack = -1;
  private knockChance = 0;
  private knockRoll = 0;
  private overLedge = false;
  private leapAt = 0;
  private readonly noiseAt = v3(NaN);
  private readonly to = v3();

  constructor(readonly ctx: SimContext, readonly horde: Horde, readonly kind: EnemyKind, readonly id: number, at: Vec3, yaw: number) {
    const { rng } = ctx;
    this.def = ENEMIES[kind];
    this.ways = horde.ways[this.def.size];
    const size = SIZES[this.def.size];
    this.radius = size.halfWidth;
    this.height = size.height;
    this.body = new EnemyBody(ctx.world, size);
    this.body.place(at);
    this.prevPos.copy(this.body.pos);
    this.guide = new EnemyGuide(ctx, this.body, this.def, this.ways.nav);
    this.senses = new EnemySenses(ctx, this.def);
    this.search = new EnemySearch(ctx, this);
    this.vantage = this.def.gun ? new EnemyVantage(ctx, this) : null;
    this.pose = new EnemyHitboxes(kind);
    this.hp = this.def.hp;
    this.yaw = wrapAngle(yaw);
    this.roll = rng.next();
    this.phase = rng.range(0, Math.PI * 2);
    this.side = this.phase < Math.PI ? 1 : -1;
    this.foeIn = this.roll * FOES.every;
    this.groanIn = rng.range(0.5, this.def.groan[1]);
  }

  // What each kind does its own way --------------------------------------------------------------------------------

  /** Could attack from here: seconds from the start to the blow, else 0. */
  protected abstract plan(): number;
  /** Granted a slot, or fighting a rival. */
  abstract beginAttack(): void;
  protected abstract attack(dt: number): void;
  /** In the air during an attack, where any hit brings it down. */
  protected get flying() { return false; }
  /** Holds something that goes off when it is killed or thrown over. */
  protected get charged() { return false; }
  protected goOff(_byPlayer: boolean) {}
  /** Keeps to itself when it finds the player: no scream, no shout. */
  protected get quiet() { return false; }
  /** Keeps to his post, whatever he sees or hears. */
  get posted() { return false; }
  /** Hard to make out for other enemies. */
  get low() { return false; }
  /** Would it start a fight with this member of another faction, which it can see `dist` metres away? */
  protected wants(_foe: Enemy, _dist: number) { return true; }
  /** Doesn't stroll there. */
  shuns(_at: Vec3) { return false; }
  /** Nothing going on. */
  protected calm(dt: number) { if (this.roams) this.search.update(dt); }
  /** Looking for the player. */
  protected seek(dt: number) { this.search.update(dt); }
  /** Goes there rather than to the target. */
  protected post(dt: number): Vec3 | null { return this.rival ? null : this.vantage?.update(dt) ?? null; }
  /** Is this post good enough to stop? */
  protected atPost(post: Vec3) { return this.guide.sees || Math.hypot(post.x - this.pos.x, post.z - this.pos.z) < VANTAGE.arrive; }
  /** What it does once there. */
  protected stay(dt: number) { this.jostle(dt); }
  protected get postSpeed() { return this.speed; }
  /** Which paths lead there. */
  protected get postWays(): 'points' | 'near' { return 'points'; }
  /** Is it a step away, with nothing in between? Then it needs no path. */
  protected beside(_post: Vec3) { return false; }
  /** The clip for standing, walking or running. */
  protected stance(gait: 'Idle' | 'Walk' | 'Run'): string { return gait; }
  /** Walks up to this speed, runs above it. */
  protected get walks() { return 0.95; }

  // State ---------------------------------------------------------------------------------------------------------

  get pos() { return this.body.pos; }
  readonly prevPos = new Vector3();
  get speed() { return lerp(this.def.speed[0], this.def.speed[1], this.roll); }
  /** Placed, and hasn't seen the player yet or has lost them. */
  get unaware() { return !this.hunting && this.senses.awareness !== 'combat'; }
  /** After somebody. */
  get roused() { return this.alive && (this.hunting || this.rival !== null || this.senses.awareness === 'combat'); }
  /** Has nothing going on that matters far from the player, so it may sleep there. */
  get rests() { return this.state === 'idle' && !this.hunting && !this.rival && this.body.grounded; }
  /** Only those on their feet are in the way. */
  get yields() { return this.standing ? this.def.yields : undefined; }
  get standing() { return this.alive && this.state !== 'fall' && this.state !== 'lie' && this.state !== 'rise'; }
  hostile(other: Enemy) { return other.def.faction !== this.def.faction; }
  get targetPos(): Vec3 { return this.rival ? this.rival.pos : this.ctx.player.pos; }
  protected get targetVel(): { x: number; z: number } {
    if (!this.rival) return this.ctx.player.vel;
    this.rivalVel.x = this.rival.body.vx;
    this.rivalVel.z = this.rival.body.vz;
    return this.rivalVel;
  }
  private readonly rivalVel = { x: 0, z: 0 };

  hitboxes(): readonly Hitbox[] { return this.pose.place(this.pos, this.yaw); }

  protected enter(state: EnemyState) {
    if (this.state === 'attack') this.horde.slots.release(this);
    this.state = state;
    this.stateTime = 0;
    this.askedSince = Infinity;
    this.holding = false;
  }

  protected play(clip: string, speed = 1) {
    this.anim.clip = clip;
    this.anim.loop = !!ENEMY_CLIPS[this.kind][clip].loop;
    this.anim.speed = speed;
    this.anim.seq++;
    this.pose.advance(0, this.anim);
  }

  protected say(name: SoundName, cue: number, pitch = this.def.pitch, volume = 1, height = 1.5) {
    const { x, y, z } = this.pos;
    this.ctx.emit({ type: 'sound', name, pos: { x, y: y + height, z }, pitch, volume, cue });
  }

  /** Something other enemies hear. */
  noise(radius: number, known?: Vec3) {
    this.noiseAt.x = this.pos.x;
    this.noiseAt.y = this.pos.y;
    this.noiseAt.z = this.pos.z;
    this.ctx.noise(this.noiseAt, radius, false, known, this.def.faction);
  }

  growl() {
    this.growledAt = this.ctx.time;
    this.say(this.def.voice.groan, CROWD.attackCue, this.def.pitch * 0.8);
  }

  update(dt: number) {
    const { body, ctx } = this;
    const clips = ENEMY_CLIPS[this.kind];
    this.dt = dt;
    this.pose.advance(dt, this.anim);
    if (this.spillPower > 0) {
      spill(this, this.spillPower);
      this.spillPower = 0;
    }
    if (!this.alive) {
      if (!body.grounded || body.shoved > 0) {
        body.vx = body.vz = 0;
        body.move(dt);
      }
      return;
    }
    if (body.pos.y < BODY.killY) this.returnToMap();
    this.stateTime += dt;
    this.cooldown -= dt;
    this.slowLeft = Math.max(0, this.slowLeft - dt);
    this.goX = this.goZ = this.going = 0;
    this.driven = false;
    if (this.rival && (!this.rival.alive || ctx.time > this.rivalUntil)) this.setRival(null);
    if (!this.hunting) this.perceive(dt);
    if ((this.foeIn -= dt) <= 0) this.lookForFoes();
    if (this.standing && (this.groanIn -= dt) <= 0) this.groan();

    switch (this.state) {
      case 'idle': this.calm(dt); break;
      case 'search': this.updateSearch(dt); break;
      case 'chase': this.updateChase(dt); break;
      case 'attack': this.attack(dt); break;
      case 'climb': return this.updateClimb(dt);
      case 'alert':
        this.faceTarget(dt, 2);
        if (this.stateTime >= clips.Alert.seconds) this.enter('chase');
        break;
      case 'flinch':
        if (this.stateTime >= this.hold) this.enter('chase');
        break;
      case 'fall':
        this.turnTo(this.fallYaw, dt, R.fallTurn / this.def.turn);
        if (this.stateTime >= clips.KnockBack.seconds && body.grounded) {
          this.enter('lie');
          this.hold = ctx.rng.range(...R.lie);
          this.play('DownIdle');
        }
        break;
      case 'lie':
        if (this.stateTime >= this.hold) {
          this.enter('rise');
          this.play('GetUp');
        }
        break;
      case 'rise':
        if (this.stateTime >= clips.GetUp.seconds) this.enter('chase');
        break;
    }
    this.moveBody(dt);
  }

  private moveBody(dt: number) {
    const { body, state, guide } = this;
    const moves = state === 'idle' || state === 'search' || state === 'chase';
    if (moves && guide.atClimb) {
      this.scramble();
      return;
    }
    const slow = 1 - (1 - R.slow) * (this.def.slowed ?? 1) * (this.slowLeft / R.slowTime);
    if (!this.driven) {
      // Little control in the air, unless it stepped off on purpose.
      const rate = body.grounded || guide.link === 'drop' ? this.def.accel : 1;
      const share = guide.linkShare(this.going) * slow * wadePace(wading(this.ctx.sea, this.pos));
      body.vx = damp(body.vx, this.goX * share, rate, dt);
      body.vz = damp(body.vz, this.goZ * share, rate, dt);
      if (this.going === 0 && Math.abs(body.vx) + Math.abs(body.vz) < 0.05) body.vx = body.vz = 0;
    }
    let pushX = this.standing ? this.pressX : 0, pushZ = this.standing ? this.pressZ : 0;
    const { player, playerAlive } = this.ctx;
    const x = this.pos.x - player.pos.x, z = this.pos.z - player.pos.z;
    const d = Math.hypot(x, z);
    const gap = BODY.playerGap + this.radius;
    if (d < gap && d > 1e-4 && playerAlive && this.standing && Math.abs(this.pos.y - player.pos.y) < this.height) {
      const push = Math.min((gap - d) / dt, BODY.playerShove);
      pushX += (x / d) * push;
      pushZ += (z / d) * push;
      // Bumping into an enemy gives the player away, whichever way it faces.
      if (this.unaware) this.engage();
    }
    body.move(dt, pushX, pushZ);
    if (!moves) return;
    // Being shot back isn't being stuck.
    if (this.going > 0.5 && body.grounded && body.shoved < R.pushedBack) guide.progress(dt, this.going * slow);
    this.gait(dt);
  }

  /** Idle, Walk or Run, at the rate that keeps the feet on the ground. */
  private gait(dt: number) {
    const { anim, body } = this;
    const clips = ENEMY_CLIPS[this.kind];
    this.pace = damp(this.pace, Math.min(body.moved / dt, Math.hypot(body.vx, body.vz)), 12, dt);
    const gait = this.pace < 0.25 ? 'Idle' : clips.Walk && this.pace < this.walks ? 'Walk' : 'Run';
    const clip = this.stance(gait);
    this.gaitWait = clip === anim.clip ? 0 : this.gaitWait + dt;
    // Out of a reaction or an attack at once, between standing and walking not on every whim.
    if (this.gaitWait > 0.1 || (this.gaitWait > 0 && anim.clip !== 'Idle' && !clips[anim.clip].pace)) this.play(clip);
    const { pace } = clips[anim.clip];
    anim.speed = pace ? clamp(this.pace / pace, 0.35, 1.9) : 1;
    if (gait !== 'Run' || !body.grounded) return;
    this.stepped += body.moved;
    if (this.stepped < this.def.stride) return;
    this.stepped = 0;
    const p = this.ctx.player.pos;
    const near = Math.hypot(p.x - this.pos.x, p.y - this.pos.y, p.z - this.pos.z) < this.def.stepCue;
    if (near && this.horde.mayStep()) this.say(splashes(wading(this.ctx.sea, this.pos)) ? 'splash' : this.ctx.wild?.step(this.pos) ?? (this.pace > 4.5 ? 'sprint_step' : 'footstep'), this.def.stepCue, this.def.pitch, 0.7, 0.1);
  }

  private returnToMap() {
    const { ways: { nav }, ctx: { player } } = this;
    const node = nav.nodeAt(this.guide.step.to);
    this.body.place(node >= 0 ? nav.position(node, this.to) : player.pos);
  }

  private groan() {
    this.groanIn = this.ctx.rng.range(...this.def.groan);
    if (this.horde.mayGroan()) this.say(this.def.voice.groan, this.quiet ? this.def.stepCue : CROWD.groanCue, this.def.pitch * this.ctx.rng.range(0.92, 1.08));
  }

  // Moving --------------------------------------------------------------------------------------------------------

  /** Head this way (unit vector) during this step. */
  walk(x: number, z: number, speed: number) {
    this.goX = x * speed;
    this.goZ = z * speed;
    this.going = speed;
    this.turnTo(Math.atan2(-x, -z), this.dt);
  }

  /** Move at exactly this velocity: lunges, leaps, hops. */
  protected drive(x: number, z: number) {
    this.body.vx = x;
    this.body.vz = z;
    this.driven = true;
  }

  turnTo(yaw: number, dt: number, rate = 1) {
    const step = this.def.turn * rate * dt;
    this.yaw = wrapAngle(this.yaw + clamp(wrapAngle(yaw - this.yaw), -step, step));
  }

  protected faceTarget(dt: number, rate = 1) {
    const p = this.targetPos;
    this.turnTo(Math.atan2(this.pos.x - p.x, this.pos.z - p.z), dt, rate);
  }

  private updateChase(dt: number) {
    const { ctx, guide, senses, rival, horde } = this;
    if (!rival) {
      if (!ctx.playerAlive) {
        // Nothing left to do but mill about.
        this.search.follow(this.pos);
        this.search.lookAround();
        if (!this.hunting) senses.awareness = 'alert';
        return this.enter('search');
      }
      if (!this.hunting) {
        if (senses.awareness === 'calm') return this.enter('idle');
        if (senses.awareness === 'alert') return this.enter('search');
        // Follow around a corner briefly, then search where the player was last seen.
        if (ctx.time - senses.lastSeenAt > SENSES.grace) {
          senses.awareness = 'alert';
          senses.spot = SENSES.suspicious;
          this.search.start(senses.lastSeen, false, 0, true);
          return this.enter('search');
        }
      }
    }
    const p = this.targetPos;
    this.watch(dt);
    this.seen = guide.sees ? this.seen + dt : 0;
    this.dist = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    const delay = this.cooldown <= 0 && this.body.grounded ? this.plan() : 0;
    if (delay > 0) {
      if (rival) return this.beginAttack();
      this.askedSince = Math.min(this.askedSince, ctx.time);
      horde.slots.ask(this, delay);
    } else this.askedSince = Infinity;
    if (!rival && !guide.direct && !this.def.gun && this.board(dt)) return;
    const post = this.post(dt);
    if (post) {
      // The straight line it knows of leads to the target, not there.
      const beside = this.beside(post);
      guide.steer(dt, post, beside ? this.ways.field : this.ways[this.postWays].get(post, ctx.time), beside);
      if (this.atPost(post)) return this.stay(dt);
      return this.walkSpread(guide.dirX, guide.dirZ, this.postSpeed);
    }
    guide.steer(dt, p, rival && !guide.direct ? this.ways.points.get(rival.pos, ctx.time) : this.ways.field);
    this.approach(dt);
  }

  /** After a player on a waiting boat or train, which the paths know nothing about. */
  private board(dt: number): boolean {
    const { ctx, guide, to } = this;
    const way = this.body.grounded ? ctx.raid?.way(this.pos, to) : null;
    if (!way) return false;
    if (way === 'climb') {
      if (ctx.time < this.leapAt) return false;
      this.leapAt = ctx.time + CROWD.leaps;
      guide.leap(to);
      this.scramble();
      return true;
    }
    guide.steer(dt, to, way === 'path' ? this.ways.points.get(to, ctx.time) : this.ways.field, way === 'walk');
    this.walkSpread(guide.dirX, guide.dirZ, this.speed);
    return true;
  }

  /** The boat or train it was on has left. */
  leftBehind(at: Vec3) {
    this.guide.cancelLink();
    this.body.place(at);
    this.prevPos.copy(this.pos);
    if (this.state === 'climb') this.enter('chase');
  }

  private scramble() {
    this.enter('climb');
    this.overLedge = false;
    this.play('Run', 1.2);
  }

  /** Keeps track of whether the target is in sight and within walking reach. */
  protected watch(dt: number) {
    const { guide, rival, ctx: { player } } = this;
    guide.look(dt, this.targetPos, rival ? 1.2 : player.eye, rival || player.grounded ? 0 : MOVEMENT.jump.height);
  }

  /** Is the target within an arm's height, up or down? */
  protected get level(): boolean {
    const up = this.targetPos.y - this.pos.y;
    return up < CROWD.above && up > -CROWD.below;
  }

  /** Walk towards the target, around others, and wait at the edge of reach. */
  protected approach(dt: number) {
    const { guide, def, ctx } = this;
    const edge = (guide.arrived ? CROWD.perch : def.ring) + (this.holding ? CROWD.ringSlack : 0);
    this.holding = (guide.direct || guide.arrived) && this.dist < edge;
    if (this.holding) return this.jostle(dt);
    if (!guide.direct || this.dist < 1.5) return this.walkSpread(guide.dirX, guide.dirZ, this.speed);
    // Around whoever is in front, into a gap around the player, or a slight sway so a crowd doesn't move as one.
    this.veer(dt, this.detour !== 0 ? this.detour * CROWD.around
      : this.around !== 0 ? clamp(this.around, -1, 1) * CROWD.surround
        : Math.sin(ctx.time * CROWD.swayRate + this.phase) * CROWD.sway);
    this.walkSpread(this.way.x, this.way.z, this.speed);
  }

  /** Turns the guide's direction to the left by an angle into `way`, unless there is a wall or an edge there. */
  protected veer(dt: number, angle: number) {
    const { guide, way } = this;
    const c = Math.cos(angle), s = Math.sin(angle);
    way.x = guide.dirX * c + guide.dirZ * s;
    way.z = guide.dirZ * c - guide.dirX * s;
    if (guide.open(dt, way.x, way.z)) return;
    way.x = guide.dirX;
    way.z = guide.dirZ;
  }

  /** Runs around the target, a little closer when `closing`. False when there is no room for it. */
  protected strafe(dt: number, closing: boolean): boolean {
    const { guide, way, side } = this;
    const inward = closing ? 0.5 : 0, l = Math.hypot(1, inward);
    way.x = (guide.dirX * inward + guide.dirZ * side) / l;
    way.z = (guide.dirZ * inward - guide.dirX * side) / l;
    if (!guide.open(dt, way.x, way.z)) {
      this.side *= -1;
      return false;
    }
    this.walkSpread(way.x, way.z, this.speed);
    return true;
  }

  /** Walk this way while keeping some distance to the neighbours. */
  protected walkSpread(x: number, z: number, speed: number) {
    // They only push sideways, so nobody is held up by those ahead or hurried by those behind.
    const along = this.spreadX * x + this.spreadZ * z;
    const wx = x + (this.spreadX - x * along) * CROWD.spread, wz = z + (this.spreadZ - z * along) * CROWD.spread;
    const l = Math.hypot(wx, wz);
    if (l > 1e-3) this.walk(wx / l, wz / l, speed);
  }

  /** Waiting for a turn: face the target and shuffle away from the neighbours. */
  protected jostle(dt: number) {
    this.faceTarget(dt);
    if (this.bar(dt)) return;
    const { guide } = this;
    const around = clamp(this.around, -1, 1);
    const x = this.spreadX + guide.dirZ * around, z = this.spreadZ - guide.dirX * around;
    const l = Math.hypot(x, z);
    if (l < 0.3 || !guide.open(dt, x / l, z / l)) return;
    const speed = Math.min(1, l) * CROWD.shuffle;
    this.goX = (x / l) * speed;
    this.goZ = (z / l) * speed;
  }

  /** Sidesteps into the path of a player who is trying to get past. True while it does. */
  private bar(dt: number): boolean {
    const { def, guide, rival } = this;
    if (def.bars === 0 || rival) return false;
    const p = this.targetPos, v = this.targetVel;
    const speed = Math.hypot(v.x, v.z);
    if (speed < CROWD.leaves) return false;
    const vx = v.x / speed, vz = v.z / speed;
    const x = this.pos.x - p.x, z = this.pos.z - p.z;
    // How far it stands to the side of the player's path. The path's side is (vz, -vx).
    const off = x * vz - z * vx;
    if (x * vx + z * vz < 0 || Math.abs(off) > CROWD.barReach || Math.abs(off) < CROWD.barClose) return false;
    const side = off > 0 ? -1 : 1;
    if (!guide.open(dt, vz * side, -vx * side)) return false;
    this.goX = vz * side * def.bars;
    this.goZ = -vx * side * def.bars;
    return true;
  }

  /** There is no clip for it: a quick scramble straight up, then over the edge. */
  private updateClimb(dt: number) {
    const { body, guide, def } = this;
    const { to } = guide.step;
    const x = to.x - this.pos.x, z = to.z - this.pos.z;
    const far = Math.hypot(x, z);
    if (far > 0.05) this.turnTo(Math.atan2(-x, -z), dt, 2);
    const up = to.y + 0.03 - this.pos.y;
    let done = this.stateTime > PATHING.linkTime;
    if (!this.overLedge && up > 0.01) done ||= !body.shift(0, Math.min(up, def.climb * dt), 0);
    else {
      this.overLedge = true;
      const step = Math.min(far, def.climb * dt);
      done ||= far < 0.1 || !body.shift((x / far) * step, 0, (z / far) * step);
    }
    if (!done) return;
    guide.cancelLink();
    body.drop();
    this.enter('chase');
  }

  // Awareness -----------------------------------------------------------------------------------------------------

  /** Goes for the player from the start. */
  hunt() {
    this.hunting = true;
    this.enter('chase');
  }

  /** Stand where the map put it until something happens. */
  stand(roams = false) {
    this.hunting = false;
    this.roams = roams;
    this.search.follow(this.pos);
    this.senses.awareness = 'calm';
    this.enter('idle');
  }

  private perceive(dt: number) {
    const found = this.senses.look(dt, this, this.horde.list);
    if (!found) return;
    if (found === 'player') this.engage();
    else this.investigate(found, Math.hypot(found.x - this.pos.x, found.z - this.pos.z));
  }

  /** Somebody of another faction in sight? */
  private lookForFoes() {
    const { ctx, senses, rival } = this;
    this.foeIn += FOES.every;
    if (!this.standing || this.state === 'climb') return;
    const { player } = ctx;
    const x = player.pos.x - this.pos.x, z = player.pos.z - this.pos.z;
    const toPlayer = Math.hypot(x, z);
    if (toPlayer > FOES.nearPlayer) return;
    const after = ctx.playerAlive && (this.hunting || senses.awareness === 'combat');
    if (rival) {
      if (!this.hostile(rival)) return;
      if (after && this.guide.sees && toPlayer < this.dist * FOES.prefer) return this.setRival(null);
    }
    const foe = senses.findFoe(this, this.horde.list, this.worth);
    this.foeLooks = foe ? this.foeLooks + 1 : 0;
    if (!foe || (!rival && this.foeLooks < FOES.looks)) return;
    const dist = Math.hypot(foe.pos.x - this.pos.x, foe.pos.z - this.pos.z);
    if (foe !== rival && dist > (rival ? this.dist : after ? toPlayer : Infinity) * FOES.prefer) return;
    if (!rival) this.say(this.def.voice.alert, CROWD.attackCue);
    this.setRival(foe);
  }
  private readonly worth = (foe: Enemy, dist: number) => this.wants(foe, dist);

  protected investigate(at: Vec3, distance: number, hurry = false) {
    const calm = this.senses.awareness === 'calm';
    this.senses.awareness = 'alert';
    this.search.start(at, true, calm ? SEARCH.react + SEARCH.reactFar * Math.min(1, distance / SENSES.calmRange) : SEARCH.reactAgain, hurry);
    if (this.state === 'idle') this.enter('search');
  }

  /** A sound from the previous step. */
  hear(n: Noise) {
    if (n.lure && this.def.faction !== 'possessed') return;
    if (!this.alive || !this.unaware || this.rival) return;
    if (n.pos.x === this.noiseAt.x && n.pos.z === this.noiseAt.z && n.pos.y === this.noiseAt.y) return;
    if (!this.senses.hears(n, this, this.ways.field)) return;
    // Only friends pass on where the player is. Humans don't go looking for other people's trouble, the possessed do.
    const friend = !n.by || n.by === this.def.faction;
    if (!friend && this.def.faction !== 'possessed') return;
    const at = (friend && n.known) || n.pos;
    const { search } = this;
    const loud = n.radius >= SENSES.loud || (friend && (this.def.faction === 'gangster' || this.def.faction === 'militia'));
    if (n.fromPlayer) this.ctx.emit({ type: 'heard' });
    if (this.senses.awareness !== 'calm') {
      // Under sustained fire, follow the first lead for a moment before switching.
      if (this.ctx.time - search.leadAt < 0.5) return;
      const same = Math.hypot(at.x - search.lead.x, at.z - search.lead.z) < SEARCH.same;
      if (search.mode === 'go' || same) {
        search.hurry ||= loud;
        return search.follow(at);
      }
    }
    this.investigate(at, Math.hypot(at.x - this.pos.x, at.z - this.pos.z), loud);
  }

  /** The player is spotted: scream, which tells the others, and attack. */
  protected engage() {
    const { senses, state } = this;
    if (senses.awareness === 'combat') return;
    senses.awareness = 'combat';
    senses.spot = 1;
    senses.sawPlayer();
    if (this.quiet) {
      if (state === 'idle' || state === 'search') this.enter('chase');
      return;
    }
    if (state !== 'idle' && state !== 'search') return this.noise(SENSES.shout, senses.lastSeen);
    if (!this.alerted) return this.scream();
    this.noise(SENSES.shout, senses.lastSeen);
    this.say(this.def.voice.groan, CROWD.alertCue, this.def.pitch * 1.12);
    this.enter('chase');
  }

  protected scream() {
    this.alerted = true;
    this.enter('alert');
    this.play('Alert');
    this.say(this.def.voice.alert, CROWD.alertCue);
    this.noise(SENSES.shout, this.ctx.player.pos);
  }

  private updateSearch(dt: number) {
    const { ctx, senses, search } = this;
    if (this.rival || (this.hunting && ctx.playerAlive) || (!this.hunting && senses.awareness === 'combat')) return this.enter('chase');
    if (!this.hunting && ctx.time - search.leadAt > SENSES.calmAfter) {
      senses.awareness = 'calm';
      senses.spot = 0;
      return this.enter('idle');
    }
    this.seek(dt);
  }

  // Taking hits ---------------------------------------------------------------------------------------------------

  hurt(d: Damage): boolean {
    if (!this.alive) return false;
    const { def, ctx, body } = this;
    const legs = d.zone === 'leg';
    const surprised = this.unaware && !d.attacker;
    const amount = d.amount * (surprised && d.source === 'machete' ? SENSES.sneak : 1);
    this.hp -= amount;
    const shove = (d.force + Math.min(R.shoveMax, amount * R.shove) + (legs ? R.legShove : 0)) * def.knock;
    body.shove(d.dir.x * shove, d.dir.z * shove);
    if (this.hp <= 0) {
      this.die(d);
      return true;
    }
    if (d.attacker) this.setRival(d.attacker as Enemy);
    else {
      // Whoever shoots it from the side of a fight gets its attention.
      if (this.rival && this.hostile(this.rival)) this.setRival(null);
      this.foeIn = FOES.hitByPlayer;
    }
    if (ctx.time - this.criedAt > R.cryEvery) {
      this.criedAt = ctx.time;
      this.say(def.voice.hurt, R.hurtCue);
      this.noise(SENSES.cry);
    }
    // All pellets of a shell share one roll, however many zones they hit.
    if (d.attackId !== this.lastAttack) {
      this.lastAttack = d.attackId;
      this.knockChance = 0;
      this.knockRoll = ctx.rng.next();
    }
    this.knockChance += (d.knockdown ?? 0) * def.topple;
    this.slowLeft = R.slowTime;
    // Halfway up counts as standing again.
    if (this.standing || (this.state === 'rise' && this.stateTime > ENEMY_CLIPS[this.kind].GetUp.seconds * R.upAgain)) {
      let down = this.flying || this.knockChance > this.knockRoll;
      if (legs) {
        this.legDamage += amount;
        const by = d.attacker?.pos ?? ctx.player.pos;
        const near = !def.kneels && amount >= R.tripDamage && Math.hypot(by.x - this.pos.x, by.z - this.pos.z) <= R.tripNear;
        down ||= near || this.legDamage >= def.tripAt;
      }
      if (!down) this.flinch(d, amount);
      else if (!def.kneels) this.fall(d);
      else if (ctx.time < this.kneelsAgain) this.flinch(d, amount);
      else this.kneel();
    }
    if (surprised) this.startle();
    return false;
  }

  /** Hit by the player while unaware: face the blow and hurry towards it. */
  private startle() {
    const p = this.ctx.player.pos;
    if (this.standing) this.yaw = Math.atan2(this.pos.x - p.x, this.pos.z - p.z);
    this.senses.awareness = 'alert';
    this.senses.spot = Math.max(this.senses.spot, 0.9);
    this.search.start(p, false, 0, true);
    if (this.state === 'idle') this.enter('search');
  }

  protected setRival(enemy: Enemy | null) {
    if (enemy === this || (enemy && !enemy.alive)) return;
    // A stray bullet doesn't split a gang. The possessed don't care who it was.
    if (enemy && this.def.faction !== 'possessed' && !this.hostile(enemy)) return;
    if (enemy) this.rivalUntil = this.ctx.time + CROWD.grudge;
    if (enemy === this.rival) return;
    this.rival = enemy;
    this.guide.reset();
    // An attack wound up against somebody else doesn't carry over.
    if (this.state === 'attack' || this.state === 'idle' || this.state === 'search') this.enter('chase');
  }

  private flinch(d: Damage, amount: number) {
    const { ctx: { time }, def } = this;
    this.pain = Math.max(0, this.pain - ((time - this.painAt) * def.flinchAt) / R.memory) + amount;
    this.painAt = time;
    if (time - this.flinchedAt > R.chain) this.flinches = 0;
    const rest = amount >= R.heavy ? R.heavyRest : R.rest + R.restMore * Math.max(0, this.flinches - 1);
    if (time - this.flinchedAt < rest) return;
    if (d.zone !== 'leg' && !d.attacker && this.pain < def.flinchAt * (d.zone === 'head' ? R.headShare : 1)) return;
    // Which side was hit? Left is (-cos, sin).
    const left = (d.pos.x - this.pos.x) * -Math.cos(this.yaw) + (d.pos.z - this.pos.z) * Math.sin(this.yaw);
    this.stagger(d.zone === 'leg' ? 'LegHit' : d.zone === 'head' ? 'FlinchHead' : left > 0 ? 'FlinchL' : 'FlinchR', 1);
  }

  /** Too heavy to be thrown over: down on one knee, which leaves him open for a while. */
  private kneel() {
    this.stagger('Kneel', 1);
    this.legDamage = 0;
    this.kneelsAgain = this.ctx.time + this.hold + R.kneelRest;
  }

  /** Interrupts whatever it was doing. */
  stagger(clip: string, rate: number) {
    if (this.state === 'climb') this.body.drop();
    this.guide.cancelLink();
    this.enter('flinch');
    this.play(clip, rate);
    this.hold = ENEMY_CLIPS[this.kind][clip].seconds / rate;
    this.pain = 0;
    this.flinches++;
    this.flinchedAt = this.ctx.time;
  }

  /** The machete caught its blow. */
  private reel() {
    const p = this.targetPos;
    const x = this.pos.x - p.x, z = this.pos.z - p.z, l = Math.hypot(x, z) || 1;
    this.stagger('FlinchHead', R.reelRate);
    this.body.shove((x / l) * R.reelPush, (z / l) * R.reelPush);
    this.cooldown = this.hold + R.reelWait;
  }

  private fall(d: Damage) {
    const { charged } = this;
    if (this.flying) {
      // Continue from where the leap's clip has the body.
      this.body.shift(0, R.shotDownLift, 0);
      this.body.drop();
    } else if (this.state === 'climb') this.body.drop();
    this.guide.cancelLink();
    this.enter('fall');
    this.throwBack(d);
    this.legDamage = this.pain = 0;
    if (charged) this.goOff(!d.attacker);
  }

  /** The clip throws the body on its back, so face the blow to fall away from it. */
  private throwBack(d: Damage) {
    this.play('KnockBack');
    this.fallYaw = Math.atan2(d.dir.x, d.dir.z);
    this.spillPower = this.body.shoved;
  }

  private die(d: Damage) {
    const { ctx, state, charged } = this;
    const lying = state === 'lie' || (state === 'rise' && this.stateTime < 0.25);
    if (this.flying || state === 'climb') this.body.drop();
    this.enter('dead');
    this.alive = false;
    this.hp = 0;
    this.diedAt = ctx.time;
    this.rival = null;
    if (lying) {
      // Already on the ground: stay there.
      if (state !== 'lie') this.play('DownIdle');
      this.anim.speed = 0;
    } else if (state !== 'fall') {
      // A fall ends in a lying pose by itself, so that one just goes on.
      const behind = d.dir.x * Math.sin(this.yaw) + d.dir.z * Math.cos(this.yaw) < 0;
      this.spillPower = this.body.shoved;
      if (d.zone === 'head') this.play('DeathHead');
      else if (behind) this.play('DeathFront');
      else if (this.body.shoved >= R.thrown && !this.def.kneels) {
        this.throwBack(d);
        this.yaw = this.fallYaw;
      } else this.play('DeathBack');
    }
    this.say(this.def.voice.death, R.deathCue);
    this.noise(SENSES.death);
    const gun = this.dress && HUMAN_GUNS[this.dress.gun];
    ctx.enemyDied(this.kind, copy3(this.pos), gun?.ammo, this.carried, gun?.drops);
    if (charged) this.goOff(!d.attacker);
  }

  /** A melee blow along the committed facing, `power` multiplying its damage. True if it hit the target. */
  protected strike(reach: number, width: number, push = this.def.push, power = 1): boolean {
    const result = strike(this, reach, width, push, this.def.damage * power);
    if (result === 'guarded') this.reel();
    return result === 'guarded' || result === 'hit';
  }
}
