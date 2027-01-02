import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CylinderGeometry, DoubleSide,
  Mesh, MeshBasicMaterial, Quaternion, Vector3, type Camera, type Object3D,
} from 'three';
import { damp, v3, type Vec3 } from '../core/math';
import { EXIT_FX, FIND } from '../data/fx';
import { CONTAINERS } from '../data/loot';
import { RAID } from '../data/raid';
import type { Container, Raid } from '../sim/raid';
import { newHit, type CollisionWorld } from '../world/trace';
import { Fireworks, type Play } from './fireworks';
import { RescueBoat } from './rescueBoat';
import { RescueTrain } from './rescueTrain';

/** A hit this far off a container's faces still counts as on it, metres. */
const SLACK = 0.06;

/** Loot glow, extraction beams and the fireworks at outdoor pickup points. */
export class RaidViews {
  private readonly glow: Mesh<BoxGeometry, MeshBasicMaterial>;
  private glowing: Container | null = null;
  /** 0..1, how much of the glow shows. */
  private shown = 0;
  private readonly hit = newHit();
  private readonly end = v3();
  private readonly beams: Mesh<CylinderGeometry, MeshBasicMaterial>[] = [];
  private readonly fireworks: (Fireworks | null)[] = [];
  private time = 0;
  private readonly train?: RescueTrain;
  private readonly boat?: RescueBoat;
  private readonly turn = new Quaternion();
  private readonly berth = new Vector3();

  constructor(root: Object3D, private readonly raid: Raid, private readonly world: CollisionWorld, play: Play) {
    this.glow = new Mesh(new BoxGeometry(), new MeshBasicMaterial({
      color: FIND.color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
    }));
    // Drawn once at the start without a size, so that nothing has to be made when the first one is aimed at.
    this.glow.frustumCulled = false;
    this.glow.scale.setScalar(0);
    this.glow.renderOrder = 2;
    root.add(this.glow);
    const { height, idle } = EXIT_FX;
    for (const e of raid.exits) {
      if (e.boat) this.boat = new RescueBoat(root);
      if (e.train) this.train = new RescueTrain(root, e);
      this.fireworks.push(e.signal === 'fireworks' ? new Fireworks(root, play) : null);
      const shape = new CylinderGeometry(1, 1, height, 16, 1, true);
      // Brightest at the ground, gone at the top.
      shadeByHeight(shape, (y) => Math.max(0, 0.5 - y / height));
      const beam = new Mesh(shape, new MeshBasicMaterial({
        color: idle.color, vertexColors: true, transparent: true, opacity: idle.opacity, blending: AdditiveBlending, side: DoubleSide, depthWrite: false, fog: false,
      }));
      beam.position.set(e.pos.x, e.pos.y + height / 2, e.pos.z);
      beam.renderOrder = 3;
      this.beams.push(beam);
      root.add(beam);
    }
  }

  dispose() {
    this.boat?.dispose();
    this.train?.dispose();
    for (const f of this.fireworks) f?.dispose();
  }

  transport(camera: Camera, time: number) {
    const { raid, train, boat } = this;
    if (train) {
      train.update(raid);
      const from = raid.aboard && raid.on?.train;
      if (from) {
        camera.position.x += train.x - from.x;
        camera.updateMatrixWorld();
      }
    }
    const e = raid.landing, dock = e?.boat;
    if (!boat || !dock || !e) return;
    const out = raid.outbound(e);
    const progress = out > 0 ? 1 - out / RAID.boat.sail : 1 - raid.arrivalIn(e) / RAID.exit.time;
    if (progress <= 0) return boat.hide();
    boat.update(dock.x, dock.y, dock.z, progress, out > 0, time);
    if (raid.aboard && raid.on === e) {
      // From where they stood on deck.
      boat.passenger.position.copy(camera.position).sub(this.berth.set(dock.x, dock.y, dock.z));
      boat.passenger.updateWorldMatrix(true, false);
      boat.passenger.getWorldPosition(camera.position);
      camera.quaternion.premultiply(boat.passenger.getWorldQuaternion(this.turn));
      camera.updateMatrixWorld();
    }
  }

