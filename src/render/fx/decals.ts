/** Marks on walls and floors: one instanced quad used as a ring buffer, lit like the surface under it. */
import * as THREE from 'three';
import { smooth, type Vec3 } from '../../core/math';
import { GRID } from './atlas';

/** How many of the oldest marks are dissolving ahead of the write position once the ring is full. */
const FADING = 24;
/** Size of a spreading mark when it appears, compared to its final one. */
const SEED = 0.12;

export interface DecalOptions {
  /** Most marks at once. */
  max: number;
  /** Light it gives off itself as a share of the ambient tint, so blood still reads in an unlit alley. */
  own?: number;
}

/** A mark that is still spreading. Axes and place are the final ones. */
interface Spread { slot: number; stamp: number; age: number; time: number; hangs: boolean; x: THREE.Vector3; y: THREE.Vector3; n: THREE.Vector3; at: THREE.Vector3 }

export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private readonly cells: THREE.InstancedBufferAttribute;
  private readonly spreading: Spread[] = [];
  /** Counts how often each slot was written, so a mark stops spreading when it is replaced. */
  private readonly stamps: Uint32Array;
  private head = 0;
  private used = 0;
  private most: number;
  private readonly matrix = new THREE.Matrix4();
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly colour = new THREE.Color();

  constructor(map: THREE.Texture, ambient: THREE.Color, { max, own = 0.12 }: DecalOptions) {
    this.most = max;
    this.stamps = new Uint32Array(max);
    this.cells = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    const geometry = new THREE.PlaneGeometry(1, 1);
    this.cells.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aCell', this.cells);
    // No wet shine: marks pile up, and with sixteen lamps it made blood cost four times as much.
    const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const texels = (map.image as { width: number }).width;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uAmbient = { value: ambient };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aCell;\nvarying float vFade;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (uv + aCell.xy) / ${GRID}.0;\nvFade = aCell.z;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uAmbient;\nvarying float vFade;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (fract(sin(dot(floor(vMapUv * ${texels}.0), vec2(12.9898, 78.233))) * 43758.5453) >= vFade) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uAmbient * ${own.toFixed(3)};`);
    };
    material.customProgramCacheKey = () => `decal-${texels}-${own}`;
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, this.colour);
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Fewer than `max`, for lower quality. Starts over. */
  set cap(n: number) {
    this.most = Math.min(n, this.stamps.length);
    this.clear();
  }

  /** Level and upright directions on a surface, into x and y. */
  private axes(normal: Vec3) {
    const n = this.z.set(normal.x, normal.y, normal.z).normalize();
    if (Math.abs(n.y) > 0.99) this.x.set(1, 0, 0);
    else this.x.set(n.z, 0, -n.x).normalize();
    this.y.crossVectors(n, this.x);
  }

  /** The roll that points a mark's x axis the way something was travelling when it hit. */
  rollAlong(normal: Vec3, dir: Vec3): number {
    this.axes(normal);
    const { x, y } = this;
    return Math.atan2(dir.x * y.x + dir.y * y.y + dir.z * y.z, dir.x * x.x + dir.y * x.y + dir.z * x.z);
  }

  /**
   * roll turns the mark around the normal; 0 keeps its x axis level on a wall. `spread`: seconds it takes to reach its size.
   * `hangs`: it spreads downwards from its top edge instead of from the middle.
   */
  add(pos: Vec3, normal: Vec3, cell: number, width: number, height: number, roll: number, r: number, g: number, b: number, spread = 0, hangs = false): void {
    const i = this.head;
    this.head = (this.head + 1) % this.most;
    this.used = Math.min(this.most, this.used + 1);
    this.axes(normal);
    const { x, y, z: n, at } = this;
    const c = Math.cos(roll), s = Math.sin(roll);
    const xx = x.x * c + y.x * s, xy = x.y * c + y.y * s, xz = x.z * c + y.z * s;
    y.set(y.x * c - x.x * s, y.y * c - x.y * s, y.z * c - x.z * s).multiplyScalar(height);
    x.set(xx, xy, xz).multiplyScalar(width);
    // Staggered lift so overlapping marks don't fight.
    const lift = 0.003 + (i % 12) * 0.0004;
    at.set(pos.x + n.x * lift, pos.y + n.y * lift, pos.z + n.z * lift);
    this.stamps[i]++;
    if (spread > 0) {
      this.spreading.push({ slot: i, stamp: this.stamps[i], age: 0, time: spread, hangs, x: x.clone(), y: y.clone(), n: n.clone(), at: at.clone() });
    }
    this.place(i, x, y, n, at, spread > 0 ? SEED : 1, hangs);
    this.mesh.setColorAt(i, this.colour.setRGB(r, g, b));
    this.cells.setXYZ(i, cell % GRID, Math.floor(cell / GRID), 1);
    if (this.used === this.most) {
      for (let k = 0; k < FADING; k++) this.cells.setZ((this.head + k) % this.most, (k + 1) / (FADING + 1));
    }
    this.mesh.count = this.used;
    this.mesh.instanceColor!.needsUpdate = true;
    this.cells.needsUpdate = true;
  }

  private place(i: number, x: THREE.Vector3, y: THREE.Vector3, n: THREE.Vector3, at: THREE.Vector3, k: number, hangs: boolean) {
    const m = this.matrix.makeBasis(x, y, n), e = m.elements;
    if (!hangs) for (let j = 0; j < 3; j++) e[j] *= k;
    for (let j = 4; j < 7; j++) e[j] *= k;
    const up = hangs ? (1 - k) / 2 : 0;
    m.setPosition(at.x + y.x * up, at.y + y.y * up, at.z + y.z * up);
    this.mesh.setMatrixAt(i, m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    const list = this.spreading;
    for (let j = list.length - 1; j >= 0; j--) {
      const d = list[j];
      const t = (d.age += dt) / d.time;
      const mine = this.stamps[d.slot] === d.stamp;
      // Fast at first, then creeping.
      if (mine) this.place(d.slot, d.x, d.y, d.n, d.at, t >= 1 ? 1 : SEED + (1 - SEED) * smooth(Math.sqrt(t)), d.hangs);
      if (!mine || t >= 1) list.splice(j, 1);
    }
  }

  clear(): void {
    this.head = this.used = this.spreading.length = 0;
    this.mesh.count = 0;
  }
}
