import type { HitZone, Surface, WeaponId } from '../core/events';
import type { Button } from '../core/input';
import { aimDir, approach, clamp, copy3, lerp, v3, wrapAngle, type Vec3 } from '../core/math';
import type { SoundName } from '../data/sounds';
import { PLATING } from '../data/health';
import { INVENTORY } from '../data/items';
import { CLIPS, HANDLING, KICK, MACHETE, WEAPON_IDS, WEAPONS, type ModelId, type WeaponDef } from '../data/weapons';
import { newHit } from '../world/trace';
import { newItem, type Item } from './inventory';
import type { Actor, Hitbox, SimContext } from './types';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
/** Stratified pellet radii, shuffled so neighbours in angle differ in radius. */
const PELLET_RING = [0, 4, 2, 6, 1, 5, 3, 7];

/** What the viewmodel plays. `seq` grows with every clip change. */
export interface WeaponAnim {
  seq: number;
  /** The model on screen. */
  weapon: ModelId;
  clip: string;
  /** Clip time in seconds at which it started. */
  at: number;
  /** Clip time now. Keeps growing in loops. */
  time: number;
  loop: boolean;
  rate: number;
  /** Seconds to blend from the previous pose. 0 where the clips meet in the same pose. */
  fade: number;
}

/** Where plates go. Health is one. */
export interface Vest {
  /** How many plates could be put in now. */
  readonly room: number;
  /** Plates carried. */
  readonly spare: number;
  /** One is in. */
  seat(): void;
}

/**
 * plateOut, plate: the gun goes down, then plates go in one after another.
 * ready: anything goes. fire, fireEnd, pump (or the rifle's bolt): the tail of a shot; the next one is held back only by the fire interval.
 */
type Phase =
  | 'ready' | 'fire' | 'fireEnd' | 'pump' | 'reload' | 'shellStart' | 'shellInsert' | 'shellEnd' | 'switchOut' | 'switchIn'
  | 'inspect' | 'swing' | 'charge' | 'guard' | 'plateOut' | 'plate';

const FIREABLE: ReadonlySet<Phase> = new Set<Phase>(['ready', 'fire', 'fireEnd', 'pump', 'inspect']);
const RELOADS: ReadonlySet<Phase> = new Set<Phase>(['reload', 'shellStart', 'shellInsert', 'shellEnd']);
/** What the hands drop for a plate. Shots and swings are finished first. */
const PLATEABLE: ReadonlySet<Phase> = new Set<Phase>(['ready', 'inspect', 'guard', ...RELOADS]);
/** Two guns and the blade, by the keys that draw them. */
const SLOT_KEYS = ['slot1', 'slot2', 'slot3'] as const satisfies readonly Button[];
export const GUN_SLOTS = 2, BLADE = 2;

/**
 * Distance along a ray (unit d) to a capsule, 0 when it starts inside, or -1 on a miss.
 * Handles capsules shrunk to a sphere and rays parallel to the axis.
 */
export function rayCapsule(o: Vec3, d: Vec3, a: Vec3, b: Vec3, r: number): number {
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z;
  const oax = o.x - a.x, oay = o.y - a.y, oaz = o.z - a.z;
  const baba = bax * bax + bay * bay + baz * baz;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const u = baba > 1e-9 ? clamp(baoa / baba, 0, 1) : 0;
  const ix = oax - bax * u, iy = oay - bay * u, iz = oaz - baz * u;
  if (ix * ix + iy * iy + iz * iz <= r * r) return 0;
  const bard = bax * d.x + bay * d.y + baz * d.z;
  const A = baba - bard * bard;
  if (A > 1e-9 * Math.max(1, baba)) {
    const rdoa = d.x * oax + d.y * oay + d.z * oaz;
    const B = baba * rdoa - baoa * bard;
    const C = baba * (oax * oax + oay * oay + oaz * oaz) - baoa * baoa - r * r * baba;
    const h = B * B - A * C;
    if (h < 0) return -1;
    const t = (-B - Math.sqrt(h)) / A;
    const y = baoa + t * bard;
    if (y > 0 && y < baba) return t >= 0 ? t : -1;
  }
  const ta = raySphere(o, d, a, r);
  const tb = raySphere(o, d, b, r);
  return ta < 0 ? tb : tb < 0 ? ta : Math.min(ta, tb);
}

function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number {
  const x = o.x - c.x, y = o.y - c.y, z = o.z - c.z;
  const b = x * d.x + y * d.y + z * d.z;
  const h = b * b - (x * x + y * y + z * z - r * r);
  if (h < 0) return -1;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : -1;
}

/** Damage multiplier at a distance in metres. */
export function falloff(def: WeaponDef, dist: number): number {
  const { near, far, min } = def.falloff;
  return dist <= near ? 1 : lerp(1, min, clamp((dist - near) / Math.max(1e-6, far - near), 0, 1));
}

/** Pellets of one shot that landed on one zone of one actor. */
interface Wound { actor: Actor; zone: HitZone; amount: number; force: number; share: number; count: number; pos: Vec3; dir: Vec3 }

export class Weapons {
  current: WeaponId = 'revolver';
  /** 0 hip, 1 fully aimed. Linear over the ADS time. */
  aim = 0;
  /** Machete charge 0..1. */
  charge = 0;
  /** Reload progress 0..1, 0 when not reloading. */
  reloading = 0;
  /** Spread half-angle in radians. */
  spread = 0;
  /** The machete is up and can block. */
  guarding = false;
  /** Seconds since the last kick began. Runs slower in a tired one, and the leg and the gun with it. */
  kickTime = Infinity;
  /** 0 ready, 1 lowered for sprinting. The gun can't fire until it is back at 0. */
  lowered = 0;
  /** Counts shots, for the muzzle light. */
  shots = 0;
  /** Which way the running swing travels: 1 and -1 alternate, 0 is the finisher or a chop. */
  swingSide = 1;
  readonly anim: WeaponAnim = { seq: 0, weapon: 'revolver', clip: 'Idle', at: 0, time: 0, loop: true, rate: 1, fade: 0 };
  /**
   * Called when the player has pulled against recoil: that part of the recoil offset becomes their own aim. Whoever owns
   * the mouse angles adds these radians to them. Without it the offset stays in player.recoilPitch and recoilYaw.
   */
  onFold: ((yaw: number, pitch: number) => void) | null = null;

  /** The vest plates go into. Set by whoever owns the health. */
  vest: Vest | null = null;
  /** Plates still to put in, the one in hand included. */
  private plates = 0;
  /** Seconds the running plate took before its clip: the gun going down, or nothing when it follows another plate. */
  private lead = 0;

