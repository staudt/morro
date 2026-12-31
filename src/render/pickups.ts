import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Object3D } from 'three';
import { smooth } from '../core/math';
import { PICKUPS } from '../data/pickups';
import type { Pickup } from '../sim/pickups';
import type { ItemShapes } from './items';

/** Seconds of the hop from the body to the floor. */
const HOP = 0.4;
/** Seconds something collected takes to reach the player, and where it goes: metres below the eyes. */
const FLIGHT = 0.32, HANDS = 0.45;

/** Draws what lies around: hovers, turns, hops out of a body, blinks before it goes, and flies to whoever takes it. */
export class PickupViews {
  private readonly views = new Map<number, Mesh>();
  private readonly flying: { mesh: Mesh; from: Vector3; time: number; size: number }[] = [];
  private readonly hands = new Vector3();
  private time = 0;

  constructor(private readonly root: Object3D, private readonly shapes: ItemShapes) {
    // An empty mesh of each material is always drawn, so the first drop of a raid doesn't wait for its shader.
    const nothing = new BufferGeometry();
    for (const name of ['position', 'normal']) nothing.setAttribute(name, new BufferAttribute(new Float32Array(9), 3));
    nothing.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
    nothing.setAttribute('color', new BufferAttribute(new Float32Array(12), 4));
    for (const material of shapes.materials) {
      const m = new Mesh(nothing, material);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = false;
      root.add(m);
    }
  }

  /** The player got this one, or part of it. */
  take(id: number) {
    const view = this.views.get(id);
    if (!view) return;
    const mesh = new Mesh(view.geometry, view.material);
    mesh.userData.shared = true;
    mesh.rotation.copy(view.rotation);
    this.root.add(mesh);
    this.flying.push({ mesh, from: view.position.clone(), time: 0, size: view.scale.x });
  }

  /** `eye`: where the player looks from. */
  update(dt: number, items: readonly Pickup[], eye: Vector3) {
    this.time += dt;
    for (const [id, view] of this.views) {
      if (items.some((i) => i.id === id)) continue;
      this.root.remove(view);
      this.views.delete(id);
    }
    for (const it of items) {
      let view = this.views.get(it.id);
      if (!view) {
        this.views.set(it.id, view = this.shapes.mesh(it.item.id));
        this.root.add(view);
      }
      const left = PICKUPS.life - it.age;
      view.visible = it.away <= 0 && (it.stays || left > PICKUPS.blink || Math.sin(left * 14) > -0.3);
      const t = it.placed ? 1 : Math.min(1, it.age / HOP);
      const rest = PICKUPS.hover + 0.04 * Math.sin(this.time * 2.4 + it.id);
      view.position.set(it.from.x + (it.pos.x - it.from.x) * t, it.from.y + (it.pos.y + rest - it.from.y) * t * t + 1.6 * t * (1 - t), it.from.z + (it.pos.z - it.from.z) * t);
      view.rotation.y = this.time * 1.4 + it.id;
      view.scale.setScalar(0.4 + 0.6 * smooth(t));
    }
    this.hands.copy(eye);
    this.hands.y -= HANDS;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i], t = (f.time += dt) / FLIGHT;
      if (t >= 1) {
        this.root.remove(f.mesh);
        this.flying.splice(i, 1);
        continue;
      }
      // Lifts off, then rushes in.
      f.mesh.position.lerpVectors(f.from, this.hands, t * t);
      f.mesh.position.y += 0.35 * Math.sin(t * Math.PI);
      f.mesh.rotation.y += dt * 9;
      f.mesh.scale.setScalar(f.size * (1 - 0.65 * t * t));
    }
  }
}