  update(dt: number, eye: Vec3, forward: Vec3) {
    const { raid } = this;
    this.time += dt;
    this.aim(dt, eye, forward);
    const { idle, called: waiting, boarding, cooldown, height, pulsePeriod, platformPulsePeriod } = EXIT_FX;
    for (let i = 0; i < raid.exits.length; i++) {
      const e = raid.exits[i], beam = this.beams[i];
      const called = raid.isCalled(e), board = raid.isBoarding(e), pending = called && !board;
      const platform = e.signal === 'platform';
      const style = board ? boarding : pending ? waiting : e.readyAt > raid.time ? cooldown : idle;
      const beamHeight = board && (e.train || e.boat) ? EXIT_FX.dockedHeight : platform ? e.size[1] : height;
      beam.visible = !raid.aboard;
      beam.scale.set(board && e.train ? RAID.train.door : e.size[0] / 2, beamHeight / height, e.size[2] / 2);
      beam.position.set(e.pos.x, e.pos.y + beamHeight / 2, e.pos.z);
      if (board && e.boat) {
        // The signal may be given on dry sand. What counts now is the boat's deck.
        const { beam: half, bow, stern, deck } = RAID.boat;
        beam.scale.set(half, beamHeight / height, (stern - bow) / 2);
        beam.position.set(e.boat.x, e.boat.y + deck + beamHeight / 2, e.boat.z + (stern + bow) / 2);
      }
      beam.material.color.setHex(style.color);
      beam.material.opacity = style.opacity;
      const elapsed = pending ? RAID.exit.time - raid.arrivalIn(e) : 0;
      if (pending) {
        const period = platform ? platformPulsePeriod : pulsePeriod;
        beam.material.opacity += waiting.pulse * Math.sin(elapsed * 2 * Math.PI / period);
      }
      this.fireworks[i]?.update(pending ? elapsed : -1, e.pos);
    }
  }

  /** What the crosshair is on, if it still holds something. */
  private target(eye: Vec3, forward: Vec3): Container | null {
    const { raid, end, hit } = this, { range } = FIND;
    if (raid.state !== 'on') return null;
    if (raid.near) return raid.near;
    end.x = eye.x + forward.x * range;
    end.y = eye.y + forward.y * range;
    end.z = eye.z + forward.z * range;
    if (!this.world.ray(eye, end, hit).hit) return null;
    const { x, y, z } = hit.end;
    for (const c of raid.containers) {
      const { depth, size } = CONTAINERS[c.kind], dx = x - c.pos.x, dz = z - c.pos.z;
      if (y < c.pos.y - SLACK || y > c.pos.y + size + SLACK || dx * dx + dz * dz > size * size + depth * depth) continue;
      const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
      if (Math.abs(dx * cos - dz * sin) < size / 2 + SLACK && Math.abs(dx * sin + dz * cos) < depth / 2 + SLACK) return c.searched ? null : c;
    }
    return null;
  }

  private aim(dt: number, eye: Vec3, forward: Vec3) {
    const { gap, strength, fade, breathe, rate } = FIND, target = this.target(eye, forward);
    if (target && target !== this.glowing) {
      this.glowing = target;
      this.shown = 0;
      const { depth, size } = CONTAINERS[target.kind];
      this.glow.position.set(target.pos.x, target.pos.y + size / 2, target.pos.z);
      this.glow.rotation.y = target.yaw;
      this.glow.scale.set(size + gap, size + gap, depth + gap);
    }
    this.shown = damp(this.shown, target ? 1 : 0, fade, dt);
    this.glow.material.opacity = strength * this.shown * (1 - breathe * (0.5 + 0.5 * Math.sin(this.time * rate * 2 * Math.PI)));
  }
}

function shadeByHeight(shape: CylinderGeometry, strength: (y: number) => number) {
  const { position } = shape.attributes;
  const color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) color.fill(strength(position.getY(i)), i * 3, i * 3 + 3);
  shape.setAttribute('color', new BufferAttribute(color, 3));
}
