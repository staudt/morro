import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, IcosahedronGeometry,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, smooth } from '../core/math';
import { RAID } from '../data/raid';

/** Metres from the dock before turning in open water, and metres along the turn. */
const TURN = { from: 12, length: 17 };
/** How far the wake spreads at speed. Shortens to fit between a departing boat and the dock. */
const FOAM = { width: 12, length: 25, above: 0.19, behind: 3.15 };
/** Pitch, roll, and vertical lift in waves. */
const MOTION = { pitch: 0.027, roll: 0.042, bob: 0.062 };

type Point = [x: number, y: number, z: number];
const UP = new Vector3(0, 1, 0);
const PAINT = {
  orange: 0xc95824, bow: 0xe37130, keel: 0x333d43, rub: 0x343839, stripe: 0xe4dcc5, deck: 0x787c70,
  steel: 0x758184, glass: 0x335355, shade: 0x273136, dark: 0x25292b, cushion: 0x475356, skin: 0x986847,
};

/** The launch comes in bow first, then backs off the dock before turning for open water. */
export class RescueBoat {
  /** Eye and view direction of the passenger, set by whoever draws them. */
  readonly passenger = new Object3D();
  private readonly root = new Group();
  private readonly body = new Group();
  private readonly hull: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly lights: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly wake = new Mesh(
    new PlaneGeometry(FOAM.width, FOAM.length).rotateX(-Math.PI / 2).translate(0, 0, FOAM.length / 2),
    foamMaterial(),
  );
  private active = false;
  private warmed = false;

