import type { DamageSource, GameEvent } from '../core/events';
import { BUTTONS, emptyInput, type InputFrame } from '../core/input';
import type { Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import type { MapEntity } from '../world/mapFormat';
import type { CollisionWorld } from '../world/trace';
import { HEALTH } from '../data/health';
import { ARENA_SUPPLY } from '../data/targets';
import { Health } from './health';
import { Player } from './player';
import { Target } from './targets';
import { Turret } from './turret';
import type { SimContext } from './types';
import { Weapons } from './weapons';

export const SIM_HZ = 120;

export interface Noise { pos: Vec3; radius: number; fromPlayer: boolean }

/** Owns all gameplay state. Deterministic for a given seed and input sequence. */
export class Sim implements SimContext {
  readonly rng: Rng;
  readonly player = new Player();
  readonly weapons = new Weapons();
  readonly health = new Health();
  readonly actors: Target[] = [];
  readonly turrets: Turret[] = [];
  readonly input: InputFrame = emptyInput();
  /** Sounds made this step, for enemies to hear. */
  readonly noises: Noise[] = [];
  time = 0;
  tick = 0;
  kills = 0;
  private freeze = 0;
  private attacks = 0;
  private nextId = 1;
  private readonly prev: InputFrame = emptyInput();
  private readonly latch: InputFrame = emptyInput();
  private readonly events: GameEvent[] = [];
  private readonly start: Extract<MapEntity, { type: 'player_start' }>;

  constructor(readonly world: CollisionWorld, readonly entities: readonly MapEntity[], seed = 1) {
    this.rng = new Rng(seed);
    this.start = entities.find((e) => e.type === 'player_start')!;
    for (const e of entities) {
      if (e.type === 'target') this.actors.push(new Target(this.nextId++, e.kind, xyz(e.at), rad(e.yaw), e.travel));
      if (e.type === 'turret') this.turrets.push(new Turret(e));
    }
    this.respawn();
  }

  respawn() {
    this.player.spawn(xyz(this.start.at), rad(this.start.yaw));
    this.health.reset();
    this.weapons.reset();
  }

  get startYaw() { return rad(this.start.yaw); }

  step(input: InputFrame, dt = 1 / SIM_HZ) {
    // Taps during a freeze are kept for the first step after it.
    if (this.freeze > 0) {
      this.freeze -= dt;
      for (const b of BUTTONS) this.latch[b] ||= input[b];
      return;
    }
    const f = this.input;
    f.moveX = input.moveX;
    f.moveY = input.moveY;
    f.yaw = input.yaw;
    f.pitch = input.pitch;
    for (const b of BUTTONS) {
      f[b] = input[b] || this.latch[b];
      this.latch[b] = false;
    }
    if (!this.health.alive) {
      f.moveX = f.moveY = 0;
      for (const b of BUTTONS) f[b] = false;
    }
    this.noises.length = 0;
    this.time += dt;
    this.tick++;
    this.player.noTacSprint = this.weapons.noTacSprint;
    this.player.update(dt, this);
    this.weapons.update(dt, this);
    this.health.update(dt, f.plate, this);
    for (const a of this.actors) a.update(dt, this);
    for (const t of this.turrets) t.update(dt, this);
    if (this.player.fellOut) this.player.spawn(xyz(this.start.at), rad(this.start.yaw));
    Object.assign(this.prev, f);
  }

  pressed(b: keyof InputFrame) { return !!this.input[b] && !this.prev[b]; }
  released(b: keyof InputFrame) { return !this.input[b] && !!this.prev[b]; }

  emit(e: GameEvent) {
    if (e.type === 'hitstop') this.freeze = Math.max(this.freeze, e.time);
    if (e.type === 'hit' && e.killed) {
      this.kills++;
      this.resupply();
    }
    this.events.push(e);
  }

  /** The practice arena never runs dry: every kill returns some ammo and a plate. Real drops replace this. */
  private resupply() {
    for (const id of ['smg', 'shotgun'] as const) this.weapons.giveAmmo(id, ARENA_SUPPLY[id]);
    this.health.spare = Math.min(HEALTH.startSpare, this.health.spare + 1);
  }

  noise(pos: Vec3, radius: number, fromPlayer: boolean) {
    this.noises.push({ pos: { x: pos.x, y: pos.y, z: pos.z }, radius, fromPlayer });
  }

  nextAttackId() { return ++this.attacks; }

  hurtPlayer(amount: number, from: Vec3 | null, source: DamageSource = 'enemy') {
    this.health.hurt(amount, from, source, this);
  }

  /** Hands over everything that happened since the last call. */
  drain(handle: (e: GameEvent) => void) {
    for (const e of this.events) handle(e);
    this.events.length = 0;
  }
}

const rad = (deg = 0) => (deg * Math.PI) / 180;
const xyz = (a: readonly [number, number, number]): Vec3 => ({ x: a[0], y: a[1], z: a[2] });