  /** What is carried: two guns, either of which may be missing, and the blade, which is always there. The inventory moves things in and out. */
  readonly slots: (Item | null)[] = [null, null, null];
  /** The slot in hand, and what was in it. When that is gone something else has to be drawn. */
  held = 0;
  private hand!: Item;
  private readonly spare = {} as Record<WeaponId, number>;
  private phase: Phase = 'ready';
  /** Seconds in the phase. For swings, the clip time. */
  private t = 0;
  /** Seconds until the next shot. Goes negative, so a late step can be made up for. */
  private cool = 0;
  /** Seconds left of a buffered click. */
  private want = 0;
  /** Blocks firing after a kick or an interrupted shell reload. */
  private gate = 0;
  private wantReload = false;
  private sinceShot = Infinity;
  /** Sprint was pressed since the last shot. */
  private runAsked = false;
  private sinceDry = Infinity;
  private burst = 0;
  private bloom = 0;
  private next: number | null = null;
  private wasAiming = false;
  private shellsPlanned = 0;
  private shellsDone = 0;

  private struck = false;
  /** The swing has made its sound. */
  private voiced = false;
  private power = 0;
  /** Speed of the running swing or charge. Below 1 when it began short of stamina. */
  private pace = 1;
  private combo = 0;
  private sinceSwing = Infinity;
  private queued = false;
  private released = false;
  private ran = false;
  private flew = false;
  private kicked = true;
  private kickRan = false;
  private kickPace = 1;

  /** Kick still on its way to the view, and the part of it that is there and will come back. Radians. */
  private riseP = 0;
  private riseY = 0;
  private recP = 0;
  private recY = 0;
  private lastPitch = NaN;
  private lastYaw = 0;

  private readonly eye = v3();
  private readonly dir = v3();
  private readonly ray = v3();
  private readonly to = v3();
  private readonly from = v3();
  private dt = 1;
  private readonly trace = newHit();
  private readonly wounds: Wound[] = [];
  private hitActor: Actor | null = null;
  private hitBox: Hitbox | null = null;
  private hitDist = 0;

  constructor() {
    this.reset();
  }

  get def(): WeaponDef { return WEAPONS[this.current]; }
  get mag() { return this.hand.mag; }
  /** Spare rounds, -1 when unlimited. */
  get reserve() { return this.spare[this.current]; }
  /** Spare rounds of any weapon, -1 when unlimited. */
  reserveOf(id: WeaponId) { return this.spare[id]; }
  get switching() { return this.phase === 'switchOut' || this.phase === 'switchIn'; }
  /** The weapon is down for a kick. It can't be used, and nothing else can start with it. */
  get kicking() { return this.kickTime < KICK.gunDown; }
  /** The hands are busy with plates. */
  private get platingUp() { return this.phase === 'plateOut' || this.phase === 'plate'; }
  /** How far the plate in hand is in, 0..1. 0 when there is none, and once it is in. */
  get plating(): number {
    if (!this.platingUp || (this.phase === 'plate' && this.t >= PLATING.insert_s)) return 0;
    const lead = this.phase === 'plateOut' ? this.clip('SwitchOut').seconds : this.lead;
    return clamp(((this.phase === 'plate' ? lead : 0) + this.t) / (lead + PLATING.insert_s), 0.001, 1);
  }
  /** Sprinting is allowed, but not the tactical sprint. */
  get noTacSprint() { return RELOADS.has(this.phase) || this.platingUp; }

  /** What a raid begins with: full magazines, spare rounds for the guns that are there, the first one in hand. */
  reset({ guns, melee } = INVENTORY.start) {
    for (const id of WEAPON_IDS) this.spare[id] = guns.includes(id) ? WEAPONS[id].reserveStart : 0;
    for (let i = 0; i < GUN_SLOTS; i++) this.slots[i] = guns[i] ? newItem(guns[i]) : null;
    this.slots[BLADE] = newItem(melee);
    this.held = guns.length ? 0 : BLADE;
    this.hand = this.slots[this.held]!;
    this.current = this.hand.id as WeaponId;
    this.next = null;
    this.aim = this.charge = this.reloading = this.lowered = 0;
    this.cool = this.want = this.gate = this.burst = this.bloom = 0;
    this.combo = this.power = this.plates = 0;
    this.sinceShot = this.sinceDry = this.sinceSwing = this.kickTime = Infinity;
    this.riseP = this.riseY = this.recP = this.recY = 0;
    this.lastPitch = NaN;
    this.wantReload = this.queued = this.guarding = this.wasAiming = false;
    this.kicked = true;
    this.enter('switchIn', 'SwitchIn', 0, 0);
  }

  /** Adds spare rounds and returns how many fitted. */
  giveAmmo(id: WeaponId, n: number): number {
    const max = WEAPONS[id].reserveMax;
    if (max < 0) return 0;
    const got = Math.min(n, max - this.spare[id]);
    this.spare[id] += got;
    return got;
  }

  /** Is there a gun for these rounds in the hands or on the back? */
  carries(id: WeaponId) { return this.slots.some((s) => s?.id === id); }

  /** The inventory took away or replaced what was in hand: follow it to its new slot, or draw what there is. */
  private refit() {
    const moved = this.slots.indexOf(this.hand);
    if (moved >= 0) {
      this.held = moved;
      return;
    }
    if (this.next !== null && this.slots[this.next]) this.held = this.next;
    if (!this.slots[this.held]) this.held = this.slots.findIndex((s) => s);
    this.endBlade();
    this.draw(this.held, 0);
    this.aim = this.reloading = 0;
    this.want = 0;
    this.wantReload = this.wasAiming = false;
  }

  /** Has the weapon of a slot come up. */
  private draw(slot: number, at: number) {
    this.plates = 0;
    this.held = slot;
    this.hand = this.slots[slot]!;
    this.current = this.hand.id as WeaponId;
    this.next = null;
    this.bloom = this.burst = 0;
    this.enter('switchIn', 'SwitchIn', at, 0);
  }

  /** Call when a guarded hit lands, to show it. */
  guardHit() {
    if (this.guarding) this.play('GuardHit', 0, 0.04);
  }

