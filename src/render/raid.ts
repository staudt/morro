import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Object3D,
} from 'three';
import { CONTAINERS } from '../data/loot';
import type { Raid } from '../sim/raid';

const UP = new Vector3(0, 1, 0);
const WAITING = 0x3fae5a, CALLED = 0xffb347;

/** What the raid adds to the picture: a light strip on everything still worth searching, and a beam over each way out. */
export class RaidViews {
  private readonly strips: InstancedMesh;
  private readonly beams: Mesh<CylinderGeometry, MeshBasicMaterial>[] = [];
  private searched = -1;
  private time = 0;

  constructor(root: Object3D, private readonly raid: Raid) {
    this.strips = new InstancedMesh(new BoxGeometry(1, 0.02, 0.02), new MeshBasicMaterial({ color: 0xff9a3a }), Math.max(1, raid.containers.length));
    this.strips.frustumCulled = false;
    this.strips.count = 0;
    root.add(this.strips);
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

  update(dt: number) {
    const { raid } = this;
    this.time += dt;
    raid.exits.forEach((e, i) => {
      const { material } = this.beams[i];
      const called = raid.called === e;
      material.color.setHex(called ? CALLED : WAITING);
      material.opacity = called ? 0.3 + 0.12 * Math.sin(this.time * 6) : 0.2;
    });
    let searched = 0;
    for (const c of raid.containers) if (c.searched) searched++;
    if (searched === this.searched) return;
    this.searched = searched;
    const m = new Matrix4(), at = new Vector3(), turn = new Quaternion(), size = new Vector3();
    let n = 0;
    for (const c of raid.containers) {
      if (c.searched) continue;
      const { depth, size: side } = CONTAINERS[c.kind];
      const out = depth / 2 + 0.01;
      at.set(c.pos.x - Math.sin(c.yaw) * out, c.pos.y + side - 0.03, c.pos.z - Math.cos(c.yaw) * out);
      this.strips.setMatrixAt(n++, m.compose(at, turn.setFromAxisAngle(UP, c.yaw), size.set(side * 0.9, 1, 1)));
    }
    this.strips.count = n;
    this.strips.instanceMatrix.needsUpdate = true;
  }
}