  constructor(parent: Object3D) {
    this.root.name = 'rescue boat';
    this.body.rotation.order = 'YXZ';
    this.hull = new Mesh(launch(), new MeshLambertMaterial({ vertexColors: true }));
    this.lights = new Mesh(navigationLights(), new MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.body.add(this.hull, this.lights, this.passenger);
    this.root.add(this.body, this.wake);
    parent.add(this.root);

    this.wake.renderOrder = 1;
    // Submit each mesh once at zero size. Approaching boats must not upload geometry or compile shaders mid-raid.
    this.root.scale.setScalar(0);
    this.hull.frustumCulled = this.lights.frustumCulled = this.wake.frustumCulled = false;
    this.wake.onAfterRender = () => {
      if (this.warmed) return;
      this.warmed = true;
      this.hull.frustumCulled = this.lights.frustumCulled = this.wake.frustumCulled = true;
      this.root.visible = this.active;
    };
  }

  /** xyz is the calm water surface at the dock. Progress rises on approach and falls on departure. */
  update(x: number, y: number, z: number, progress: number, departing: boolean, time: number) {
    this.active = this.root.visible = true;
    this.root.scale.setScalar(1);
    const speed = 1 - clamp(progress, 0, 1), offshore = (departing ? RAID.boat.away : RAID.boat.distance) * speed * speed;
    this.root.position.set(x, y, z + offshore);
    const turn = departing ? smooth((offshore - TURN.from) / TURN.length) : 0;
    this.body.rotation.set(
      MOTION.pitch * (speed + Math.sin(time * 1.6) * 0.5),
      turn * Math.PI,
      MOTION.roll * Math.sin(time * 1.47 + x * 0.032),
    );
    this.body.position.y = MOTION.bob * (0.7 + speed) * Math.sin(time * 2.1 + offshore * 0.28);

    const wakeBehind = departing ? Math.min(offshore / 2, FOAM.behind) : FOAM.behind;
    const length = departing ? Math.min(FOAM.length * speed, offshore - wakeBehind) : FOAM.length * speed;
    this.wake.visible = !this.warmed || length > 0.35;
    this.wake.position.set(0, FOAM.above, departing ? -wakeBehind : wakeBehind);
    this.wake.rotation.y = departing ? Math.PI : 0;
    this.wake.scale.set(0.52 + 0.48 * speed, 1, length / FOAM.length);
    this.wake.material.uniforms.time.value = time;
    this.wake.material.uniforms.power.value = smooth(speed) * 0.76;
  }

  hide() {
    this.active = false;
    if (this.warmed) this.root.visible = false;
  }

  dispose() {
    this.root.removeFromParent();
    for (const mesh of [this.hull, this.lights, this.wake]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

/** Combine flat facets and fittings into a single opaque draw, keeping UV-free geometry. */
function painted(parts: BufferGeometry[], shape: BufferGeometry, paint: number, x = 0, y = 0, z = 0) {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  if (geometry !== shape) shape.dispose();
  geometry.translate(x, y, z);
  geometry.deleteAttribute('uv');
  const { position } = geometry.attributes, c = new Color(paint), colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) c.toArray(colors, i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  parts.push(geometry);
}

function merge(parts: BufferGeometry[]) {
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return geometry;
}

function launch() {
  const p = PAINT, parts: BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, pitch = 0) =>
    painted(parts, new BoxGeometry(w, h, d).rotateX(pitch), c, x, y, z);
  const bar = (from: Point, to: Point, radius: number, c = p.steel) => {
    const a = new Vector3(...from), b = new Vector3(...to), along = b.clone().sub(a), centre = a.clone().lerp(b, 0.5);
    const geometry = new CylinderGeometry(radius, radius, along.length(), 6);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(UP, along.normalize()));
    painted(parts, geometry, c, centre.x, centre.y, centre.z);
  };
  hull(parts);

  // Pilot console and the single sloping windscreen above it. A strip of lighter glass catches the sky.
  box(1.16, 0.8, 0.58, p.stripe, 0, 0.83, -1.2);
  box(1.23, 0.12, 0.68, p.shade, 0, 1.23, -1.18);
  box(1.16, 0.56, 0.09, p.dark, 0, 1.51, -1.42, 0.27);
  box(1.04, 0.46, 0.102, p.glass, 0, 1.53, -1.42, 0.27);
  box(0.98, 0.055, 0.112, 0x688989, 0, 1.73, -1.36, 0.27);
  box(0.32, 0.055, 0.18, 0xd5d7c5, 0.31, 1.31, -1.12);
  painted(parts, new CylinderGeometry(0.17, 0.17, 0.05, 8).rotateX(Math.PI / 2), p.dark, -0.28, 1.31, -0.85);

  // A hard top leaves the driver visible from the pier.
  for (const x of [-0.85, 0.85]) {
    bar([x, 0.47, -1.55], [x, 2.18, -1.3], 0.043);
    bar([x, 0.47, 0.47], [x, 2.18, 0.22], 0.048);
  }
  box(1.98, 0.16, 2.13, p.stripe, 0, 2.22, -0.61);
  box(1.87, 0.05, 1.99, p.orange, 0, 2.325, -0.61);
  box(0.26, 0.065, 0.72, p.stripe, 0, 2.36, -0.61);
  box(0.72, 0.065, 0.26, p.stripe, 0, 2.36, -0.61);
  bar([0.67, 2.29, 0.13], [0.67, 2.54, 0.13], 0.028, p.shade);
  bar([-0.64, 2.28, 0.16], [-0.68, 2.66, 0.25], 0.012, p.shade);

  // The pilot has a life vest and both hands at the helm.
  box(0.51, 0.085, 0.47, p.dark, -0.28, 0.84, -0.1);
  box(0.32, 0.35, 0.27, p.shade, -0.28, 0.65, -0.1);
  box(0.46, 0.48, 0.29, 0xb95328, -0.28, 1.15, -0.12, -0.13);
  box(0.47, 0.085, 0.3, p.stripe, -0.28, 1.11, -0.12, -0.13);
  const head = new IcosahedronGeometry(0.16, 0).scale(0.86, 1, 0.82);
  painted(parts, head, p.skin, -0.29, 1.58, -0.16);
  painted(parts, new CylinderGeometry(0.145, 0.149, 0.07, 6), p.shade, -0.29, 1.69, -0.16);
  box(0.23, 0.034, 0.18, p.shade, -0.29, 1.66, -0.26);
  for (const side of [-1, 1]) {
    const x = -0.28 + side * 0.21, hand: Point = [-0.28 + side * 0.13, 1.29, -0.8];
    bar([x, 1.34, -0.17], [x, 1.22, -0.46], 0.063, p.shade);
    bar([x, 1.22, -0.46], hand, 0.048, p.skin);
    box(0.14, 0.19, 0.36, p.shade, -0.28 + side * 0.12, 0.79, -0.42, -0.17);
  }

  // The aft seats, tread plates and an open starboard gate at the boarding step.
  box(0.46, 0.34, 1.94, p.shade, -0.93, 0.61, 1.55);
  box(0.48, 0.11, 1.96, p.cushion, -0.93, 0.83, 1.55);
  box(1.15, 0.04, 1.56, p.rub, 0.24, 0.47, 1.69);
  box(0.54, 0.085, 0.64, p.stripe, 1.15, 0.51, 1.1);
  for (const side of [-1, 1]) {
    const x = 1.13 * side;
    for (const z of [-2.16, -0.65, 0.48, 1.7, 2.86]) bar([x, 0.53, z], [x, 0.94, z], 0.035);
    for (const [from, to] of [[-2.16, -0.65], [-0.65, 0.48], [1.7, 2.86]]) bar([x, 0.94, from], [x, 0.94, to], 0.035);
    bar([side * 0.23, 0.96, -3.18], [x, 0.94, -2.16], 0.036);
    bar([side * 0.23, 0.73, -3.18], [side * 0.23, 0.96, -3.18], 0.033);
    if (side < 0) bar([x, 0.94, 0.48], [x, 0.94, 1.7], 0.035);
    // Cream rescue crosses on the hull, outboard of the stripe.
    box(0.024, 0.36, 0.14, p.stripe, side * 1.37, 0.24, 0.47);
    box(0.024, 0.13, 0.42, p.stripe, side * 1.37, 0.24, 0.47);
    box(0.15, 0.18, 0.58, p.rub, side * 1.35, 0.28, 2.25);
  }
  box(1.68, 0.45, 0.24, p.stripe, 0, 0.63, 3.19);
  box(0.59, 0.59, 0.53, p.dark, 0, 0.53, 3.6, -0.12);
  box(0.61, 0.16, 0.55, p.keel, 0, 0.75, 3.61, -0.12);
  box(0.62, 0.085, 0.55, p.orange, 0, 0.58, 3.61, -0.12);
  box(0.21, 0.61, 0.28, p.dark, 0, -0.08, 3.63, -0.12);
  return merge(parts);
}

function hull(parts: BufferGeometry[]) {
  // A flared planing hull with a raised prow and four bands of flat paint.
  const plan = [[0, -3.75], [0.95, -2.72], [1.33, -1.61], [1.36, 2.5], [0.98, 3.45],
    [-0.98, 3.45], [-1.36, 2.5], [-1.33, -1.61], [-0.95, -2.72]];
  const ring = (beam: number, height: number, rake: number, rise: number): Point[] => plan.map(([x, z]) => {
    const bow = Math.max(0, (-z - 1.8) / 1.95);
    return [x * beam, height + bow * rise, z + bow * rake];
  });
  const rings = [ring(0.55, -0.48, 0.62, 0.39), ring(0.87, -0.09, 0.27, 0.31),
    ring(0.985, 0.39, 0.03, 0.32), ring(1, 0.47, 0, 0.32), ring(1, 0.56, 0, 0.32)];
  const group = (vertices: number[], tint: number) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    painted(parts, g, tint);
  };
  const side = (a: Point[], b: Point[], tint: number) => {
    const vertices: number[] = [];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      vertices.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]);
    }
    group(vertices, tint);
  };
  side(rings[0], rings[1], PAINT.keel);
  side(rings[1], rings[2], PAINT.bow);
  side(rings[2], rings[3], PAINT.stripe);
  side(rings[3], rings[4], PAINT.rub);
  const floor = ring(0.83, 0.42, 0.48, 0.12), deck: number[] = [], keel: number[] = [];
  side(rings[4], floor, PAINT.deck);
  for (let i = 0; i < floor.length; i++) {
    const j = (i + 1) % floor.length;
    deck.push(0, 0.42, 0, ...floor[j], ...floor[i]);
    keel.push(0, -0.48, 0, ...rings[0][i], ...rings[0][j]);
  }
  group(deck, PAINT.deck);
  group(keel, PAINT.keel);
}