  update(dt: number, ctx: SimContext) {
    const { player, input } = ctx;
    if (this.slots[this.held] !== this.hand) this.refit();
    this.dt = dt;
    this.eye.x = player.pos.x;
    this.eye.y = player.pos.y + player.eye;
    this.eye.z = player.pos.z;

    this.anim.time += dt * this.anim.rate;
    this.t += this.swinging ? dt * this.pace : dt;
    this.cool -= dt;
    this.sinceShot += dt;
    this.sinceDry += dt;
    this.sinceSwing += dt;
    this.bloom = Math.max(0, this.bloom - this.def.bloom.recover * dt);
    this.recoil(dt, ctx);

    // Requests.
    const mantling = player.state === 'mantle';
    this.updateKick(dt, ctx);
    this.gate = mantling ? Math.max(this.gate, dt) : Math.max(0, this.gate - dt);
    if (ctx.pressed('fire')) this.want = HANDLING.fireBuffer;
    // The buffer doesn't run out while the gun comes up from a sprint, a kick or an interrupted reload.
    else if (this.lowered <= 0 && this.gate <= 0) this.want = Math.max(0, this.want - dt);
    if (ctx.pressed('reload')) this.wantReload = true;
    if (ctx.pressed('sprint')) this.runAsked = true;
    this.requestSwitch(ctx);
    // With a gun in hand the same key kicks.
    if (ctx.pressed('melee') && this.current === 'machete' && !mantling && !this.kicking) this.want = HANDLING.fireBuffer;

    this.updatePlates(dt, ctx);

    this.advance();
    const blade = this.current === 'machete';
    if (blade) this.updateBlade(ctx);
    else this.updateGun(dt, ctx);
    this.guarding = this.phase === 'guard';
    player.straining = this.swinging || this.kicking;

    // Sprint: shooting and aiming cancel it, reloading and melee don't.
    const using = blade
      ? this.phase === 'guard' || this.phase === 'charge'
      : this.wasAiming || this.want > 0 || (this.def.auto && input.fire && this.mag > 0 && !this.busy) || this.sinceShot < (this.runAsked ? HANDLING.sprintAsked : HANDLING.sprintBlock);
    player.blockSprint = using;
    const out = this.def.sprintOut;
    if (player.sprinting && !using && this.phase !== 'swing') this.lowered = Math.min(1, this.lowered + dt / HANDLING.sprintIn);
    else this.lowered = out > 0 ? Math.max(0, this.lowered - dt / out) : 0;

    let speed = this.def.move * lerp(1, this.def.adsMove, blade ? (this.guarding ? 1 : 0) : this.aim);
    if (this.phase === 'charge') speed *= lerp(1, MACHETE.chargeMove, this.charge);
    player.speedMul = speed;
    this.reloading = this.reloadProgress();
    this.spread = this.currentSpread(ctx);
  }

  /** Something other than shooting has the hands. */
  private get busy() { return !FIREABLE.has(this.phase); }
  /** The machete is being swung or charged. */
  private get swinging() { return this.phase === 'swing' || this.phase === 'charge'; }

  // ------------------------------------------------------------------ clips and phases

  private play(clip: string, at = 0, fade = 0.12, rate = 1, model: ModelId = this.current) {
    const a = this.anim;
    a.seq++;
    a.weapon = model;
    a.clip = clip;
    a.at = a.time = at;
    a.fade = fade;
    a.rate = rate;
    a.loop = model !== 'plate' && !!this.clip(clip).loop;
  }

  private enter(phase: Phase, clip: string, at = 0, fade = 0.12, rate = 1) {
    this.phase = phase;
    this.t = at;
    this.play(clip, at, fade, rate);
  }

  private clip(name: string) { return CLIPS[this.current][name]; }

  /** Moves through phases that end by themselves, passing the overshoot on so nothing drifts from the step size. */
  private advance() {
    switch (this.phase) {
      case 'switchOut': {
        const over = this.t - this.clip('SwitchOut').seconds;
        if (over < 0) return;
        this.draw(this.next !== null && this.slots[this.next] ? this.next : this.held, over);
        return;
      }
      case 'switchIn':
        if (this.t < this.clip('SwitchIn').seconds) return;
        this.settle(this.t - this.clip('SwitchIn').seconds);
        return;
      case 'inspect':
        if (this.t >= this.clip('Inspect').seconds) this.settle(this.t - this.clip('Inspect').seconds);
        return;
      default:
    }
  }

  /** Back to rest. A shotgun that was interrupted before its pump does it now. */
  private settle(over = 0) {
    // The rifle's bolt stays open after the last round, so its case leaves as loading starts.
    if (this.hand.cased && this.takesClip) {
      if (this.kicking) this.enter('ready', 'Idle', over, 0);
      else this.startReload();
    } else if (this.hand.cased) {
      this.enter('pump', 'Pump', over, 0.08);
      this.cool = Math.max(this.cool, this.clip('Pump').seconds - over);
    } else this.enter('ready', 'Idle', over, 0);
  }

  private requestSwitch(ctx: SimContext) {
    const { slots } = this;
    let to: number | null = null;
    for (let i = 0; i < SLOT_KEYS.length; i++) if (ctx.pressed(SLOT_KEYS[i]) && slots[i]) to = i;
    const step = (ctx.pressed('next') ? 1 : 0) - (ctx.pressed('prev') ? 1 : 0);
    if (step) {
      to = this.next ?? this.held;
      do to = (to + step + slots.length) % slots.length; while (!slots[to]);
    }
    if (to !== null) {
      this.next = to;
      this.want = 0;
      this.wantReload = false;
    }
    if (this.next === null || this.phase === 'switchOut') return;
    // Asking for a weapon, the one behind the plates included, calls the plates off.
    if (this.platingUp) {
      this.plates = 0;
      if (this.phase === 'plate') this.draw(slots[this.next] ? this.next : this.held, 0);
      else this.phase = 'switchOut';
      return;
    }
    if (this.next === this.held || !slots[this.next]) {
      this.next = null;
      return;
    }
    this.endBlade();
    this.enter('switchOut', 'SwitchOut', 0, 0.06);
    ctx.emit({ type: 'sound', name: 'weapon_switch' });
  }

  // ------------------------------------------------------------------ plates

  /**
   * Every press puts in one more plate, as many as fit, and holding the key goes on until the vest is full. The gun stays down in
   * between. A plate counts when it is home; pulling the trigger, kicking or asking for a weapon before that keeps it.
   */
  private updatePlates(dt: number, ctx: SimContext) {
    const vest = this.vest;
    if (!vest) return;
    if (ctx.pressed('plate')) {
      this.plates++;
      if (vest.spare <= 0) ctx.emit({ type: 'noPlates' });
    }
    const shoot = ctx.pressed('fire');
    this.plates = shoot ? 0 : Math.min(this.plates, vest.room);

    if (!this.platingUp) {
      const free = PLATEABLE.has(this.phase) && !this.kicking && this.next === null && ctx.player.state !== 'mantle';
      if (this.plates === 0 || !free) return;
      this.endBlade();
      this.wantReload = false;
      this.enter('plateOut', 'SwitchOut', 0, 0.06);
      ctx.emit({ type: 'sound', name: 'weapon_switch' });
      return;
    }

    // The click that calls it off is kept until the gun is up.
    if (shoot) this.gate = Math.max(this.gate, this.clip('SwitchIn').seconds);
    if (this.phase === 'plateOut') {
      const out = this.clip('SwitchOut').seconds;
      if (this.plates === 0) this.enter('switchIn', 'SwitchIn', 0, PLATING.cancelFade);
      else if (this.t >= out) this.insert(this.t - out, out);
      return;
    }
    if (this.crossed(PLATING.sound, dt)) ctx.emit({ type: 'sound', name: 'plate_insert' });
    if (this.plates > 0 && this.crossed(PLATING.insert_s, dt)) {
      vest.seat();
      this.plates--;
    }
    const over = this.t - PLATING.seconds;
    if (shoot || (this.plates === 0 && this.t < PLATING.insert_s)) this.draw(this.held, 0);
    else if (over >= 0) {
      if (this.plates > 0 || (ctx.input.plate && vest.room > 0)) {
        this.plates = Math.max(1, this.plates);
        this.insert(over, 0);
      } else this.draw(this.held, over);
    }
  }

