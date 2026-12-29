import { CROWD, type EnemyKind } from '../data/enemies';
import { HEALTH } from '../data/health';
import { WAVE_LIST, WAVES, type Wave } from '../data/waves';
import type { Sim } from './sim';

/** Waves of enemies in the arena: groups arrive one after the other until the wave is spent, then there is a rest. */
export class Waves {
  state: 'off' | 'rest' | 'fight' = 'off';
  /** The current wave, counted from 1. During a rest, the one that comes next. */
  number = 0;
  /** Seconds until the wave starts, or until the next group. */
  timer = 0;
  private limit = 0;
  /** Those still to come, in order. */
  private readonly queue: EnemyKind[] = [];

  constructor(private readonly sim: Sim) {}

  /** Enemies of this wave still to be killed. */
  get left() { return this.state === 'fight' ? this.queue.length + this.sim.enemies.alive : 0; }

  /** Starts from the first wave, or cuts a rest short. */
  start() {
    const { sim } = this;
    if (this.state === 'fight' || !sim.playerAlive) return;
    if (this.state === 'rest') {
      this.timer = 0;
      return;
    }
    sim.enemies.clear();
    sim.kills = 0;
    sim.health.reset();
    sim.pickups.restock();
    this.number = 1;
    this.state = 'rest';
    this.timer = WAVES.first;
    sim.emit({ type: 'wave', number: 1, state: 'coming' });
  }

  stop() {
    this.state = 'off';
    this.number = this.queue.length = 0;
    this.sim.enemies.slots.attackers = CROWD.attackers;
  }

  update(dt: number) {
    if (this.state === 'off' || !this.sim.playerAlive) return;
    if (this.state === 'rest') {
      if ((this.timer -= dt) <= 0) this.begin();
    } else this.fight(dt);
  }

  private begin() {
    const { sim } = this;
    const wave = waveAt(this.number);
    this.state = 'fight';
    this.timer = 0;
    this.limit = wave.alive;
    sim.enemies.slots.attackers = wave.attackers ?? CROWD.attackers;
    this.line(wave);
    sim.emit({ type: 'wave', number: this.number, state: 'start' });
    sim.emit({ type: 'sound', name: 'enemy_alert', pitch: 0.6, volume: 0.7 });
  }

  /** Puts them in a random order, with the heavy ones not among the first. */
  private line({ foes }: Wave) {
    const { queue, sim: { rng } } = this;
    const place = (kind: EnemyKind) => (kind === 'electrician' || kind === 'bruiser' ? rng.range(WAVES.heavyFrom, 1) : rng.next());
    const all = Object.entries(foes).flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind: kind as EnemyKind, at: place(kind as EnemyKind) })));
    all.sort((a, b) => a.at - b.at);
    queue.length = 0;
    for (const { kind } of all) queue.push(kind);
  }

  private fight(dt: number) {
    const { sim, queue } = this;
    const { alive } = sim.enemies;
    if (!queue.length) {
      if (alive === 0) this.cleared();
      return;
    }
    const { health } = sim;
    const share = (health.health + health.armor) / (HEALTH.max + HEALTH.plateSlots * HEALTH.platePoints);
    this.timer -= dt * (share < WAVES.weak ? WAVES.mercy : 1);
    if (alive <= WAVES.few) this.timer = Math.min(this.timer, WAVES.hurry);
    if (this.timer > 0 || alive >= this.limit) return;
    const size = Math.min(sim.rng.int(...WAVES.squad), this.limit - alive, queue.length);
    // Whoever found no place tries again with the next group.
    queue.unshift(...sim.arena.squad(queue.splice(0, size)));
    this.timer = sim.rng.range(...WAVES.every);
  }

  private cleared() {
    this.sim.emit({ type: 'wave', number: this.number, state: 'cleared' });
    this.number++;
    this.state = 'rest';
    this.timer = WAVES.rest;
    this.sim.pickups.restock();
  }
}

/** The wave with this number, counted from 1. Beyond the list the last one keeps growing. */
export function waveAt(number: number): Wave {
  const over = number - WAVE_LIST.length;
  if (over <= 0) return WAVE_LIST[number - 1];
  const last = WAVE_LIST[WAVE_LIST.length - 1], grow = 1 + over * WAVES.growth;
  return {
    ...last,
    foes: Object.fromEntries(Object.entries(last.foes).map(([kind, n]) => [kind, Math.round(n * grow)])),
    alive: Math.min(WAVES.most, Math.round(last.alive * grow)),
  };
}
