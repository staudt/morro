import { CLAW, CROWD, ENEMY_CLIPS } from '../data/enemies';
import { Enemy } from './enemy';

const HIT = ENEMY_CLIPS.possessed.Attack.hit!;

/** Swarms. Raises both arms, then claws down while stepping in. */
export class Possessed extends Enemy {
  private struck = false;
  private lunge = 0;

  protected plan(): number {
    // Not through somebody who stands in front.
    return this.dist < CLAW.range && this.detour === 0 && this.level && this.guide.sees ? HIT : 0;
  }

  beginAttack() {
    this.enter('attack');
    this.play('Attack');
    this.struck = false;
    this.lunge = 0;
    this.say('enemy_attack', CROWD.attackCue, this.def.pitch * this.ctx.rng.range(0.95, 1.05));
  }

  protected attack(dt: number) {
    const t = this.stateTime;
    if (t < CLAW.commit) {
      const p = this.targetPos, v = this.targetVel;
      const ahead = CLAW.lead * (HIT - t);
      const x = p.x + v.x * ahead - this.pos.x, z = p.z + v.z * ahead - this.pos.z;
      this.turnTo(Math.atan2(-x, -z), dt, 2);
      const gap = Math.hypot(x, z) - CLAW.stop;
      this.lunge = Math.max(0, Math.min(CLAW.lungeSpeed, gap / (HIT - t)));
    }
    const step = t > CLAW.lungeFrom && t < HIT ? this.lunge : 0;
    this.drive(-Math.sin(this.yaw) * step, -Math.cos(this.yaw) * step);
    if (!this.struck && t >= HIT) {
      this.struck = true;
      this.strike(CLAW.reach, CLAW.width);
    }
    // Being guarded ends the attack early.
    if (this.state !== 'attack' || t < CLAW.end) return;
    this.cooldown = this.ctx.rng.range(...CLAW.cooldown);
    this.enter('chase');
  }
}