  private insert(at: number, lead: number) {
    this.phase = 'plate';
    this.t = at;
    this.lead = lead;
    this.play('Insert', at, 0, 1, 'plate');
  }

  // ------------------------------------------------------------------ guns

  private updateGun(dt: number, ctx: SimContext) {
    const { input } = ctx;
    const def = this.def;
    const mag = this.mag;
    const ready = !this.busy;
    const canShoot = ready && this.lowered <= 0 && this.gate <= 0 && this.cool <= 0;

    // Aim.
    const aiming = input.ads && ready && ctx.player.state !== 'mantle' && !this.kicking;
    this.aim = approach(this.aim, aiming ? 1 : 0, dt / def.adsTime);
    if (aiming !== this.wasAiming) {
      this.wasAiming = aiming;
      ctx.emit({ type: 'sound', name: aiming ? 'ads_in' : 'ads_out', volume: 0.5 });
    }

    // A click interrupts loading shells. A bolt has to be closed first, so the click waits for it.
    const oneByOne = this.phase === 'shellStart' || this.phase === 'shellInsert' || this.phase === 'shellEnd';
    if (this.want > 0 && mag > 0 && def.reload === 'clip' && oneByOne) {
      if (this.phase !== 'shellEnd') this.enter('shellEnd', 'ReloadEnd', 0, HANDLING.shellCancel);
      this.gate = this.clip('ReloadEnd').seconds - this.t;
    }
    if (this.want > 0 && mag > 0 && def.reload === 'shells' && RELOADS.has(this.phase)) {
      this.gate = HANDLING.shellCancel;
      this.enter('ready', 'Idle', 0, HANDLING.shellCancel);
      return;
    }

    const trigger = this.want > 0 || (def.auto && input.fire);
    if (canShoot && trigger) {
      if (mag > 0) {
        this.fire(dt, ctx);
        return;
      }
      if (this.want > 0 || this.sinceDry > HANDLING.dryRepeat) {
        ctx.emit({ type: 'sound', name: 'dry_fire' });
        this.sinceDry = 0;
      }
      this.want = 0;
    }

    // The tail of a shot.
    if (this.phase === 'fire') {
      if (def.auto) {
        // The loop may only be left on a shot boundary, which is when the next round would have gone off.
        if (this.cool <= 0) this.enter('fireEnd', 'FireEnd', -this.cool, 0);
      } else if (this.t >= this.clip('Fire').seconds) this.settle(this.t - this.clip('Fire').seconds);
    } else if (this.phase === 'fireEnd') {
      if (this.t >= this.clip('FireEnd').seconds) this.settle(this.t - this.clip('FireEnd').seconds);
    } else if (this.phase === 'pump') {
      this.ejectCase(ctx);
      this.cues(dt, ctx);
      if (this.t >= this.clip('Pump').seconds) this.settle(this.t - this.clip('Pump').seconds);
    }

    // Reload: on the key, or by itself when the gun is empty.
    const room = mag < def.magSize && this.reserve !== 0;
    if (!room) this.wantReload = false;
    if ((this.wantReload || mag === 0) && room && this.phase !== 'pump' && !this.busy && !this.kicking && this.cool <= 0) this.startReload();
    if (RELOADS.has(this.phase)) this.updateReload(dt, ctx);

    if (this.phase === 'inspect') this.cues(dt, ctx);
    if (this.phase === 'inspect' && (aiming || trigger)) this.enter('ready', 'Idle');
    else if (ctx.pressed('inspect') && this.phase === 'ready' && !aiming && !this.kicking) this.enter('inspect', 'Inspect');
  }

  /** True on the step in which the phase time passed `at`. */
  private crossed(at: number, dt: number) { return this.t >= at && this.t - dt < at; }

  /** Throws out the spent case once the running clip gets to it. */
  private ejectCase(ctx: SimContext) {
    const at = this.clip(this.anim.clip).eject_s;
    if (at === undefined || !this.hand.cased || this.t < at) return;
    this.hand.cased = false;
    ctx.emit({ type: 'casing', weapon: this.current });
  }

  /** Empty, and the spare rounds fill a whole clip. */
  private get takesClip() {
    return this.def.reload === 'clip' && this.mag === 0 && (this.reserve < 0 || this.reserve >= this.def.magSize);
  }

  private startReload() {
    this.wantReload = false;
    this.shellsDone = 0;
    this.shellsPlanned = this.def.magSize - this.mag;
    if (this.reserve >= 0) this.shellsPlanned = Math.min(this.shellsPlanned, this.reserve);
    if (this.def.reload === 'mag' || this.takesClip) this.enter('reload', 'Reload');
    else this.enter('shellStart', 'ReloadStart');
  }

  private updateReload(dt: number, ctx: SimContext) {
    const def = this.def;
    this.cues(dt, ctx);
    if (this.phase === 'reload') {
      this.ejectCase(ctx);
      if (this.crossed(this.clip('Reload').insert_s!, dt)) this.load(this.shellsPlanned);
      if (this.t >= this.clip('Reload').seconds) this.settle(this.t - this.clip('Reload').seconds);
    } else if (this.phase === 'shellStart') {
      if (this.t >= this.clip('ReloadStart').seconds) this.enter('shellInsert', 'ReloadInsert', this.t - this.clip('ReloadStart').seconds, 0);
    } else if (this.phase === 'shellInsert') {
      if (this.crossed(this.clip('ReloadInsert').insert_s!, dt)) {
        this.load(1);
        this.shellsDone++;
      }
      const over = this.t - this.clip('ReloadInsert').seconds;
      if (over < 0) return;
      if (this.mag < def.magSize && this.reserve !== 0) this.enter('shellInsert', 'ReloadInsert', over, 0);
      else this.enter('shellEnd', 'ReloadEnd', over, 0);
    } else if (this.t >= this.clip('ReloadEnd').seconds) this.settle(this.t - this.clip('ReloadEnd').seconds);
  }

