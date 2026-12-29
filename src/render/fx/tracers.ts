/**
 * Bullet streaks: a camera-facing ribbon per tracer, never thinner than a couple of pixels. Each leaves a faint line along
 * its whole path for a moment, since the streak itself is gone after a frame or two.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import { FX } from '../../data/fx';

const MAX = 48;
const T = FX.tracer;
/** Floats per ribbon on the GPU: tail 3, head 3, opacity, 1 for a trail. Every tracer has two ribbons. */
const STRIDE = 8;

const vertexShader = /* glsl */ `
  attribute vec3 iTail;
  attribute vec3 iHead;
  attribute vec2 iLook;
  uniform float uPixel;
  varying vec2 vUv;
  varying vec2 vLook;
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
    float streak = max(mix(0.012, 0.045, along), px * mix(2.0, 3.5, along));
    float width = mix(streak, max(0.004, px * 1.6), iLook.y);
    mvPosition.xyz += side * position.y * width;
    gl_Position = projectionMatrix * mvPosition;
    vUv = vec2(along, position.y * 2.0);
    vLook = iLook;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vLook;
  #include <fog_pars_fragment>
  void main() {
    vec3 orange = vec3(1.0, 0.23, 0.02);
    vec3 white = vec3(1.0, 0.88, 0.55);
    float core = step(abs(vUv.y), 0.55) * smoothstep(0.25, 0.75, vUv.x);
    // The trail is fainter near the gun, so it leads the eye to where the bullet went.
    vec4 streak = vec4(mix(orange, white, core), smoothstep(0.0, 0.5, vUv.x));
    vec4 trail = vec4(0.95, 0.75, 0.5, mix(0.25, 1.0, vUv.x));
    gl_FragColor = mix(streak, trail, vLook.y);
    gl_FragColor.a *= vLook.x;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class Tracers {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly data = new Float32Array(MAX * 2 * STRIDE);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
  /** Per tracer: from 3, direction 3, path length, seconds since the shot. */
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
    this.geometry.setAttribute('iLook', new THREE.InterleavedBufferAttribute(this.buffer, 2, 6));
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
    if (len < T.minPath) return;
    const i = this.count < MAX ? this.count++ : (this.next = (this.next + 1) % MAX);
    const s = this.state, k = i * 8;
    s[k] = from.x; s[k + 1] = from.y; s[k + 2] = from.z;
    s[k + 3] = dx / len; s[k + 4] = dy / len; s[k + 5] = dz / len;
    s[k + 6] = len;
    s[k + 7] = 0;
  }

  /** Writes one ribbon covering part of a tracer's path, and returns the place for the next. */
  private ribbon(at: number, k: number, tail: number, head: number, alpha: number, trail: number): number {
    const s = this.state, d = this.data, o = at * STRIDE;
    for (let a = 0; a < 3; a++) {
      d[o + a] = s[k + a] + s[k + 3 + a] * tail;
      d[o + 3 + a] = s[k + a] + s[k + 3 + a] * head;
    }
    d[o + 6] = alpha;
    d[o + 7] = trail;
    return at + 1;
  }

  update(dt: number): void {
    const s = this.state;
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const k = i * 8;
      const len = s[k + 6];
      const length = Math.min(T.length, len * 0.6);
      const time = (s[k + 7] += dt);
      const travelled = time * T.speed;
      // The trail starts to fade when the bullet has arrived.
      const faded = Math.max(0, time - len / T.speed) / T.trail;
      if (travelled - length >= len && faded >= 1) {
        const last = --this.count;
        if (i !== last) {
          s.copyWithin(k, last * 8, last * 8 + 8);
          // The moved tracer now sits in this slot and still needs its step.
          i--;
        }
        continue;
      }
      const head = Math.min(len, travelled);
      n = this.ribbon(n, k, 0, head, T.trailAlpha * Math.max(0, 1 - faded), 1);
      if (travelled - length < len) n = this.ribbon(n, k, Math.max(0, travelled - length), head, 1, 0);
    }
    this.geometry.instanceCount = n;
    if (n) this.buffer.needsUpdate = true;
  }

  clear(): void {
    this.count = this.next = 0;
    this.geometry.instanceCount = 0;
  }
}
