import { PerspectiveCamera } from 'three';
import type { GameEvent } from '../core/events';
import { damp, lerp } from '../core/math';
import { settings } from '../core/settings';
import { VIEW } from '../data/weapons';
import type { Player } from '../sim/player';
import { Spring } from './spring';

/** Peak of a spring with punchSpring's damping per unit of starting speed, times its rate. */
const PEAK = 0.5;

/** Turns the player's sim state into the camera: interpolation, bob, tilt, shake and FOV kicks. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(70, 16 / 9, 0.05, 300);
  private shake = 0;
  private time = 0;
  private fovKick = 0;
  private fall = 0;
  private readonly punch = [0, 1, 2].map(() => new Spring(VIEW.punchSpring.rate, VIEW.punchSpring.damping));
  private side = 1;

  constructor() {
    this.camera.rotation.order = 'YXZ';
  }

  handle(e: GameEvent) {
    if (e.type === 'shot') {
      this.side = -this.side;
      VIEW.punch[e.weapon].forEach((peak, i) => {
        this.punch[i].v += (peak * (i === 0 ? this.side : 1) * VIEW.punchSpring.rate) / PEAK;
      });
    }
    if (e.type === 'shake') this.shake = Math.min(1, this.shake + e.amount);
    if (e.type === 'hurt') this.shake = Math.min(1, this.shake + 0.1 + e.damage / 80);
  }

  /** aimZoom multiplies the FOV when fully aimed. yaw/pitch come straight from the mouse so looking never lags. */
  update(dt: number, alpha: number, player: Player, yaw: number, pitch: number, aim: number, aimZoom: number, alive: boolean) {
    const m = settings.motion;
    const c = this.camera;
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const s = this.shake * this.shake * m;
    const wobble = (f: number, o: number) => Math.sin(this.time * f + o) * s;

    const [roll, back, widen] = this.punch.map((p) => p.update(0, dt) * m);

    const target = player.state === 'slide' ? 1 : player.tacSprint ? 0.8 : player.sprinting ? 0.45 : 0;
    this.fovKick = damp(this.fovKick, target, 8, dt);
    // Settings hold the horizontal FOV at 16:9; wider screens see more, as shooters do.
    const h = (settings.fov * Math.PI) / 180;
    const vertical = 2 * Math.atan(Math.tan(h / 2) * (9 / 16));
    const zoom = lerp(1, aimZoom, aim) * (1 + 0.07 * this.fovKick * m + widen);
    const fov = (2 * Math.atan(Math.tan(vertical / 2) * zoom) * 180) / Math.PI;
    if (Math.abs(fov - c.fov) > 0.01) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }

    const bob = player.bobAmount * m * (1 - 0.85 * aim);
    const phase = player.bobPhase * Math.PI * 2;
    const side = Math.sin(phase) * 0.018 * bob;
    this.fall = damp(this.fall, alive ? 0 : 1, 5, dt);
    c.position.set(
      lerp(player.prevPos.x, player.pos.x, alpha) + Math.cos(yaw) * side,
      lerp(player.prevPos.y, player.pos.y, alpha) + lerp(lerp(player.prevEye, player.eye, alpha), 0.3, this.fall) - Math.abs(Math.sin(phase)) * 0.03 * bob,
      lerp(player.prevPos.z, player.pos.z, alpha) - Math.sin(yaw) * side,
    );
    c.rotation.set(
      pitch + wobble(47, 0) * 0.035,
      yaw + wobble(41, 2) * 0.03,
      player.roll * m + (roll * Math.PI) / 180 + wobble(37, 4) * 0.04 + this.fall * 0.9,
    );
    c.translateZ(back);
    c.updateMatrixWorld();
  }
}