  /** Sounds of the running clip. */
  private cues(dt: number, ctx: SimContext) {
    const list = this.def.sounds.cues[this.anim.clip];
    if (list) for (const cue of list) if (this.crossed(cue.t, dt)) ctx.emit({ type: 'sound', name: cue.sound });
  }

  private load(n: number) {
    const id = this.current;
    this.hand.mag += n;
    if (this.spare[id] >= 0) this.spare[id] -= n;
  }

  private reloadProgress(): number {
    if (this.phase === 'reload') return clamp(this.t / this.clip('Reload').seconds, 0.001, 1);
    if (!RELOADS.has(this.phase)) return 0;
    const start = this.clip('ReloadStart').seconds, one = this.clip('ReloadInsert').seconds, end = this.clip('ReloadEnd').seconds;
    const done = this.phase === 'shellStart' ? this.t
      : this.phase === 'shellEnd' ? start + this.shellsPlanned * one + this.t
        // Count finished shells, not seated ones, or the bar would jump when one goes in.
        : start + (this.shellsDone - (this.t >= this.clip('ReloadInsert').insert_s! ? 1 : 0)) * one + this.t;
    return clamp(done / (start + this.shellsPlanned * one + end), 0.001, 1);
  }

  private currentSpread(ctx: SimContext): number {
    const s = this.def.spread;
    const p = ctx.player;
    let extra = this.bloom + s.move * clamp(p.speed / HANDLING.moveSpreadSpeed, 0, 1.2);
    if (p.state === 'slide') extra += s.slide;
    else if (!p.grounded || p.state === 'mantle') extra += s.air;
    const hip = (s.hip + extra) * (p.crouching && p.grounded && p.state !== 'slide' ? s.crouch : 1);
    return lerp(hip, s.ads + extra * s.adsKeep, this.aim) * DEG;
  }

  private fire(dt: number, ctx: SimContext) {
    const def = this.def;
    const id = this.current;
    const { player, rng } = ctx;
    // Ready since before this step: the click set the pace. Otherwise carry the overshoot, so the rate is exact.
    const over = this.cool > -dt ? -this.cool : 0;
    const chained = def.auto && this.phase === 'fire';
    this.cool = def.interval - over;
    this.want = 0;
    if (this.sinceShot > def.recoil.reset) this.burst = 0;
    this.spread = this.currentSpread(ctx);
    this.hand.mag--;
    this.shots++;
    this.runAsked = false;

    if (chained) this.t = over;
    else this.enter('fire', 'Fire', over, 0.03);
    if (CLIPS[id].Pump) this.hand.cased = true;

    aimDir(player.yaw, player.pitch, this.dir);
    this.wounds.length = 0;
    const attack = ctx.nextAttackId();
    let wall = false;
    for (let i = 0; i < def.pellets; i++) {
      this.scatter(i, def.pellets, rng.next(), rng.next());
      const tracer = this.burst % def.tracers.every === 0 && i < def.tracers.perShot;
      wall = this.bullet(ctx, def, tracer, wall);
    }
    this.applyWounds(ctx, id, attack, def.pellets);

    ctx.emit({ type: 'shot', weapon: id, dir: copy3(this.dir) });
    ctx.emit({ type: 'sound', name: def.sounds.fire });
    if (def.auto) ctx.emit({ type: 'casing', weapon: id });
    if (def.shake > 0) ctx.emit({ type: 'shake', amount: def.shake });
    ctx.noise(this.eye, def.noise, true);

    const r = def.recoil;
    const kick = r.pattern[Math.min(this.burst, r.pattern.length - 1)];
    const scale = lerp(1, r.ads, this.aim) * DEG;
    this.riseP += (kick[0] + rng.range(-r.jitter, r.jitter)) * scale;
    this.riseY += (kick[1] + rng.range(-r.jitter, r.jitter)) * scale;
    this.bloom = Math.min(def.bloom.max, this.bloom + def.bloom.perShot);
    this.burst++;
    // Measure from when the shot was due, like the fire interval.
    this.sinceShot = over;
  }

  /** Points this.ray somewhere in the cone. Single bullets favour the middle, pellets fill the cone evenly. */
  private scatter(i: number, n: number, a: number, b: number) {
    const angle = n > 1 ? ((i + a) / n) * TAU : a * TAU;
    const radius = Math.tan(this.spread) * (n > 1 ? Math.sqrt(((PELLET_RING[i % 8] % n) + b) / n) : b);
    const u = Math.cos(angle) * radius, v = Math.sin(angle) * radius;
    const d = this.dir;
    // Right and up of the view. Pitch is limited short of vertical, so the horizontal part never vanishes.
    const h = Math.hypot(d.x, d.z) || 1e-6;
    const rx = -d.z / h, rz = d.x / h;
    const ux = -rz * d.y, uy = h, uz = rx * d.y;
    const x = d.x + rx * u + ux * v, y = d.y + uy * v, z = d.z + rz * u + uz * v;
    const l = Math.hypot(x, y, z);
    this.ray.x = x / l;
    this.ray.y = y / l;
    this.ray.z = z / l;
  }

  /** Traces this.ray. Returns whether a wall sound has been made for this shot. */
  private bullet(ctx: SimContext, def: WeaponDef, tracer: boolean, wall: boolean): boolean {
    const e = this.eye, d = this.ray;
    const end = this.to;
    end.x = e.x + d.x * def.range;
    end.y = e.y + d.y * def.range;
    end.z = e.z + d.z * def.range;
    const w = ctx.world.ray(e, end, this.trace);
    const far = w.hit ? def.range * w.fraction : def.range;
    this.findActor(ctx.actors, far);
    const actor = this.hitActor;
    const dist = actor ? this.hitDist : far;
    const pos = { x: e.x + d.x * dist, y: e.y + d.y * dist, z: e.z + d.z * dist };
    if (tracer && dist > HANDLING.tracerMin) ctx.emit({ type: 'tracer', from: copy3(e), to: copy3(pos), owner: 'player' });
    if (actor) {
      const zone = this.hitBox!.zone;
      const drop = falloff(def, dist);
      this.wound(actor, zone, def.damage * drop * def.zone[zone], def.force * drop, drop, pos, copy3(d));
      return wall;
    }
    if (!w.hit) return wall;
    ctx.emit({ type: 'impact', pos, normal: copy3(w.normal), surface: w.surface, kind: def.pellets > 1 ? 'pellet' : 'bullet', moving: w.mover >= 0 });
    if (!wall) {
      ctx.emit({ type: 'sound', name: surfaceSound(w.surface), pos: copy3(pos), volume: 0.6 });
      ctx.noise(pos, HANDLING.impactNoise, false);
    }
    return true;
  }

