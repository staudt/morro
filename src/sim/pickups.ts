import { copy3, lerp, type Vec3 } from '../core/math';
import type { SoundName } from '../data/sounds';
import type { EnemyKind } from '../data/enemies';
import { HEALTH } from '../data/health';
import type { LootId } from '../data/loot';
import { DROP_DROUGHT, DROP_NEED, DROPS, PICKUP_KINDS, PICKUPS, type PickupKind } from '../data/pickups';
import { WEAPONS } from '../data/weapons';
import { newHit } from '../world/trace';
import type { Sim } from './sim';

export interface Pickup {
  readonly id: number;
  /** 'bag': finds somebody carried. It stays until it is collected. */
  readonly kind: PickupKind | 'bag';
  readonly finds?: readonly LootId[];
  /** On the floor. */
  readonly pos: Vec3;
  /** Where it popped out, for the little arc to the floor. */
  readonly from: Vec3;
  age: number;
  /** Placed in the map: comes back after a while. */
  readonly placed: boolean;
  /** Seconds until a collected one is back: never, in a raid. 0: it is there. */
  away: number;
}

const SOUND: Record<PickupKind, SoundName> = {
  smg_ammo: 'pickup_ammo', shells: 'pickup_ammo', rifle_ammo: 'pickup_ammo', plate: 'pickup_armor', medkit: 'pickup_health',
};

/** Things lying on the ground that the player collects by walking over them. */
export class Pickups {
  readonly items: Pickup[] = [];
  private nextId = 1;
  private drought = 0;
  private readonly hit = newHit();

  constructor(private readonly sim: Sim) {}

  add(kind: PickupKind | 'bag', at: Vec3, placed = false, finds?: readonly LootId[]) {
    const down = { x: at.x, y: at.y - 30, z: at.z };
    const h = this.sim.world.ray({ x: at.x, y: at.y + 0.1, z: at.z }, down, this.hit);
    const pos = h.hit ? copy3(h.end) : copy3(at);
    this.items.push({ id: this.nextId++, kind, finds, pos, from: placed ? pos : copy3(at), age: 0, placed, away: 0 });
    const drops = this.items.filter((i) => !i.placed && i.kind !== 'bag');
    if (drops.length > PICKUPS.max) this.items.splice(this.items.indexOf(drops[0]), 1);
  }

  /** How much of an item the player lacks, 0..1. */
  private need(kind: PickupKind): number {
    const { weapons, health } = this.sim;
    switch (kind) {
      case 'smg_ammo': return 1 - weapons.reserveOf('smg') / WEAPONS.smg.reserveMax;
      case 'shells': return 1 - weapons.reserveOf('shotgun') / WEAPONS.shotgun.reserveMax;
      case 'rifle_ammo': return 1 - weapons.reserveOf('rifle') / WEAPONS.rifle.reserveMax;
      case 'plate': return 1 - (health.spare + health.armor / HEALTH.platePoints) / (HEALTH.spareMax + HEALTH.plateSlots);
      case 'medkit': return 1 - health.health / HEALTH.max;
    }
  }

  /** Rolls what a dead enemy leaves behind. Favours what the player is short of. `ammo` it leaves for certain. */
  drop(enemy: EnemyKind, at: Vec3, ammo?: PickupKind) {
    const { rng } = this.sim;
    if (ammo) this.add(ammo, { x: at.x + PICKUPS.scatter, y: at.y + 0.9, z: at.z });
    const def = DROPS[enemy];
    if (!rng.chance(def.chance) && this.drought < DROP_DROUGHT) {
      this.drought++;
      return;
    }
    this.drought = 0;
    const count = def.count ?? 1;
    for (let i = 0; i < count; i++) {
      // Several lie in a ring, or they would hide each other.
      const a = (i / count) * Math.PI * 2, r = count > 1 ? PICKUPS.scatter : 0;
      this.dropOne(def.odds, { x: at.x + Math.cos(a) * r, y: at.y + 0.9, z: at.z + Math.sin(a) * r });
    }
  }

  /** What a dead human carried. */
  leaveBag(at: Vec3, finds: readonly LootId[]) {
    this.add('bag', { x: at.x - PICKUPS.scatter, y: at.y + 0.9, z: at.z }, false, [...finds]);
  }

  /** Something useful from a searched container. */
  leave(at: Vec3) {
    this.dropOne(DROPS.possessed.odds, at);
  }

  private dropOne(chances: Record<PickupKind, number>, at: Vec3) {
    const { rng } = this.sim;
    const odds = PICKUP_KINDS.map((k) => chances[k] * lerp(DROP_NEED.full, DROP_NEED.most, this.need(k)));
    let roll = rng.next() * odds.reduce((a, b) => a + b, 0);
    const i = odds.findIndex((o) => (roll -= o) < 0);
    this.add(PICKUP_KINDS[Math.max(0, i)], at);
  }

  update(dt: number) {
    const { player, health } = this.sim;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.away > 0) {
        it.away = Math.max(0, it.away - dt);
        continue;
      }
      if (!it.placed && it.kind !== 'bag' && it.age > PICKUPS.life) {
        this.items.splice(i, 1);
        continue;
      }
      if (!health.alive || (!it.placed && it.age < PICKUPS.delay)) continue;
      const dx = it.pos.x - player.pos.x, dz = it.pos.z - player.pos.z;
      if (dx * dx + dz * dz > PICKUPS.radius ** 2 || Math.abs(it.pos.y - player.pos.y) > PICKUPS.height) continue;
      if (it.kind === 'bag') {
        for (const id of it.finds!) this.sim.raid.take(id);
        this.items.splice(i, 1);
        continue;
      }
      const got = this.give(it.kind);
      if (got <= 0) continue;
      this.sim.emit({ type: 'sound', name: SOUND[it.kind] });
      this.sim.emit({ type: 'pickup', kind: it.kind, amount: got });
      if (it.placed) it.away = this.sim.raid.state === 'off' ? PICKUPS.respawn : Infinity;
      else this.items.splice(i, 1);
    }
  }

  /** Returns how much the player could use. */
  private give(kind: PickupKind): number {
    const { weapons, health } = this.sim;
    const n = PICKUPS.amount[kind];
    if (kind === 'smg_ammo') return weapons.giveAmmo('smg', n);
    if (kind === 'shells') return weapons.giveAmmo('shotgun', n);
    if (kind === 'rifle_ammo') return weapons.giveAmmo('rifle', n);
    if (kind === 'plate') return health.givePlates(n);
    return health.heal(n);
  }

  /** What the map placed is back at once. */
  restock() {
    for (const i of this.items) if (i.placed) i.away = 0;
  }

  /** Removes drops and restocks what the map placed. */
  reset() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      if (this.items[i].placed) this.items[i].away = 0;
      else this.items.splice(i, 1);
    }
    this.drought = 0;
  }
}
