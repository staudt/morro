/** Bullet streaks: a camera-facing ribbon per tracer, never thinner than a couple of pixels. */
import * as THREE from 'three';
import type { Vec3 } from '../../core/math';

const MAX = 48;
/** Metres per second. */
const SPEED = 300;
/** Longest visible streak, metres. */
const LENGTH = 7;
/** Shorter paths are not worth drawing. */
const MIN_PATH = 1.5;

const vertexShader = /* glsl */ `
  attribute vec3 iTail;
  attribute vec3 iHead;
  uniform float uPixel;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    float along = position.x + 0.5;
    vec4 a = viewMatrix * vec4(iTail, 1.0);
    vec4 b = viewMatrix * vec4(iHead, 1.0);
    vec4 mvPosition = mix(a, b, along);
    vec3 axis = b.xyz - a.xyz;
    vec3 side = cross(axis, mvPosition.xyz);
    side = length(side) > 1e-6 ? normalize(side) : vec3(1.0, 0.0, 0.0);
    float px = uPixel * max(-mvPosition.z, 0.05);
    float width = max(mix(0.012, 0.045, along), px * mix(2.0, 3.5, along));
    mvPosition.xyz += side * position.y * width;
    gl_Position = projectionMatrix * mvPosition;
    vUv = vec2(along, position.y * 2.0);
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  #include <fog_pars_fragment>
  void main() {
    vec3 orange = vec3(1.0, 0.23, 0.02);
    vec3 white = vec3(1.0, 0.88, 0.55);
    float core = step(abs(vUv.y), 0.55) * smoothstep(0.25, 0.75, vUv.x);
    gl_FragColor = vec4(mix(orange, white, core), smoothstep(0.0, 0.5, vUv.x));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class Tracers {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly data = new Float32Array(MAX * 6);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, 6);
  /** Per tracer: from 3, direction 3, path length, distance travelled. */
  private readonly state = new Float32Array(MAX * 8);
  private count = 0;
  private next = 0;

  constructor(pixel: { value: number }) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.index);
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('iTail', new THREE.InterleavedBufferAttribute(this.buffer, 3, 0));
    this.geometry.setAttribute('iHead', new THREE.InterleavedBufferAttribute(this.buffer, 3, 3));
    this.geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      fog: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    });
    material.uniforms.uPixel = pixel;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  add(from: Vec3, to: Vec3): void {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < MIN_PATH) return;
    const i = this.count < MAX ? this.count++ : (this.next = (this.next + 1) % MAX);
    const s = this.state, k = i * 8;
    s[k] = from.x; s[k + 1] = from.y; s[k + 2] = from.z;
    s[k + 3] = dx / len; s[k + 4] = dy / len; s[k + 5] = dz / len;
    s[k + 6] = len;
    s[k + 7] = 0;
    this.data.fill(0, i * 6, i * 6 + 6);
  }

  update(dt: number): void {
    const s = this.state, d = this.data;
    for (let i = 0; i < this.count; i++) {
      const k = i * 8;
      const len = s[k + 6];
      const length = Math.min(LENGTH, len * 0.6);
      const travelled = (s[k + 7] += SPEED * dt);
      if (travelled - length >= len) {
        const last = --this.count;
        if (i !== last) {
          s.copyWithin(k, last * 8, last * 8 + 8);
          // The moved tracer now sits in this slot and still needs its step.
          i--;
        }
        continue;
      }
      const head = Math.min(len, travelled);
      const tail = Math.max(0, travelled - length);
      for (let a = 0; a < 3; a++) {
        d[i * 6 + a] = s[k + a] + s[k + 3 + a] * tail;
        d[i * 6 + 3 + a] = s[k + a] + s[k + 3 + a] * head;
      }
    }
    this.geometry.instanceCount = this.count;
    if (this.count) this.buffer.needsUpdate = true;
  }

  clear(): void {
    this.count = this.next = 0;
    this.geometry.instanceCount = 0;
  }
}
