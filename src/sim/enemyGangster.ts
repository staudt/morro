import { FOES } from '../data/humans';
import type { Enemy } from './enemy';
import { Human } from './enemyHuman';

/** Attacks on sight and calls the others, who come running. Leaves the possessed alone until they are a threat. */
export class Gangster extends Human {
  protected wants(foe: Enemy, dist: number): boolean {
    return foe.def.faction !== 'possessed' || dist < FOES.close || (dist < FOES.awake && foe.roused);
  }
}