  /**
   * Who the bullet hits. An exact hit counts first. Failing that, the picture the player aimed at was a few frames old, so
   * bodies are also tried where they were then, and grazes count.
   */
  private findActor(actors: readonly Actor[], far: number) {
    for (const ago of HANDLING.rewind) if (this.nearestActor(actors, far, ago, 0)) return;
    for (const ago of HANDLING.rewind) if (this.nearestActor(actors, far, ago, HANDLING.graze)) return;
  }

  /**
   * Nearest live actor along this.ray within `far` metres, into hitActor, hitBox and hitDist, with bodies moved back `ago`
   * seconds along their path and `pad` metres thicker.
   */
  private nearestActor(actors: readonly Actor[], far: number, ago: number, pad: number): boolean {
    this.hitActor = this.hitBox = null;
    this.hitDist = far;
    const d = this.ray, o = this.from;
    for (const a of actors) {
      if (!a.alive) continue;
      // Moving the start of the ray the other way is the same as moving the body.
      const back = ago / this.dt;
      o.x = this.eye.x + (a.pos.x - a.prevPos.x) * back;
      o.y = this.eye.y + (a.pos.y - a.prevPos.y) * back;
      o.z = this.eye.z + (a.pos.z - a.prevPos.z) * back;
      // Bounding sphere, with room for arms and lunges.
      const x = a.pos.x - o.x, y = a.pos.y + a.height / 2 - o.y, z = a.pos.z - o.z;
      const along = x * d.x + y * d.y + z * d.z;
      const r = a.height / 2 + a.radius + 0.5;
      if (along < -r || along > this.hitDist + r || x * x + y * y + z * z - along * along > r * r) continue;
      let best = Infinity;
      let box: Hitbox | null = null;
      for (const h of a.hitboxes()) {
        const t = rayCapsule(o, d, h.a, h.b, h.r + pad);
        if (t < 0) continue;
        const lead = box && h.zone === 'head' && box.zone !== 'head' ? HANDLING.headGrace
          : box && h.zone !== 'head' && box.zone === 'head' ? -HANDLING.headGrace : 0;
        if (t < best + lead) {
          best = t;
          box = h;
        }
      }
      if (box && best < this.hitDist) {
        this.hitDist = best;
        this.hitActor = a;
        this.hitBox = box;
      }
    }
    return this.hitActor !== null;
  }

  private wound(actor: Actor, zone: HitZone, amount: number, force: number, share: number, pos: Vec3, dir: Vec3) {
    for (const w of this.wounds) {
      if (w.actor !== actor || w.zone !== zone) continue;
      w.amount += amount;
      w.force += force;
      w.share += share;
      w.count++;
      return;
    }
    this.wounds.push({ actor, zone, amount, force, share, count: 1, pos, dir });
  }

  /** Hurts each wounded actor once per zone, heads first, and reports one hit per actor. */
  private applyWounds(ctx: SimContext, source: WeaponId, attackId: number, pellets: number) {
    const order: readonly HitZone[] = ['head', 'body', 'leg'];
    let sounded = false;
    for (const first of this.wounds) {
      const { actor } = first;
      if (this.wounds.find((w) => w.actor === actor) !== first) continue;
      let damage = 0;
      let killed = false;
      let zone: HitZone | null = null;
      for (const z of order) {
        const w = this.wounds.find((x) => x.actor === actor && x.zone === z);
        if (!w || killed) continue;
        zone ??= z;
        damage += w.amount;
        killed = actor.hurt({
          amount: w.amount, zone: z, source, pos: w.pos, dir: w.dir, force: w.force, attackId,
          knockdown: WEAPONS[source].knockdown * (w.share / pellets),
        });
        this.bleed(ctx, actor, w.pos, w.dir, z, w.count, killed);
      }
      ctx.emit({ type: 'hit', actorId: actor.id, zone: zone!, damage, killed, source });
      if (!sounded) this.fleshSound(ctx, actor, first.pos);
      sounded = true;
    }
  }

  private bleed(ctx: SimContext, actor: Actor, pos: Vec3, dir: Vec3, zone: HitZone, amount: number, lethal: boolean, kind: 'bullet' | 'blade' | 'boot' = 'bullet') {
    if (actor.material === 'flesh') {
      if (kind !== 'boot') ctx.emit({ type: 'blood', pos: copy3(pos), dir: copy3(dir), zone, amount, lethal });
    } else ctx.emit({ type: 'impact', pos: copy3(pos), normal: v3(-dir.x, -dir.y, -dir.z), surface: 'metal', kind });
  }

  private fleshSound(ctx: SimContext, actor: Actor, pos: Vec3) {
    ctx.emit({ type: 'sound', name: actor.material === 'flesh' ? 'impact_flesh' : 'target_hit', pos: copy3(pos) });
  }

  // ------------------------------------------------------------------ recoil

  /**
   * The kick is an offset on top of the mouse angles. It rises fast, then comes back. Whatever the player pulls against it
   * is taken off the part that comes back, so the aim never ends up below the point they started from.
   */
  private recoil(dt: number, ctx: SimContext) {
    const { player, input } = ctx;
    const r = this.def.recoil;
    // A respawn clears the offset.
    if (player.recoilPitch === 0 && player.recoilYaw === 0) this.recP = this.recY = 0;
    if (!Number.isNaN(this.lastPitch)) {
      const p = pulled(input.pitch - this.lastPitch, this.recP);
      const y = pulled(wrapAngle(input.yaw - this.lastYaw), this.recY);
      this.recP -= p;
      this.recY -= y;
      if ((p || y) && this.onFold) {
        player.recoilPitch -= p;
        player.recoilYaw -= y;
        this.lastPitch = input.pitch + p;
        this.lastYaw = input.yaw + y;
        this.onFold(y, p);
      } else {
        this.lastPitch = input.pitch;
        this.lastYaw = input.yaw;
      }
    } else {
      this.lastPitch = input.pitch;
      this.lastYaw = input.yaw;
    }

    const rise = 1 - Math.exp(-r.rise * dt);
    this.shift(player, this.riseP * rise, this.riseY * rise);
    this.riseP -= this.riseP * rise;
    this.riseY -= this.riseY * rise;
    if (this.sinceShot > r.delay) {
      const back = 1 - Math.exp(-r.recover * dt);
      // Snap the last hundredth of a degree, or it would creep for seconds.
      this.shift(player, -this.recP * (Math.abs(this.recP) < 2e-4 ? 1 : back), -this.recY * (Math.abs(this.recY) < 2e-4 ? 1 : back));
    }
  }

  private shift(player: SimContext['player'], pitch: number, yaw: number) {
    this.recP += pitch;
    this.recY += yaw;
    player.recoilPitch += pitch;
    player.recoilYaw += yaw;
  }

  // ------------------------------------------------------------------ machete

