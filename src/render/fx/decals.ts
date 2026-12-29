/** Marks on walls and floors: one instanced quad used as a ring buffer, lit like the surface under it. */
import * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import { GRID } from './atlas';

export const MAX_DECALS = 220;
/** How many of the oldest marks are dissolving ahead of the write position once the ring is full. */
const FADING = 24;

export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private readonly cells = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 3), 3);
  private head = 0;
  private used = 0;
  cap = MAX_DECALS;
  private readonly matrix = new THREE.Matrix4();
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private readonly colour = new THREE.Color();

  constructor(map: THREE.Texture, ambient: THREE.Color) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    this.cells.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aCell', this.cells);
    const material = new THREE.MeshLambertMaterial({
      map, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uAmbient = { value: ambient };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aCell;\nvarying float vFade;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (uv + aCell.xy) / ${GRID}.0;\nvFade = aCell.z;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uAmbient;\nvarying float vFade;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (fract(sin(dot(floor(vMapUv * ${GRID * 32}.0), vec2(12.9898, 78.233))) * 43758.5453) >= vFade) discard;`)
        // A little of its own colour, so blood still reads in an unlit alley.
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uAmbient * 0.12;');
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, MAX_DECALS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_DECALS; i++) this.mesh.setColorAt(i, this.colour);
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  /** roll turns the mark around the normal; 0 keeps its x axis level on a wall. */
  add(pos: Vec3, normal: Vec3, cell: number, width: number, height: number, roll: number, r: number, g: number, b: number): void {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    this.used = Math.min(this.cap, this.used + 1);
    const n = this.z.set(normal.x, normal.y, normal.z).normalize();
    const x = this.x;
    if (Math.abs(n.y) > 0.99) x.set(1, 0, 0);
    else x.set(n.z, 0, -n.x).normalize();
    const y = this.y.crossVectors(n, x);
    const c = Math.cos(roll), s = Math.sin(roll);
    const xx = x.x * c + y.x * s, xy = x.y * c + y.y * s, xz = x.z * c + y.z * s;
    y.set(y.x * c - x.x * s, y.y * c - x.y * s, y.z * c - x.z * s).multiplyScalar(height);
    x.set(xx, xy, xz).multiplyScalar(width);
    // Staggered lift so overlapping marks don't fight.
    const lift = 0.003 + (i % 8) * 0.0004;
    this.matrix.makeBasis(x, y, n).setPosition(pos.x + n.x * lift, pos.y + n.y * lift, pos.z + n.z * lift);
    this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.setColorAt(i, this.colour.setRGB(r, g, b));
    this.cells.setXYZ(i, cell % GRID, Math.floor(cell / GRID), 1);
    if (this.used === this.cap) {
      for (let k = 0; k < FADING; k++) this.cells.setZ((this.head + k) % this.cap, (k + 1) / (FADING + 1));
    }
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.cells.needsUpdate = true;
  }

  clear(): void {
    this.head = this.used = 0;
    this.mesh.count = 0;
  }
}
