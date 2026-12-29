import {
  BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, type BufferGeometry, type Object3D,
} from 'three';
import { smooth } from '../core/math';
import { PICKUPS, type PickupKind } from '../data/pickups';
import type { Pickup } from '../sim/pickups';

/** Seconds of the hop from the body to the floor. */
const HOP = 0.4;

const paint = (color: number, glow = 0.25) => new MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });
const OLIVE = paint(0x5d6b3a), DARK = paint(0x24261f, 0.1), BRASS = paint(0xd9a441, 0.5), RED = paint(0xb03224, 0.4);
const STEEL = paint(0x6f8597, 0.3), WHITE = paint(0xd8d4c6, 0.3), GREEN = paint(0x3fae5a, 0.7), BLUE = paint(0x58b4e8, 0.7);

type Part = [BufferGeometry, MeshLambertMaterial, number, number, number];
const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
const shell = new CylinderGeometry(0.035, 0.035, 0.14, 6);
/** A few boxes each. The bright part tells them apart at a distance: brass, red, blue, green. */
const PARTS: Record<PickupKind, Part[]> = {
  smg_ammo: [
    [box(0.34, 0.2, 0.2), OLIVE, 0, 0, 0], [box(0.36, 0.05, 0.22), DARK, 0, 0.11, 0], [box(0.35, 0.05, 0.21), BRASS, 0, 0, 0],
  ],
  shells: [
    [box(0.26, 0.12, 0.2), RED, 0, -0.03, 0],
    ...[-0.08, 0, 0.08].flatMap((x) => [-0.045, 0.045].map((z): Part => [shell, x === 0 ? BRASS : RED, x, 0.07, z])),
  ],
  plate: [[box(0.3, 0.36, 0.06), STEEL, 0, 0.05, 0], [box(0.2, 0.05, 0.07), BLUE, 0, 0.12, 0], [box(0.2, 0.05, 0.07), BLUE, 0, 0, 0]],
  medkit: [
    [box(0.36, 0.24, 0.16), WHITE, 0, 0, 0], [box(0.16, 0.05, 0.17), GREEN, 0, 0, 0], [box(0.05, 0.16, 0.17), GREEN, 0, 0, 0],
    [box(0.12, 0.04, 0.05), DARK, 0, 0.14, 0],
  ],
};

/** Draws what lies around: hovers, turns, hops out of a body and blinks before it goes. */
export class PickupViews {
  private readonly views = new Map<number, Group>();
  private time = 0;

  constructor(private readonly scene: Object3D) {}

  update(dt: number, items: readonly Pickup[]) {
    this.time += dt;
    for (const [id, view] of this.views) {
      if (items.some((i) => i.id === id)) continue;
      this.scene.remove(view);
      this.views.delete(id);
    }
    for (const it of items) {
      let view = this.views.get(it.id);
      if (!view) this.views.set(it.id, view = this.make(it.kind));
      const left = PICKUPS.life - it.age;
      view.visible = it.away <= 0 && (it.placed || left > PICKUPS.blink || Math.sin(left * 14) > -0.3);
      const t = it.placed ? 1 : Math.min(1, it.age / HOP);
      const rest = 0.38 + 0.04 * Math.sin(this.time * 2.4 + it.id);
      view.position.set(it.pos.x, it.from.y + (it.pos.y + rest - it.from.y) * t * t + 1.6 * t * (1 - t), it.pos.z);
      view.rotation.y = this.time * 1.4 + it.id;
      view.scale.setScalar(0.4 + 0.6 * smooth(t));
    }
  }

  private make(kind: PickupKind) {
    const g = new Group();
    for (const [geometry, material, x, y, z] of PARTS[kind]) {
      const m = new Mesh(geometry, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
    }
    this.scene.add(g);
    return g;
  }
}