  private updateBlade(ctx: SimContext) {
    const { input } = ctx;
    this.aim = 0;
    this.wasAiming = false;
    this.wantReload = false;
    const swing = this.clip('Swing');
    const free = this.phase === 'ready' || this.phase === 'guard';
    const guard = input.ads && !this.switching && !this.kicking;

    if (this.phase === 'swing') {
      if (guard) this.queued = false;
      else if (this.want > 0) this.queued = true;
      this.want = 0;
      if (!input.fire) this.released = true;
      // Still held when the blade is up: charge instead. A tap goes straight through, so it has no delay.
      if (this.power === 0 && !this.released && !this.struck && this.t >= swing.windup_s! && input.fire) {
        this.phase = 'charge';
        this.charge = 0;
        this.play('Charge', this.t, 0.08, this.pace);
        return;
      }
      this.strikeAt(ctx, this.t, this.power);
      if (this.queued && this.t >= MACHETE.chainAt) {
        this.startSwing(ctx, MACHETE.chainStart + this.t - MACHETE.chainAt, 0.07);
        return;
      }
      if (this.t >= swing.seconds) {
        this.sinceSwing = this.t - swing.seconds;
        this.enter('ready', 'Idle', this.sinceSwing, 0);
      }
    } else if (this.phase === 'charge') {
      const held = this.clip('Charge').seconds;
      if (this.t >= held && this.anim.clip === 'Charge') this.play('ChargeHold', this.t - held, 0);
      this.charge = clamp((this.t - swing.windup_s!) / (MACHETE.chargeTime - swing.windup_s!), 0, 1);
      if (guard) {
        this.endBlade();
        this.enter('guard', 'Guard');
      } else if (!input.fire) {
        this.power = this.charge;
        this.voiced = true;
        this.charge = 0;
        this.swingSide = 0;
        this.combo = 0;
        this.phase = 'swing';
        this.t = swing.windup_s!;
        this.play('Swing', this.t, 0.05, this.pace);
        this.cut(ctx, 0.88 - 0.18 * this.power);
      }
    } else if (free) {
      if (guard && this.phase !== 'guard') this.enter('guard', 'Guard', 0, 0.09);
      else if (!guard && this.phase === 'guard') this.enter('ready', 'Idle');
      else if (this.phase === 'guard' && this.anim.clip === 'GuardHit' && this.anim.time >= this.clip('GuardHit').seconds) this.play('Guard', 0, 0);
      if (this.phase === 'ready' && this.want > 0 && this.gate <= 0) {
        if (this.sinceSwing > MACHETE.comboWindow) this.combo = 0;
        this.startSwing(ctx, 0, 0.05);
      }
    }
  }

  private startSwing(ctx: SimContext, at: number, fade: number) {
    this.want = 0;
    this.queued = false;
    this.released = !ctx.input.fire;
    this.power = 0;
    this.struck = this.voiced = false;
    this.swingSide = this.combo === 2 ? 0 : this.combo === 1 ? -1 : 1;
    this.ran = ctx.player.sprinting;
    this.flew = !ctx.player.grounded;
    this.pace = paceAt(ctx.player.tacCharge);
    this.enter('swing', 'Swing', at, fade, this.pace);
  }

  private endBlade() {
    this.charge = this.power = 0;
    this.queued = false;
    this.struck = true;
  }

  /** The blade comes down: from here on the swing costs stamina, hit or miss. */
  private cut(ctx: SimContext, pitch: number) {
    const { player } = ctx;
    player.tacCharge = Math.max(0, player.tacCharge - lerp(MACHETE.stamina.swing, MACHETE.stamina.chop, this.power));
    ctx.emit({ type: 'sound', name: 'machete_swing', pitch });
    ctx.noise(this.eye, WEAPONS.machete.noise, true);
  }

  /** `time` is the clip time of the running swing. Lands the hit once, at the contact frame. */
  private strikeAt(ctx: SimContext, time: number, power: number) {
    const swing = CLIPS.machete.Swing;
    if (!this.voiced && time >= swing.windup_s!) {
      this.voiced = true;
      this.cut(ctx, this.swingSide === 0 ? 0.88 : this.swingSide > 0 ? 1.06 : 0.98);
    }
    if (this.struck || time < swing.contact_s!) return;
    this.struck = true;
    const finisher = this.combo === 2 && power === 0;
    this.combo = power === 0 ? (this.combo + 1) % 3 : 0;
    this.slash(ctx, power, finisher);
  }

  /** Horizontal metres to the actor's skin, or Infinity when it is outside the arc (half-angle). Aims this.ray at it. */
  private reachTo(a: Actor, yaw: number, half: number): number {
    const x = a.pos.x - this.eye.x, z = a.pos.z - this.eye.z;
    const dist = Math.hypot(x, z);
    const off = wrapAngle(Math.atan2(-x, -z) - yaw);
    const turn = clamp(off, -half, half);
    this.ray.x = -Math.sin(yaw + turn);
    this.ray.y = 0;
    this.ray.z = -Math.cos(yaw + turn);
    if (dist <= a.radius) return 0;
    // Distance from the nearest edge of the arc to its centre line, so a body half inside still counts.
    const side = dist * Math.sin(Math.abs(off - turn));
    if (Math.abs(off - turn) > Math.PI / 2 || side > a.radius) return Infinity;
    return Math.max(0, dist * Math.cos(off - turn) - Math.sqrt(a.radius * a.radius - side * side));
  }

  private slash(ctx: SimContext, power: number, finisher: boolean) {
    const { player } = ctx;
    const def = WEAPONS.machete;
    const half = (power > 0 ? MACHETE.chopArc : MACHETE.arc) * 0.5 * DEG;
    const jump = this.flew || !player.grounded;
    const run = this.ran || player.sprinting;
    const damage = def.damage + Math.max(jump ? MACHETE.airDamage : 0, Math.round(MACHETE.chargeDamage * power));
    let knockdown = Math.max(jump ? MACHETE.airKnockdown : run ? MACHETE.sprintKnockdown : def.knockdown, lerp(def.knockdown, 1, power));
    let force = def.force * (1 + power);
    if (finisher) {
      knockdown += MACHETE.finisher.knockdown;
      force *= MACHETE.finisher.force;
    }

    const attackId = ctx.nextAttackId();
    const slope = Math.tan(clamp(player.pitch, -1.4, 1.4));
    let hits = 0;
    let killed = false;
    for (const a of ctx.actors) {
      if (!a.alive) continue;
      const dist = this.reachTo(a, player.yaw, half);
      if (dist > MACHETE.reach) continue;
      const line = this.eye.y + slope * dist;
      const low = Math.max(a.pos.y, line - MACHETE.below);
      const high = Math.min(a.pos.y + a.height, line + MACHETE.above);
      if (low >= high) continue;
      const pos = { x: this.eye.x + this.ray.x * dist, y: clamp(line, low, high), z: this.eye.z + this.ray.z * dist };
      if (!ctx.world.clear(this.eye, pos)) continue;
      const dir = copy3(this.ray);
      const zone = nearestZone(a, pos);
      const amount = damage * def.zone[zone];
      const dead = a.hurt({ amount, zone, source: 'machete', pos, dir, force, knockdown, attackId });
      this.bleed(ctx, a, pos, dir, zone, power > 0 || finisher ? 8 : 5, dead, 'blade');
      ctx.emit({ type: 'hit', actorId: a.id, zone, damage: amount, killed: dead, source: 'machete' });
      if (hits++ === 0) ctx.emit({ type: 'sound', name: a.material === 'flesh' ? 'machete_hit' : 'impact_metal', pos: copy3(pos) });
      killed ||= dead;
    }
    if (hits) {
      const heavy = killed || finisher || power > 0.5;
      ctx.emit({ type: 'hitstop', time: heavy ? MACHETE.hitstopHeavy : MACHETE.hitstop });
      ctx.emit({ type: 'shake', amount: def.shake * (heavy ? 1.6 : 1) });
      ctx.noise(this.eye, MACHETE.hitNoise, true);
    } else this.hitWall(ctx, MACHETE.reach, player.pitch, this.eye.y, 'blade');
  }

