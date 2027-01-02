import { BoxGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../core/math';
import { RAID } from '../data/raid';
import type { Exit, Raid } from '../sim/raid';

/** A lit carriage. The platform side has an open central doorway and real window gaps. */
export class RescueTrain {
  private readonly car = new Group();
  private readonly doors: Mesh[] = [];
  private readonly paint = new MeshBasicMaterial({ vertexColors: true });

  constructor(root: Object3D, private readonly stop: Exit) {
    const parts: BoxGeometry[] = [];
    const cream = 0xb5c4bd, blue = 0x196582, dark = 0x263039, amber = 0xffb434;
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, paint: number) => {
      const geo = new BoxGeometry(w, h, d).translate(x, y, z);
      const colors: number[] = [], color = new Color(paint);
      for (let i = 0; i < geo.attributes.position.count; i++) {
        const n = geo.attributes.normal;
        const light = 0.7 + n.getY(i) * 0.21 - n.getX(i) * 0.1;
        colors.push(color.r * light, color.g * light, color.b * light);
      }
      geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
      parts.push(geo);
    };
    const assemble = () => {
      const mesh = new Mesh(mergeGeometries(parts), this.paint);
      this.car.add(mesh);
      for (const part of parts) part.dispose();
      parts.length = 0;
      return mesh;
    };
    box(0, -0.17, 0, 16, 0.34, 2.6, dark);
    box(0, 2.48, 0, 16, 0.2, 2.6, cream);
    box(0, 2.35, 0, 15.7, 0.08, 0.3, 0xfff5c4);
    box(0, 1.2, 1.26, 16, 2.4, 0.08, cream);
    box(0, 1.55, 1.2, 15, 0.9, 0.06, dark);
    box(0, 0.24, 1, 15, 0.48, 0.45, blue);
    for (const side of [-1, 1]) {
      box(side * 7.95, 1.2, 0, 0.1, 2.4, 2.6, blue);
      box(side * 8.02, 1.55, 0, 0.06, 0.95, 2.2, dark);
      for (const z of [-0.9, 0.9]) box(side * 8.03, 0.65, z, 0.1, 0.24, 0.3, side > 0 ? 0xfffaca : 0xff4330);
      box(side * 4.5, 0.52, -1.24, 7, 1.04, 0.1, cream);
      box(side * 4.5, 0.7, -1.24, 7, 0.28, 0.13, blue);
      box(side * 4.5, 2.24, -1.24, 7, 0.32, 0.1, blue);
      for (let i = 1; i < 8; i += 2) {
        box(side * i, 1.55, -1.24, 0.14, 1.1, 0.1, cream);
        box(side * i, 1.2, 0.57, 0.055, 2.4, 0.055, amber);
        box(side * i, 1.55, 1.15, 0.18, 1, 0.1, cream);
      }
    }
    box(0, 2.28, -1.24, 2, 0.22, 0.1, amber);
    assemble();
    for (const side of [-1, 1]) {
      box(0, 0.52, -1.15, 1, 1.04, 0.08, blue);
      box(0, 2.08, -1.15, 1, 0.16, 0.08, blue);
      for (const x of [-0.45, 0.45]) box(x, 1.52, -1.15, 0.1, 0.96, 0.08, blue);
      box(side * -0.45, 1.08, -1.15, 0.05, 2.16, 0.11, amber);
      this.doors.push(assemble());
    }
    this.car.visible = false;
    root.add(this.car);
  }

  update(raid: Raid) {
    const dock = this.stop.train!, t = RAID.train;
    const out = raid.outbound(this.stop);
    const eta = out > 0 ? 0 : raid.arrivalIn(this.stop);
    this.car.visible = eta <= t.approach && out <= RAID.transport.ride;
    if (!this.car.visible) return;
    const travel = (out / RAID.transport.ride) ** 2 - (eta / t.approach) ** 2;
    this.car.position.set(dock.x + t.distance * travel, dock.y, dock.z);
    const closing = raid.on === this.stop ? (raid.aboard ? t.doors : raid.held - RAID.transport.countdown + t.doors) : out;
    const open = clamp(1 - Math.max(eta, closing) / t.doors, 0, 1);
    this.doors[0].position.x = -0.5 - open;
    this.doors[1].position.x = 0.5 + open;
  }

  get x() { return this.car.position.x; }
  dispose() { this.paint.dispose(); }
}

