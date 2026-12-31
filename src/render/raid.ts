import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CylinderGeometry, DoubleSide, Mesh, MeshBasicMaterial, type Object3D,
} from 'three';
import { damp, v3, type Vec3 } from '../core/math';
import { FIND } from '../data/fx';
import { CONTAINERS } from '../data/loot';
import type { Container, Raid } from '../sim/raid';
import { newHit, type CollisionWorld } from '../world/trace';

/** A hit this far off a container's faces still counts as on it, metres. */
const SLACK = 0.06;
const WAITING = 0x3fae5a, CALLED = 0xffb347;

/** What the raid adds to the picture: a glow on the container that is aimed at, as long as it is worth searching, and a beam over each way out. */
export class RaidViews {
  private readonly glow: Mesh<BoxGeometry, MeshBasicMaterial>;
  private glowing: Container | null = null;
  /** 0..1, how much of the glow shows. */
  private shown = 0;
  private readonly hit = newHit();
  private readonly end = v3();
  private readonly beams: Mesh<CylinderGeometry, MeshBasicMaterial>[] = [];
  private time = 0;

  constructor(root: Object3D, private readonly raid: Raid, private readonly world: CollisionWorld) {
    this.glow = new Mesh(new BoxGeometry(), new MeshBasicMaterial({
      color: FIND.color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
    }));
    // Drawn once at the start without a size, so that nothing has to be made when the first one is aimed at.
    this.glow.frustumCulled = false;
    this.glow.scale.setScalar(0);
    this.glow.renderOrder = 2;
    root.add(this.glow);
    for (const e of raid.exits) {
      const shape = new CylinderGeometry(Math.min(e.size[0], e.size[2]) / 2, Math.min(e.size[0], e.size[2]) / 2, 26, 16, 1, true);
      // Brightest at the ground, gone at the top.
      const color = new Float32Array(shape.attributes.position.count * 3).map((_, i) => Math.max(0, 0.5 - shape.attributes.position.getY(Math.floor(i / 3)) / 26));
      shape.setAttribute('color', new BufferAttribute(color, 3));
      const beam = new Mesh(shape, new MeshBasicMaterial({
        color: WAITING, vertexColors: true, transparent: true, opacity: 0.2, blending: AdditiveBlending, side: DoubleSide, depthWrite: false, fog: false,
      }));
      beam.position.set(e.pos.x, e.pos.y + 13, e.pos.z);
      beam.renderOrder = 3;
      this.beams.push(beam);
      root.add(beam);
    }
  }

  update(dt: number, eye: Vec3, forward: Vec3) {
    const { raid } = this;
    this.time += dt;
    this.aim(dt, eye, forward);
    raid.exits.forEach((e, i) => {
      const { material } = this.beams[i];
      const called = raid.called === e;
      material.color.setHex(called ? CALLED : WAITING);
      material.opacity = called ? 0.3 + 0.12 * Math.sin(this.time * 6) : 0.2;
    });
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