function navigationLights() {
  const parts: BufferGeometry[] = [];
  const lamp = (x: number, y: number, z: number, color: number, size: number) =>
    painted(parts, new IcosahedronGeometry(size, 0), color, x, y, z);
  lamp(-1.055, 2.18, -0.85, 0xff574f, 0.102);
  lamp(1.055, 2.18, -0.85, 0x75ff9b, 0.102);
  lamp(0.67, 2.54, 0.13, 0xffefb6, 0.09);
  lamp(0, 0.92, 3.32, 0xfaf4d3, 0.075);
  return merge(parts);
}

function foamMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, power: { value: 0 } },
    vertexShader: `
      varying vec2 lane;
      void main() {
        lane = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform float power;
      varying vec2 lane;
      void main() {
        float trail = 1.0 - lane.y;
        float side = abs(lane.x - 0.5);
        float edge = 0.09 + trail * 0.38;
        float waves = sin(trail * 62.0 - time * 7.0 + lane.x * 13.0);
        float braid = sin(trail * 36.0 + time * 5.0 - lane.x * 27.0);
        float wings = 1.0 - smoothstep(0.011, 0.054, abs(side - edge + 0.019 * waves));
        float churn = (1.0 - smoothstep(0.015 + 0.13 * trail, 0.105 + 0.25 * trail, side)) * (1.0 - trail);
        float breaks = 0.43 + 0.57 * smoothstep(-0.95, 0.28, waves * braid);
        float opacity = power * (wings * 0.67 + churn * 0.59) * breaks * (1.0 - smoothstep(0.26, 1.0, trail));
        gl_FragColor = vec4(mix(vec3(0.22, 0.49, 0.49), vec3(0.85, 0.94, 0.89), breaks), opacity);
        #include <colorspace_fragment>
      }`,
  });
}
