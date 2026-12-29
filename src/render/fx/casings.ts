/** Spent brass and shotgun shells: thrown from the port, bounced off the world, left lying for a while. */
import * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import type { ConvexSolid } from '../../world/convex';
import { newHit, type TraceHit } from '../../world/trace';

export interface RayWorld {
  readonly solids?: readonly ConvexSolid[];
  ray(a: Vec3, b: Vec3, out: TraceHit): TraceHit;
}

/** Seconds a case lies before it is gone, and how long it takes to shrink away. */
const LIFE = 8;
const FADE = 1;

interface Casing {
  live: boolean;
  resting: boolean;
  age: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  quat: THREE.Quaternion;
}

/** A tube along X, so lying down is just a turn about Y. */
function tube(radius: number, length: number, body: number, base: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, length, 6, 4).rotateZ(Math.PI / 2).toNonIndexed();
  const pos = g.getAttribute('position');
  const colours = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    c.set(x < -length * 0.2 ? base : body);
    for (let k = 0; k < 3; k++) c.toArray(colours, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g;
}

class Pool {
  readonly mesh: THREE.InstancedMesh;
  private readonly items: Casing[];
  private next = 0;
  private live = 0;
  cap: number;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, private readonly radius: number, size: number) {
    this.cap = size;
    this.mesh = new THREE.InstancedMesh(geometry, material, size);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.items = Array.from({ length: size }, () => ({
      live: false, resting: false, age: 0, spin: 0,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(), quat: new THREE.Quaternion(),
    }));
  }

  /** side: 1 throws to the right, -1 to the left. */
  spawn(pos: Vec3, right: Vec3, up: Vec3, forward: Vec3, side: number): void {
    const c = this.items[this.next];
    this.next = (this.next + 1) % this.cap;
    if (!c.live) this.live++;
    c.live = true;
    c.resting = false;
    c.age = 0;
    c.pos.set(pos.x, pos.y, pos.z);
    const r = side * (1.5 + Math.random() * 0.8), u = 1.1 + Math.random() * 0.8, f = -0.3 + Math.random() * 0.6;
    c.vel.set(
      right.x * r + up.x * u + forward.x * f,
      right.y * r + up.y * u + forward.y * f,
      right.z * r + up.z * u + forward.z * f,
    );
    c.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    c.spin = 10 + Math.random() * 18;
    c.quat.setFromAxisAngle(c.axis, Math.random() * 6.28);
  }

  update(dt: number, world: RayWorld, scratch: Scratch): void {
    let shown = 0;
    if (this.live > 0) {
      for (let i = 0; i < this.cap; i++) {
        const c = this.items[i];
        if (!c.live) continue;
        c.age += dt;
        if (c.age >= LIFE) {
          c.live = false;
          this.live--;
          continue;
        }
        if (!c.resting) this.move(c, dt, world, scratch);
        const scale = Math.min(1, (LIFE - c.age) / FADE);
        scratch.scale.setScalar(scale);
        this.mesh.setMatrixAt(shown++, scratch.matrix.compose(c.pos, c.quat, scratch.scale));
      }
    }
    this.mesh.count = shown;
    if (shown) this.mesh.instanceMatrix.needsUpdate = true;
  }

  private move(c: Casing, dt: number, world: RayWorld, s: Scratch): void {
    c.vel.y -= 9.8 * dt;
    const to = s.to.copy(c.pos).addScaledVector(c.vel, dt);
    const hit = world.ray(c.pos, to, s.hit);
    if (!hit.hit) {
      c.pos.copy(to);
      c.quat.premultiply(s.quat.setFromAxisAngle(c.axis, c.spin * dt));
      return;
    }
    if (hit.startSolid) {
      // Ejected inside a wall: drop it rather than leave it hanging.
      c.age = LIFE;
      return;
    }
    const n = s.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    c.pos.set(hit.end.x, hit.end.y, hit.end.z).addScaledVector(n, 0.002);
    const into = c.vel.dot(n);
    c.vel.addScaledVector(n, -1.4 * into).multiplyScalar(0.6);
    c.spin *= 0.6;
    if (n.y > 0.7 && c.vel.lengthSq() < 0.5) {
      c.resting = true;
      c.pos.y += this.radius;
      c.quat.setFromAxisAngle(s.up, Math.random() * 6.28);
    }
  }

  clear(): void {
    for (const c of this.items) c.live = false;
    this.live = this.next = 0;
    this.mesh.count = 0;
  }
}

interface Scratch {
  to: THREE.Vector3;
  normal: THREE.Vector3;
  scale: THREE.Vector3;
  up: THREE.Vector3;
  quat: THREE.Quaternion;
  matrix: THREE.Matrix4;
  hit: TraceHit;
}

export class Casings {
  private readonly brass: Pool;
  private readonly shells: Pool;
  private readonly scratch: Scratch = {
    to: new THREE.Vector3(), normal: new THREE.Vector3(), scale: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0),
    quat: new THREE.Quaternion(), matrix: new THREE.Matrix4(), hit: newHit(),
  };

  constructor(scene: THREE.Scene) {
    // Sizes are larger than life so they read on screen. A faint emissive keeps brass from turning black.
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x161006 });
    this.brass = new Pool(tube(0.011, 0.05, 0xd9a945, 0x9a6f24), material, 0.011, 28);
    this.shells = new Pool(tube(0.019, 0.082, 0xc02a1e, 0xd9a945), material, 0.019, 12);
    scene.add(this.brass.mesh, this.shells.mesh);
  }

  spawn(shell: boolean, pos: Vec3, right: Vec3, up: Vec3, forward: Vec3): void {
    // The shotgun's port is on its left.
    (shell ? this.shells : this.brass).spawn(pos, right, up, forward, shell ? -1 : 1);
  }

  update(dt: number, world: RayWorld): void {
    this.brass.update(dt, world, this.scratch);
    this.shells.update(dt, world, this.scratch);
  }

  setScale(k: number): void {
    this.clear();
    this.brass.cap = Math.round(28 * k);
    this.shells.cap = Math.round(12 * k);
  }

  clear(): void {
    this.brass.clear();
    this.shells.clear();
  }
}
