import type { GameEvent, WeaponId } from '../core/events';
import { BUTTONS, emptyInput, type InputFrame } from '../core/input';
import { copy3, wrapAngle, type Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import type { Route } from '../world/cableway';
import type { MapEntity, SeaDef } from '../world/mapFormat';
import { NavGrid, type NavData } from '../world/nav';
import type { CollisionWorld } from '../world/trace';
import type { Undergrowth } from '../world/undergrowth';
import type { EnemyKind, Faction } from '../data/enemies';
import type { PickupKind } from '../data/pickups';
import { MACHETE } from '../data/weapons';
import { Arena } from './arena';
import { CableCars } from './cableCar';
import { Enemies } from './enemies';
import { Health } from './health';
import { Inventory, newItem, type Item } from './inventory';
import { Pickups } from './pickups';
import { Player } from './player';
import { Raid } from './raid';
import { Target } from './targets';
import { Turret } from './turret';
import { Waves } from './waves';
import type { Actor, Noise, PlayerHit, SimContext } from './types';
import { Weapons } from './weapons';

export const SIM_HZ = 120;
/** How fast `loudness` fades, per second. Slow enough to join footsteps into one level. */
const HEARD_FADE = 2.2;
/** What the hands can't do while they are in the backpack. */
const HANDS = ['fire', 'ads', 'melee', 'kick', 'reload', 'inspect', 'slot1', 'slot2', 'slot3', 'slot4', 'next', 'prev'] as const;

/** Owns all gameplay state. Deterministic for a given seed and input sequence. */
export class Sim implements SimContext {
  readonly rng: Rng;
  readonly player = new Player();
  readonly weapons = new Weapons();
  readonly health = new Health();
  readonly actors: Actor[] = [];
  readonly targets: Target[] = [];
  readonly nav: NavGrid;
  readonly enemies: Enemies;
  readonly inventory: Inventory;
  readonly pickups: Pickups;
  readonly arena: Arena;
  readonly waves: Waves;
  readonly raid: Raid;
  readonly cars?: CableCars;
  readonly turrets: Turret[] = [];
  readonly input: InputFrame = emptyInput();
  noises: Noise[] = [];
  private pending: Noise[] = [];
  time = 0;
  tick = 0;
  kills = 0;
  /** How far the player can be heard right now, metres. Fades after each sound. */
  loudness = 0;
  private freeze = 0;
  private attacks = 0;
  private nextId = 1;
  private readonly prev: InputFrame = emptyInput();
  private readonly latch: InputFrame = emptyInput();
  private readonly events: GameEvent[] = [];
  private readonly starts: Extract<MapEntity, { type: 'player_start' }>[];
  private start: Extract<MapEntity, { type: 'player_start' }>;
  /** Always begin at this one of the map's starts instead of a random one. */
  startAt: number | null = null;

  constructor(readonly world: CollisionWorld, readonly entities: readonly MapEntity[], seed = 1, readonly wild?: Undergrowth, route?: Route, readonly sea?: SeaDef,
    ready?: { man: NavData; giant: NavData }) {
    this.rng = new Rng(seed);
    this.weapons.vest = this.health;
    this.nav = new NavGrid(world, undefined, undefined, ready?.man);
    this.enemies = new Enemies(this, ready?.giant);
    this.inventory = new Inventory(this);
    this.pickups = new Pickups(this);
    this.arena = new Arena(this);
    this.waves = new Waves(this);
    this.raid = new Raid(this, entities);
    this.starts = entities.filter((e) => e.type === 'player_start');
    this.start = this.starts[0];
    for (const e of entities) {
      if (e.type === 'target') this.targets.push(new Target(this.nextId++, e.kind, xyz(e.at), rad(e.yaw), e.travel));
      if (e.type === 'pickup') this.pickups.add(newItem(e.item), xyz(e.at), true);
      if (e.type === 'turret') this.turrets.push(new Turret(e));
    }
    this.actors.push(...this.targets);
    // After the ways and the pickups, which must not rest on a cabin.
    if (route) this.cars = new CableCars(this, route);
    this.restart();
  }

  /** Everything back to how the map starts. */
  restart() {
    if (this.starts.length > 1) this.start = this.starts[this.startAt ?? this.rng.int(0, this.starts.length - 1)] ?? this.starts[0];
    this.respawn();
    this.waves.stop();
    this.enemies.clear();
    this.inventory.reset();
    this.pickups.reset();
    this.raid.restart();
    this.cars?.restart();
    this.kills = this.loudness = 0;
    this.noises.length = this.pending.length = 0;
    for (const e of this.entities) {
      if (e.type === 'enemy_spawn') this.enemies.spawn(e.enemy, xyz(e.at), rad(e.yaw), {
        hunting: false, roams: !e.still, dormant: e.dormant && this.raid.state === 'on',
        emergeAt: e.emergeAt && xyz(e.emergeAt),
        routes: e.dormant && this.raid.state === 'on' ? this.raid.streetsNear(xyz(e.at)) : undefined,
      });
    }
    this.raid.station?.reset(this);
  }

  respawn() {
    this.player.spawn(xyz(this.start.at), rad(this.start.yaw));
    this.health.reset();
    this.weapons.reset();
  }

  /** Standing still for a hit. */
  get frozen() { return this.freeze > 0; }

  get startYaw() { return rad(this.start.yaw); }

  step(input: InputFrame, dt = 1 / SIM_HZ) {
    if (this.raid.state === 'expired' || this.raid.state === 'out') return;
    if (this.raid.aboard) {
      // The passenger got away. Keep the shore alive during the trip out.
      this.time += dt;
      this.tick++;
      this.noises.length = this.pending.length = 0;
      this.enemies.update(dt);
      this.raid.ride(dt);
      return;
    }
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
    if (this.inventory.open) for (const b of HANDS) f[b] = false;
    const heard = this.noises;
    this.noises = this.pending;
    this.pending = heard;
    heard.length = 0;
    this.time += dt;
    this.tick++;
    this.loudness *= Math.exp(-HEARD_FADE * dt);
    this.player.noTacSprint = this.weapons.noTacSprint;
    this.cars?.move(dt);
    this.player.update(dt, this);
    this.cars?.settle();
    this.weapons.update(dt, this);
    this.health.update(dt);
    // After the weapons, which judge shots at moving bodies by the step before.
    for (const a of this.actors) a.prevPos.copy(a.pos);
    for (const t of this.targets) t.update(dt, this);
    this.enemies.update(dt);
    this.waves.update(dt);
    this.pickups.update(dt);
    this.raid.advancePickup(dt);
    this.inventory.update(dt);
    this.raid.update(dt);
    // The practice turret keeps out of real fights.
    if (this.waves.state === 'off') for (const t of this.turrets) t.update(dt, this);
    if (this.player.fellOut) this.player.spawn(xyz(this.start.at), rad(this.start.yaw));
    Object.assign(this.prev, f);
  }

  pressed(b: keyof InputFrame) { return !!this.input[b] && !this.prev[b]; }
  released(b: keyof InputFrame) { return !this.input[b] && !!this.prev[b]; }

  emit(e: GameEvent) {
    if (e.type === 'hitstop') this.freeze = Math.max(this.freeze, e.time);
    if (e.type === 'hit' && e.killed) this.kills++;
    this.events.push(e);
  }

  get playerAlive() { return this.health.alive && !this.raid.aboard; }

  sees(from: Vec3, to: Vec3) { return this.world.clear(from, to) && (!this.wild || this.wild.clear(from, to)); }

  noise(pos: Vec3, radius: number, fromPlayer: boolean, known?: Vec3, by?: Faction) {
    if (fromPlayer) this.loudness = Math.max(this.loudness, radius);
    this.pending.push({ pos: copy3(pos), radius, fromPlayer, known: known && copy3(known), by });
  }

  nextAttackId() { return ++this.attacks; }

  /** A signal points to the stop, without contributing to the player's gunfire alarm. */
  lure(pos: Vec3, radius: number) {
    this.pending.push({ pos: copy3(pos), radius, fromPlayer: false, lure: true });
  }

  hurtPlayer(hit: PlayerHit): 'hit' | 'guarded' | 'none' {
    if (!this.playerAlive) return 'none';
    const { player, weapons } = this;
    const dx = player.pos.x - hit.from.x, dz = player.pos.z - hit.from.z;
    const dist = Math.hypot(dx, dz) || 1;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - player.yaw));
    const guarded = hit.kind === 'melee' && weapons.guarding && off <= (MACHETE.guard.arc * Math.PI) / 360;
    const push = hit.push * (guarded ? MACHETE.guard.push : 1);
    player.push((dx / dist) * push, 0, (dz / dist) * push);
    if (guarded) {
      weapons.guardHit();
      this.emit({ type: 'sound', name: 'impact_metal' });
      this.emit({ type: 'shake', amount: MACHETE.guard.shake });
    }
    this.health.hurt(hit.amount * (guarded ? MACHETE.guard.damage : 1), hit.from, 'enemy', this);
    return guarded ? 'guarded' : 'hit';
  }

  get containers() { return this.raid.containers; }

  enemyDied(kind: EnemyKind, pos: Vec3, ammo?: PickupKind, carried: readonly Item[] = [], gun?: WeaponId) {
    // Finds are worth nothing outside a raid.
    this.pickups.drop(kind, pos, ammo, this.raid.state === 'on' ? carried : [], gun);
  }

  /** Hands over everything that happened since the last call. */
  drain(handle: (e: GameEvent) => void) {
    for (const e of this.events) handle(e);
    this.events.length = 0;
  }
}

const rad = (deg = 0) => (deg * Math.PI) / 180;
const xyz = (a: readonly [number, number, number]): Vec3 => ({ x: a[0], y: a[1], z: a[2] });