  private hitWall(ctx: SimContext, reach: number, pitch: number, y: number, kind: 'blade' | 'boot') {
    const from = this.to;
    aimDir(ctx.player.yaw, pitch, this.ray);
    from.x = this.eye.x;
    from.y = y;
    from.z = this.eye.z;
    const w = ctx.world.ray(from, v3(from.x + this.ray.x * reach, y + this.ray.y * reach, from.z + this.ray.z * reach), this.trace);
    if (!w.hit) return;
    ctx.emit({ type: 'impact', pos: copy3(w.end), normal: copy3(w.normal), surface: w.surface, kind, moving: w.mover >= 0 });
    ctx.emit({ type: 'sound', name: kind === 'boot' ? 'kick_hit' : surfaceSound(w.surface), pos: copy3(w.end), volume: 0.8 });
    ctx.emit({ type: 'shake', amount: 0.08 });
    ctx.noise(w.end, HANDLING.impactNoise, true);
  }

  // ------------------------------------------------------------------ kick

  /** Stops whatever the hands were doing. Rounds already loaded stay in, and an empty gun reloads by itself afterwards. */
  private dropHands() {
    this.wantReload = false;
    if (this.platingUp) {
      this.draw(this.held, 0);
      return;
    }
    const blade = this.phase === 'swing' || this.phase === 'charge' || this.phase === 'guard';
    if (blade) this.endBlade();
    if (blade || RELOADS.has(this.phase) || this.phase === 'inspect') this.enter('ready', 'Idle');
  }

  private updateKick(dt: number, ctx: SimContext) {
    const { player } = ctx;
    this.kickTime += dt * this.kickPace;
    const asked = ctx.pressed('kick') || (ctx.pressed('melee') && this.current !== 'machete');
    if (asked && this.kickTime >= KICK.cooldown && player.state !== 'mantle') {
      this.kickTime = 0;
      this.kickPace = paceAt(player.tacCharge);
      player.tacCharge = Math.max(0, player.tacCharge - KICK.stamina);
      this.dropHands();
      this.kicked = false;
      this.kickRan = player.sprinting || !player.grounded;
      this.gate = Math.max(this.gate, KICK.gunDown / this.kickPace);
      ctx.emit({ type: 'sound', name: 'kick_swing' });
    }
    if (this.kicked || this.kickTime < KICK.contact) return;
    this.kicked = true;
    const strong = this.kickRan || player.sprinting || !player.grounded;
    let best: Actor | null = null;
    let dist: number = KICK.reach;
    for (const a of ctx.actors) {
      const d = this.reachTo(a, player.yaw, KICK.arc * DEG);
      if (!a.alive || d >= dist || a.pos.y > player.pos.y + KICK.height + 0.5 || a.pos.y + a.height < player.pos.y) continue;
      best = a;
      dist = d;
    }
    const boot = player.pos.y + KICK.height;
    if (best) {
      this.reachTo(best, player.yaw, KICK.arc * DEG);
      const pos = {
        x: this.eye.x + this.ray.x * dist,
        y: clamp(boot, best.pos.y + 0.1, best.pos.y + best.height - 0.1),
        z: this.eye.z + this.ray.z * dist,
      };
      if (ctx.world.clear(this.eye, pos)) {
        const damage = strong ? KICK.runDamage : KICK.damage;
        const dir = copy3(this.ray);
        const zone = 'body';
        const killed = best.hurt({
          amount: damage, zone, source: 'kick', pos, dir, force: strong ? KICK.runForce : KICK.force, knockdown: KICK.knockdown, attackId: ctx.nextAttackId(),
        });
        this.bleed(ctx, best, pos, dir, zone, 0, killed, 'boot');
        ctx.emit({ type: 'hit', actorId: best.id, zone, damage, killed, source: 'kick' });
        ctx.emit({ type: 'sound', name: 'kick_hit', pos: copy3(pos) });
        ctx.emit({ type: 'hitstop', time: KICK.hitstop });
        ctx.emit({ type: 'shake', amount: KICK.shake });
        ctx.noise(this.eye, KICK.noise, true);
        return;
      }
    }
    this.hitWall(ctx, KICK.reach * 0.6, 0, boot, 'boot');
  }
}

/** Speed of a machete swing or a kick that starts with this much stamina. */
function paceAt(stamina: number): number {
  // Two swings cost 0.4 + 0.4, which in floating point leaves a hair under 0.2.
  for (const t of MACHETE.tired) if (stamina < t.below - 1e-6) return t.pace;
  return 1;
}

/** How much of a mouse move goes against a recoil offset, with the offset's sign. */
function pulled(move: number, offset: number): number {
  return move * offset < 0 ? Math.sign(offset) * Math.min(Math.abs(move), Math.abs(offset)) : 0;
}

function surfaceSound(s: Surface): SoundName {
  return s === 'metal' ? 'impact_metal' : s === 'wood' ? 'impact_wood' : 'impact_wall';
}

function nearestZone(a: Actor, p: Vec3): HitZone {
  let best: HitZone = 'body';
  let least = Infinity;
  for (const h of a.hitboxes()) {
    const x = h.b.x - h.a.x, y = h.b.y - h.a.y, z = h.b.z - h.a.z;
    const px = p.x - h.a.x, py = p.y - h.a.y, pz = p.z - h.a.z;
    const u = clamp((px * x + py * y + pz * z) / (x * x + y * y + z * z || 1), 0, 1);
    const d = Math.hypot(px - x * u, py - y * u, pz - z * u) - h.r;
    if (d < least) {
      least = d;
      best = h.zone;
    }
  }
  return best;
}
