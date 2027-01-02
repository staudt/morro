import {
  AdditiveBlending, BoxGeometry, Color, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial,
  Matrix4, PlaneGeometry, PointLight, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Object3D,
} from 'three';
import { clamp, damp } from '../core/math';
import { LAMPS } from '../data/fx';
import { GRAPHICS, type Graphics } from '../data/graphics';
import type { MapEntity } from '../world/mapFormat';
import { newHit, type CollisionWorld } from '../world/trace';

export type LampDef = Extract<MapEntity, { type: 'light' }>;
interface Lamp { def: LampDef; pos: Vector3; color: Color; dist: number; flicker: number; halo: number }
interface Slot { light: PointLight; lamp: Lamp | null }

const UP = new Vector3(0, 1, 0);
const MATRIX = new Matrix4();

/**
 * The map's lamps. A pool of point lights goes to the nearest ones, and the nearest of those cast shadows. Every lamp also
 * has a bulb on a bracket, and a halo while the player can see it.
 */
export class Lamps {
  private readonly lamps: Lamp[];
  /** Nearest first. */
  private readonly near: Lamp[];
  private shadowed: Slot[] = [];
  private plain: Slot[] = [];
  private readonly bulbs: InstancedMesh;
  private readonly halos: InstancedMesh;
  private readonly glow: InstancedBufferAttribute;
  private readonly tint = new Color();
  private readonly hit = newHit();
  private time = 0;
  private turn = 0;

  constructor(private readonly scene: Object3D, defs: readonly LampDef[], private readonly world: CollisionWorld) {
    this.lamps = defs.map((def) => ({ def, pos: new Vector3(...def.at), color: new Color(def.color), dist: 0, flicker: 1, halo: 0 }));
    this.near = [...this.lamps];
    const n = this.lamps.length;
    this.bulbs = new InstancedMesh(new IcosahedronGeometry(0.075, 1), new MeshBasicMaterial(), n);
    this.glow = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const quad = new PlaneGeometry(1, 1).setAttribute('aGlow', this.glow);
    this.halos = new InstancedMesh(quad, haloMaterial(), n);
    this.bulbs.frustumCulled = this.halos.frustumCulled = false;
    this.halos.renderOrder = 2;
    this.lamps.forEach((l, i) => {
      this.set(i);
      this.bulbs.setColorAt(i, l.color);
    });
    scene.add(this.bulbs, this.halos, this.brackets());
  }

  private set(i: number) {
    const { pos, def } = this.lamps[i], size = def.beacon ? LAMPS.halo.beacon : 1;
    // A fire has flames instead of a bulb.
    this.bulbs.setMatrixAt(i, def.fire ? MATRIX.makeScale(0, 0, 0) : MATRIX.makeTranslation(pos));
    this.halos.setMatrixAt(i, MATRIX.makeScale(size, size, size).setPosition(pos));
  }

  /** For lamps on something that moves. Call before `update`. */
  move(def: LampDef, to: Vector3) {
    const i = this.lamps.findIndex((l) => l.def === def);
    if (i < 0) return;
    this.lamps[i].pos.copy(to);
    this.set(i);
    this.bulbs.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true;
  }

  dispose() { for (const { light } of [...this.shadowed, ...this.plain]) light.dispose(); }

  /** Every material is compiled again when the number of lights changes. */
  apply(g: Graphics) {
    const { lamps, size } = GRAPHICS.shadows[g.shadows], lit = GRAPHICS.lights[g.lights].lamps;
    for (const s of [...this.shadowed, ...this.plain]) {
      this.scene.remove(s.light);
      s.light.dispose();
    }
    const shadows = Math.min(lamps, this.lamps.length);
    const slot = (): Slot => ({ light: new PointLight(0xffffff, 0, 1, LAMPS.decay), lamp: null });
    this.shadowed = Array.from({ length: shadows }, slot);
    this.plain = Array.from({ length: Math.min(lit, this.lamps.length) - shadows }, slot);
    for (const { light } of this.shadowed) {
      light.castShadow = true;
      light.shadow.mapSize.setScalar(size);
      light.shadow.camera.near = 0.12;
      light.shadow.bias = -0.003;
      light.shadow.normalBias = 0.04;
      light.shadow.autoUpdate = false;
    }
    this.scene.add(...[...this.shadowed, ...this.plain].map((s) => s.light));
  }

  update(dt: number, eye: Vector3, nightMix = 1) {
    const night = Number.isFinite(nightMix) ? clamp(nightMix, 0, 1) : 0;
    this.time += dt;
    this.near.length = 0;
    this.lamps.forEach((l, i) => {
      const f = l.def.flicker ?? 0;
      l.flicker = f ? 1 - f * (0.5 + 0.5 * Math.sin(this.time * 23 + i) * Math.sin(this.time * 7.3 + i * 2)) : 1;
      l.dist = l.pos.distanceTo(eye);
      if (!l.def.dusk || night > 0) this.near.push(l);
    });
    this.near.sort((a, b) => a.dist - b.dist);
    const s = this.shadowed.length, lit = s + this.plain.length;
    this.assign(this.shadowed, 0, s, true, night);
    this.assign(this.plain, s, lit, false, night);
    // The nearest lamp's shadows move every frame, the others take turns.
    const first = this.shadowed.find((x) => x.lamp === this.near[0]);
    // Far from all lamps, as in the forest, nobody could tell.
    const redraw = (slot?: Slot) => { if (slot?.lamp && slot.lamp.dist < LAMPS.redraw) slot.light.shadow.needsUpdate = true; };
    redraw(first);
    if (s > 1) redraw(this.shadowed[this.turn++ % s]);
    this.drawHalos(dt, eye, night);
  }

