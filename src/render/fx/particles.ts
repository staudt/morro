/** Every particle is one instance of one quad: one draw call, opaque, with a pixel dissolve instead of blending. */
import * as THREE from 'three';
import { GRID } from './atlas';

export const MAX_PARTICLES = 1500;
/** Instance layout: position 3, size 2, roll 1, cell 1, colour 3, alpha 1, glow 1. */
const STRIDE = 12;
/** State: velocity 3, age, life, size, growth, roll, spin, gravity, drag, floor, bounce, stretch, alpha. */
const S = 15;

/** One particle's settings. Reused by callers: fill, then call spawn(). */
export const spec = {
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
  life: 1, size: 0.05, grow: 0, roll: 0, spin: 0,
  gravity: 9.8, drag: 0, floor: -1e9, bounce: 0,
  /** Seconds of travel the quad is stretched over, along its velocity. */
  stretch: 0,
  cell: 0, alpha: 1,
  /** 1: its own light. 0: scaled by the ambient tint. */
  glow: 0,
  r: 1, g: 1, b: 1,
};

const vertexShader = /* glsl */ `
  attribute vec3 iPos;
  attribute vec2 iSize;
  attribute vec2 iRollCell;
  attribute vec3 iColor;
  attribute vec2 iAlphaGlow;
  uniform float uPixel;
  varying vec2 vUv;
  varying vec2 vCell;
  varying vec3 vColor;
  varying vec2 vAlphaGlow;
  #include <fog_pars_vertex>
  void main() {
    vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
    // Glowing particles never shrink below two pixels, so sparks read at range.
    float least = uPixel * -mvPosition.z * mix(1.0, 2.0, iAlphaGlow.y);
    vec2 corner = position.xy * max(iSize, vec2(least));
    float c = cos(iRollCell.x), s = sin(iRollCell.x);
    mvPosition.xy += mat2(c, s, -s, c) * corner;
    gl_Position = projectionMatrix * mvPosition;
    vUv = position.xy + 0.5;
    vCell = vec2(mod(iRollCell.y, ${GRID}.0), floor(iRollCell.y / ${GRID}.0));
    vColor = iColor;
    vAlphaGlow = iAlphaGlow;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uAmbient;
  varying vec2 vUv;
  varying vec2 vCell;
  varying vec3 vColor;
  varying vec2 vAlphaGlow;
  #include <fog_pars_fragment>
  void main() {
    vec4 t = texture2D(uMap, (vCell + vUv) / ${GRID}.0);
    float grain = fract(sin(dot(floor(vUv * 16.0), vec2(12.9898, 78.233))) * 43758.5453);
    if (t.a < 0.5 || grain >= vAlphaGlow.x) discard;
    gl_FragColor = vec4(vColor * t.r * mix(uAmbient, vec3(1.0), vAlphaGlow.y), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly data = new Float32Array(MAX_PARTICLES * STRIDE);
  private readonly state = new Float32Array(MAX_PARTICLES * S);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
  private count = 0;
  private next = 0;
  cap = MAX_PARTICLES;

  constructor(map: THREE.Texture, ambient: THREE.Color, pixel: { value: number }) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.index);
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const attr = (name: string, size: number, offset: number) =>
      this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, size, offset));
    attr('iPos', 3, 0);
    attr('iSize', 2, 3);
    attr('iRollCell', 2, 5);
    attr('iColor', 3, 7);
    attr('iAlphaGlow', 2, 10);
    this.geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    });
    material.uniforms.uMap = { value: map };
    material.uniforms.uAmbient = { value: ambient };
    material.uniforms.uPixel = pixel;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  spawn(): void {
    let i: number;
    if (this.count < this.cap) i = this.count++;
    else i = this.next = (this.next + 1) % this.cap;
    const d = this.data, s = this.state, o = i * STRIDE, k = i * S, p = spec;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z;
    d[o + 3] = p.size; d[o + 4] = p.size;
    d[o + 5] = p.roll; d[o + 6] = p.cell;
    d[o + 7] = p.r; d[o + 8] = p.g; d[o + 9] = p.b;
    d[o + 10] = p.alpha; d[o + 11] = p.glow;
    s[k] = p.vx; s[k + 1] = p.vy; s[k + 2] = p.vz;
    s[k + 3] = 0; s[k + 4] = p.life; s[k + 5] = p.size; s[k + 6] = p.grow;
    s[k + 7] = p.roll; s[k + 8] = p.spin; s[k + 9] = p.gravity; s[k + 10] = p.drag;
    s[k + 11] = p.floor; s[k + 12] = p.bounce; s[k + 13] = p.stretch; s[k + 14] = p.alpha;
  }

  update(dt: number, camera: THREE.Camera): void {
    const d = this.data, s = this.state, m = camera.matrixWorld.elements;
    for (let i = 0; i < this.count; i++) {
      const o = i * STRIDE, k = i * S;
      const age = (s[k + 3] += dt);
      if (age >= s[k + 4]) {
        const last = --this.count;
        if (i !== last) {
          d.copyWithin(o, last * STRIDE, (last + 1) * STRIDE);
          s.copyWithin(k, last * S, (last + 1) * S);
          i--;
        }
        continue;
      }
      const keep = Math.exp(-s[k + 10] * dt);
      s[k] *= keep;
      s[k + 1] = s[k + 1] * keep - s[k + 9] * dt;
      s[k + 2] *= keep;
      d[o] += s[k] * dt;
      d[o + 1] += s[k + 1] * dt;
      d[o + 2] += s[k + 2] * dt;
      const floor = s[k + 11] + s[k + 5] * 0.3;
      if (d[o + 1] < floor && s[k + 1] < 0) {
        d[o + 1] = floor;
        const b = s[k + 12];
        s[k + 1] *= -b;
        s[k] *= b;
        s[k + 2] *= b;
        s[k + 8] *= b;
        if (b === 0) s[k + 1] = 0;
      }
      const f = age / s[k + 4];
      const size = s[k + 5] + s[k + 6] * (1 - (1 - f) * (1 - f));
      let width = size;
      let roll = (s[k + 7] += s[k + 8] * dt);
      if (s[k + 13] > 0) {
        const right = s[k] * m[0] + s[k + 1] * m[1] + s[k + 2] * m[2];
        const up = s[k] * m[4] + s[k + 1] * m[5] + s[k + 2] * m[6];
        roll = Math.atan2(up, right);
        width = Math.max(size, Math.sqrt(right * right + up * up) * s[k + 13]);
      }
      d[o + 3] = width;
      d[o + 4] = size;
      d[o + 5] = roll;
      // Holds for the first part of its life, then dissolves.
      d[o + 10] = s[k + 14] * Math.min(1, (1 - f) * 1.8);
    }
    this.geometry.instanceCount = this.count;
    if (this.count) this.buffer.needsUpdate = true;
  }

  clear(): void {
    this.count = this.next = 0;
    this.geometry.instanceCount = 0;
  }
}
