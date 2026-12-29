/**
 * Bullet streaks: a glowing capsule per bullet, never thinner than a few pixels, so it reads from the side and from behind
 * the gun. Each leaves a faint line along its whole path for a moment, which shows where it came from.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import { FX } from '../../data/fx';

const MAX = 96;
const T = FX.tracer;
/** Floats per ribbon on the GPU: tail 3, head 3, opacity, 1 for a trail, 1 for an enemy's. Every tracer has two ribbons. */
const STRIDE = 9;
/** Per tracer: from 3, direction 3, path length, seconds since the shot, speed, 1 for an enemy's. */
const S = 10;

const vec = (hex: number) => `vec3(${new THREE.Color(hex).toArray().map((n) => n.toFixed(4)).join(', ')})`;

const vertexShader = /* glsl */ `
  attribute vec3 iTail;
  attribute vec3 iHead;
  attribute vec3 iLook;
  uniform float uPixel;
  /** Along the streak and across it, in half widths, and its length in the same unit. */
  varying vec3 vAt;
  varying vec3 vLook;
  #include <fog_pars_vertex>
  const float NEAR = -0.12;
  void main() {
    vec3 a = (viewMatrix * vec4(iTail, 1.0)).xyz;
    vec3 b = (viewMatrix * vec4(iHead, 1.0)).xyz;
    vLook = iLook;
    vAt = vec3(0.0);
    if (a.z > NEAR && b.z > NEAR) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // Bullets that pass the camera are cut off in front of it.
    if (a.z > NEAR) a = mix(a, b, (NEAR - a.z) / (b.z - a.z));
    else if (b.z > NEAR) b = mix(b, a, (NEAR - b.z) / (a.z - b.z));
    float head = position.x + 0.5;
    vec2 line = b.xy / -b.z - a.xy / -a.z;
    float seen = length(line);
    vec2 dir = seen > 1e-5 ? line / seen : vec2(1.0, 0.0);
    vec2 px = uPixel * vec2(-a.z, -b.z);
    vec2 wide = mix(max(vec2(${T.glow.toFixed(3)}), px * ${T.glowPixels.toFixed(1)}), max(vec2(0.012), px * 1.2), iLook.y);
    float size = mix(wide.x, wide.y, head);
    float n = seen / (0.5 * (wide.x / -a.z + wide.y / -b.z));
    vec4 mvPosition = vec4(mix(a, b, head), 1.0);
    float across = position.y * 2.0;
    mvPosition.xy += (dir * (head * 2.0 - 1.0) + vec2(-dir.y, dir.x) * across) * size;
    gl_Position = projectionMatrix * mvPosition;
    // Flat on the screen from here on, so the round ends stay round however steep the streak is.
    gl_Position /= gl_Position.w;
    vAt = vec3(mix(-1.0, n + 1.0, head), across, n);
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vAt;
  varying vec3 vLook;
  #include <fog_pars_fragment>
  void main() {
    vec3 coreColor = mix(${vec(T.player.core)}, ${vec(T.enemy.core)}, vLook.z);
    vec3 glowColor = mix(${vec(T.player.glow)}, ${vec(T.enemy.glow)}, vLook.z);
    float along = clamp(vAt.x / max(vAt.z, 1e-3), 0.0, 1.0);
    float r = min(1.0, length(vec2(vAt.x - clamp(vAt.x, 0.0, vAt.z), vAt.y)));
    float core = 1.0 - smoothstep(0.26, 0.42, r);
    float glow = (1.0 - r) * (1.0 - r) * 0.95;
    vec4 streak = vec4(mix(glowColor, coreColor, core), max(core, glow) * mix(0.12, 1.0, smoothstep(0.0, 0.75, along)));
    // The trail is fainter near the gun, so it leads the eye to where the bullet went.
    vec4 trail = vec4(glowColor, mix(0.2, 1.0, along));
    gl_FragColor = mix(streak, trail, vLook.y);
    gl_FragColor.a *= vLook.x;
    // No tone mapping: the grade would wash the glow out to white.
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class Tracers {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly data = new Float32Array(MAX * 2 * STRIDE);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
  private readonly state = new Float32Array(MAX * S);
  private count = 0;
  private next = 0;

  constructor(pixel: { value: number }) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.index);
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('iTail', new THREE.InterleavedBufferAttribute(this.buffer, 3, 0));
    this.geometry.setAttribute('iHead', new THREE.InterleavedBufferAttribute(this.buffer, 3, 3));
    this.geometry.setAttribute('iLook', new THREE.InterleavedBufferAttribute(this.buffer, 3, 6));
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

  /** Returns the seconds until it arrives: 0 when the path is too short to draw. */
  add(from: Vec3, to: Vec3, enemy: boolean): number {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < T.minPath) return 0;
    const i = this.count < MAX ? this.count++ : (this.next = (this.next + 1) % MAX);
    const speed = Math.max(T.speed * (1 - Math.random() * T.uneven), len / T.latest);
    const s = this.state, k = i * S;
    s[k] = from.x; s[k + 1] = from.y; s[k + 2] = from.z;
    s[k + 3] = dx / len; s[k + 4] = dy / len; s[k + 5] = dz / len;
    s[k + 6] = len;
    s[k + 7] = 0;
    s[k + 8] = speed;
    s[k + 9] = enemy ? 1 : 0;
    return len / speed;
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
    d[o + 8] = s[k + 9];
    return at + 1;
  }

  update(dt: number): void {
    const s = this.state;
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const k = i * S;
      const len = s[k + 6], speed = s[k + 8];
      const length = Math.min(T.length, len * 0.6);
      const time = (s[k + 7] += dt);
      const travelled = time * speed;
      // The trail starts to fade when the bullet has arrived.
      const faded = Math.max(0, time - len / speed) / T.trail;
      if (travelled - length >= len && faded >= 1) {
        const last = --this.count;
        if (i !== last) {
          s.copyWithin(k, last * S, last * S + S);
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