  /** Gives lamps `from` to `to` of the nearest a light. One that already has one keeps it, so its shadow map stays valid. */
  private assign(slots: Slot[], from: number, to: number, shadows: boolean, night: number) {
    // Fade out towards the first lamp that didn't fit, so swapping lamps never pops.
    const cutLight = this.near[this.shadowed.length + this.plain.length]?.dist ?? Infinity;
    const cutShadow = this.near[this.shadowed.length]?.dist ?? Infinity;
    for (const s of slots) if (s.lamp && !this.within(s.lamp, from, to)) {
      s.lamp = null;
      s.light.intensity = 0;
    }
    for (let i = from; i < Math.min(to, this.near.length); i++) {
      const lamp = this.near[i];
      let slot = slots.find((s) => s.lamp === lamp);
      if (!slot) {
        slot = slots.find((s) => !s.lamp)!;
        slot.lamp = lamp;
        slot.light.color.copy(lamp.color);
        slot.light.distance = lamp.def.radius;
        slot.light.shadow.needsUpdate = shadows;
      }
      slot.light.position.copy(lamp.pos);
      slot.light.intensity = lamp.def.intensity * lamp.flicker * (lamp.def.dusk ? night : 1) * clamp((cutLight - lamp.dist) / LAMPS.fade, 0, 1);
      if (shadows) slot.light.shadow.intensity = clamp((cutShadow - lamp.dist) / LAMPS.fade, 0, 1);
    }
  }

  private within(lamp: Lamp, from: number, to: number): boolean {
    for (let i = from; i < to; i++) if (this.near[i] === lamp) return true;
    return false;
  }

  private drawHalos(dt: number, eye: Vector3, night: number) {
    this.lamps.forEach((l, i) => {
      const seen = l.dist < (l.def.beacon ?? LAMPS.halo.far) && this.world.clear(eye, l.pos) ? 1 : 0;
      l.halo = damp(l.halo, seen, LAMPS.halo.rate, dt);
      // Right under a lamp the halo would fill the view.
      const power = l.def.dusk ? night : 1;
      const k = l.halo * l.flicker * power * LAMPS.halo.strength * clamp((l.dist - 0.6) / 3, 0, 1);
      this.glow.setXYZ(i, l.color.r * k, l.color.g * k, l.color.b * k);
      this.bulbs.setColorAt(i, this.tint.copy(l.color).lerp(WHITE, 0.45).multiplyScalar(l.flicker * (0.15 + 2.05 * power)));
    });
    this.glow.needsUpdate = true;
    this.bulbs.instanceColor!.needsUpdate = true;
  }

  /** What each lamp hangs from: the ceiling right above it, else the nearest wall, else a pole from the floor. */
  private brackets(): InstancedMesh {
    const parts: Matrix4[] = [];
    const to = new Vector3();
    const rod = (a: Vector3, b: Vector3, thick: number) => {
      const d = new Vector3().subVectors(b, a), l = d.length();
      parts.push(new Matrix4().compose(
        new Vector3().addVectors(a, b).multiplyScalar(0.5),
        new Quaternion().setFromUnitVectors(UP, d.normalize()), new Vector3(thick, l, thick),
      ));
    };
    const cast = (from: Vector3, x: number, y: number, z: number, reach: number) => {
      to.set(from.x + x * reach, from.y + y * reach, from.z + z * reach);
      const h = this.world.ray(from, to, this.hit);
      return h.hit && !h.startSolid ? new Vector3().copy(h.end) : null;
    };
    for (const { pos, def } of this.lamps) {
      if (def.fire || def.bare) continue;
      const top = new Vector3(pos.x, pos.y + 0.22, pos.z);
      rod(new Vector3(pos.x, pos.y + 0.05, pos.z), top, 0.07);
      const ceiling = cast(pos, 0, 1, 0, 1);
      if (ceiling) {
        rod(pos, ceiling, 0.02);
        continue;
      }
      const wall = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([x, z]) => cast(top, x, 0, z, LAMPS.bracket))
        .filter((p) => !!p).sort((a, b) => a.distanceTo(top) - b.distanceTo(top))[0];
      const floor = wall ? null : cast(top, 0, -1, 0, 6);
      if (wall) rod(top, wall, 0.045);
      if (floor) {
        // Beside the lamp, not through it.
        const x = 0.35;
        rod(top, new Vector3(top.x + x, top.y, top.z), 0.045);
        rod(new Vector3(floor.x + x, floor.y, floor.z), new Vector3(top.x + x, top.y, top.z), 0.06);
      }
    }
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ color: 0x2a2a2c }), parts.length);
    parts.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
}

const WHITE = new Color(1, 1, 1);

function haloMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // Whether it can be seen is decided per lamp, so walls never cut a halo in half.
    depthTest: false,
    blending: AdditiveBlending,
    uniforms: UniformsUtils.merge([UniformsLib.fog]),
    vertexShader: /* glsl */ `
      attribute vec3 aGlow;
      varying vec2 vUv;
      varying vec3 vGlow;
      void main() {
        vUv = position.xy * 2.0;
        vGlow = aGlow;
        vec4 at = viewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        at.xy += position.xy * length(instanceMatrix[0].xyz) * ${LAMPS.halo.size.toFixed(2)};
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vGlow;
      void main() {
        float r = min(1.0, length(vUv));
        float soft = (1.0 - r) * (1.0 - r);
        gl_FragColor = vec4(vGlow * (soft * soft * 1.6 + soft * 0.35), 1.0);
      }`,
  });
}
