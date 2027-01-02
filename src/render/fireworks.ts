import { AddEquation, BufferGeometry, CustomBlending, Color, Float32BufferAttribute, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector2, type Object3D } from 'three';
import type { SoundName } from '../data/sounds';
import type { Vec3 } from '../core/math';
import { EXIT_FX } from '../data/fx';

const F = EXIT_FX.fireworks;
/** What a point is. The shader tells them apart by these numbers. */
const ROCKET = 0, SPARK = 1, FLASH = 2, SMOKE = 3;

/** When the last spark and the last smoke are gone, in seconds. */
const OVER = Math.max(...F.shells.map((s) => s.at)) + F.rise + F.smoke.life;

const size = new Vector2();

/** Every shell of the show in one set of points. Where they are at any moment is worked out on the graphics card. */
function show() {
  const from: number[] = [], burst: number[] = [], about: number[] = [], color: number[] = [];
  const paint = new Color();
  for (const shell of F.shells) {
    const add = (kind: number, lag: number, width: number, x = 0, y = 0, z = 0) => {
      from.push(x, y, z);
      burst.push(shell.x, F.height + shell.y, shell.z, shell.at);
      about.push(kind, lag, width);
      paint.toArray(color, color.length);
    };
    paint.setHex(F.rocket.color);
    for (let i = 0; i < F.rocket.tail; i++) add(ROCKET, i / F.rocket.tail, F.rocket.size);
    paint.setHex(shell.color);
    add(FLASH, 0, F.flash.size * shell.size);
    for (let i = 0; i < F.smoke.puffs; i++) {
      const a = i * 2.4, r = F.smoke.spread * shell.size;
      add(SMOKE, 0, F.smoke.size * shell.size, Math.cos(a) * r, Math.sin(i * 1.7) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < F.sparks; i++) {
      // Evenly over a sphere, with a little disorder.
      const y = 1 - (2 * (i + 0.5)) / F.sparks, a = i * 2.39996, flat = Math.sqrt(1 - y * y);
      const speed = F.speed * shell.size * (0.85 + 0.15 * Math.sin(i * 12.9898));
      for (let n = 0; n < F.trail; n++) add(SPARK, n / F.trail, F.size * shell.size, Math.cos(a) * flat * speed, y * speed, Math.sin(a) * flat * speed);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(from, 3));
  geometry.setAttribute('burst', new Float32BufferAttribute(burst, 4));
  geometry.setAttribute('about', new Float32BufferAttribute(about, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
  return geometry;
}

const num = (x: number) => x.toFixed(4);
const material = () => new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  // Covers what is behind it, so that it is as clear before a bright sky as at night.
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
  uniforms: { time: { value: -1 }, zoom: { value: 1 } },
  vertexShader: `
    uniform float time;
    uniform float zoom;
    attribute vec4 burst;
    attribute vec3 about;
    attribute vec3 color;
    varying vec4 tint;
    varying float soft;
    void main() {
      float age = time - burst.w - ${num(F.rise)};
      vec3 at = burst.xyz;
      float width = about.z, alpha = 0.0;
      tint.rgb = color;
      soft = 0.0;
      if (about.x < 0.5) {
        float k = (age + ${num(F.rise)}) / ${num(F.rise)} - about.y * 0.22;
        if (k > 0.0 && age < 0.0) alpha = 1.0 - about.y;
        k = clamp(k, 0.0, 1.0);
        at = mix(vec3(0.0, 1.0, 0.0), at, 1.0 - (1.0 - k) * (1.0 - k));
        width *= 1.0 - 0.6 * about.y;
      } else if (about.x < 1.5) {
        float t = age - about.y * ${num(F.streak)};
        float fade = t / ${num(F.life)};
        if (t > 0.0 && fade < 1.0) alpha = (1.0 - fade * fade * fade) * (1.0 - 0.8 * about.y);
        t = max(t, 0.0);
        at += position * (1.0 - exp(-${num(F.drag)} * t)) / ${num(F.drag)};
        at.y -= ${num(F.fall)} * t * t;
        // White-hot at first, and flickering at the end.
        tint.rgb = mix(vec3(1.0), color, smoothstep(0.0, 0.3, t));
        alpha *= 1.0 - 0.7 * step(0.55, fade) * step(0.0, sin(t * 47.0 + position.x * 9.0));
        width *= (1.0 - 0.5 * fade) * (1.0 - 0.5 * about.y);
      } else if (about.x < 2.5) {
        float fade = age / ${num(F.flash.life)};
        if (age > 0.0 && fade < 1.0) alpha = ${num(F.flash.strength)} * (1.0 - fade);
        tint.rgb = mix(vec3(1.0), color, 0.35);
        soft = 1.0;
      } else {
        float fade = age / ${num(F.smoke.life)};
        if (age > 0.0 && fade < 1.0) alpha = ${num(F.smoke.strength)} * (1.0 - fade) * smoothstep(0.0, 0.08, fade);
        at += position * (0.5 + fade) + vec3(fade * 5.0, -fade * 2.0, 0.0);
        tint.rgb = mix(color, vec3(0.55), 0.35);
        width *= 0.6 + fade;
        soft = 1.0;
      }
      tint.a = alpha;
      vec4 seen = modelViewMatrix * vec4(at, 1.0);
      gl_Position = alpha > 0.0 ? projectionMatrix * seen : vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = max(width * zoom / max(-seen.z, 0.1), ${num(F.least)});
    }`,
  fragmentShader: `
    varying vec4 tint;
    varying float soft;
    void main() {
      float d = 2.0 * length(gl_PointCoord - 0.5);
      if (d > 1.0) discard;
      float a = tint.a * mix(1.0 - smoothstep(0.6, 1.0, d), (1.0 - d) * (1.0 - d), soft);
      gl_FragColor = vec4(mix(tint.rgb, vec3(1.0), (1.0 - soft) * 0.5 * (1.0 - smoothstep(0.0, 0.5, d))), 1.0);
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a);
    }`,
});

/** Plays a sound at a place. */
export type Play = (name: SoundName, pos: Vec3) => void;

/** The signal at outdoor exits: a salvo of fireworks, then single ones until somebody answers. */
export class Fireworks {
  private static shape?: BufferGeometry;
  private readonly points: Points<BufferGeometry, ShaderMaterial>;
  private last = Infinity;
  private warmed = false;

  constructor(private readonly root: Object3D, private readonly play: Play) {
    this.points = new Points(Fireworks.shape ??= show(), material());
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(size);
      this.points.material.uniforms.zoom.value = (size.y / 2) * camera.projectionMatrix.elements[5];
    };
    // Drawn once at the start with nothing to see, so that nothing has to be made when the first one goes up.
    this.points.onAfterRender = () => { this.warmed = true; };
    root.add(this.points);
  }

  /** `elapsed`: seconds since the signal, negative without one. Each raid may pick another landing, so the place is given anew. */
  update(elapsed: number, from: Vec3) {
    const { points, last } = this, on = elapsed >= 0 && elapsed < OVER;
    points.visible = on || !this.warmed;
    points.material.uniforms.time.value = on ? elapsed : -1;
    this.last = on ? elapsed : Infinity;
    if (!on) return;
    points.position.set(from.x, from.y, from.z);
    // A new show starts from the beginning.
    const before = last > elapsed ? -1 : last;
    for (const { at, x, y, z } of F.shells) {
      if (at > before && at <= elapsed) this.play('firework_launch', from);
      const burst = at + F.rise;
      if (burst > before && burst <= elapsed) this.play('firework_burst', { x: from.x + x, y: from.y + F.height + y, z: from.z + z });
    }
  }

  dispose() {
    this.root.remove(this.points);
    this.points.material.dispose();
  }
}
