import {
  BufferGeometry, Color, DirectionalLight, Euler, HemisphereLight, Matrix4, NearestFilter, NearestMipmapLinearFilter, Object3D, PerspectiveCamera, PointLight,
  MeshLambertMaterial, Quaternion, Scene, Vector3, type AnimationClip, type Bone, type Camera, type ColorRepresentation, type Interpolant, type Material, type Mesh, type SkinnedMesh, type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp, smooth } from '../core/math';
import { AIMED_CLIPS, KICK, VIEW, WEAPON_IDS, type ModelId, type Pose } from '../data/weapons';
import type { Player } from '../sim/player';
import type { WeaponAnim, Weapons } from '../sim/weapons';
import { Spring } from './spring';

export interface ViewmodelState {
  weapons: Weapons;
  player: Player;
  /** Camera turn since the last frame, radians, recoil included. */
  lookDelta: { yaw: number; pitch: number };
  /** Bob, sway and tilt strength, 0..1. */
  motion: number;
  /** Light around the player. */
  light?: { color: ColorRepresentation; intensity: number };
}

/** Field of view the poses were framed for, vertical degrees. */
const FOV = 55;
/** Metres in front of the main camera at which muzzleWorld and ejectWorld place their point. */
const POINT_DEPTH = 0.8;
const DEG = Math.PI / 180;
/** Seconds between sim steps. */
const SIM_STEP = 1 / 120;
/** Floats per bone in a pose: position, quaternion, scale. */
const STRIDE = 10;
const SIDES = ['L', 'R'] as const;

// ------------------------------------------------------------------ clips

/** Reads a clip straight into a pose. The mixer isn't used: poses are blended in weapon space, which it can't do. */
class Sampler {
  readonly duration: number;
  private readonly tracks: { at: number; size: number; read: Interpolant }[] = [];
  constructor(clip: AnimationClip, bones: ReadonlyMap<string, number>) {
    this.duration = clip.duration;
    for (const track of clip.tracks) {
      const dot = track.name.lastIndexOf('.');
      const bone = bones.get(track.name.slice(0, dot));
      const offset = { position: 0, quaternion: 3, scale: 7 }[track.name.slice(dot + 1)];
      if (bone === undefined || offset === undefined) continue;
      // Three attaches this to every track; its typings leave it out.
      const read = (track as unknown as { createInterpolant(result?: Float32Array): Interpolant }).createInterpolant();
      this.tracks.push({ at: bone * STRIDE + offset, size: track.getValueSize(), read });
    }
  }
  sample(time: number, out: Float32Array) {
    for (const t of this.tracks) {
      const v = t.read.evaluate(time) as ArrayLike<number>;
      for (let i = 0; i < t.size; i++) out[t.at + i] = v[i];
    }
  }
}

const m1 = new Matrix4(), m2 = new Matrix4(), m3 = new Matrix4();
const p1 = new Vector3(), p2 = new Vector3(), p3 = new Vector3(), p4 = new Vector3(), p5 = new Vector3();
const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), q4 = new Quaternion();
const one = new Vector3(1, 1, 1), scale = new Vector3(), euler = new Euler();
const FORWARD = new Vector3(0, 0, -1);

const readPos = (p: Float32Array, i: number, out: Vector3) => out.fromArray(p, i * STRIDE);
const readRot = (p: Float32Array, i: number, out: Quaternion) => out.fromArray(p, i * STRIDE + 3);
const local = (p: Float32Array, i: number, out: Matrix4) => out.compose(readPos(p, i, p5), readRot(p, i, q4), scale.fromArray(p, i * STRIDE + 7));

interface Arm { upper: number; fore: number; hand: number }

/** One weapon model with its hands, or the plate with the hands that put it in. */
class Model {
  readonly root: Object3D;
  readonly muzzle: Object3D | null;
  readonly eject: Object3D | null;
  private readonly clips = new Map<string, Sampler>();
  private readonly bones: Object3D[] = [];
  private readonly weapon: number;
  private readonly arms: Arm[];
  private readonly rest: Float32Array;
  /** The pose on screen, and the one being blended away from. */
  private readonly pose: Float32Array;
  private readonly from: Float32Array;
  private readonly other: Float32Array;
  private fade = 0;
  private fadeLeft = 0;
  /** Sight line in weapon space: a point on it and its direction. */
  private readonly sight = new Vector3();
  private readonly sightDir = new Vector3(0, 0, -1);
  private readonly brass: Object3D[];
  private readonly rootBone: Matrix4;
  private readonly aims: boolean;

  constructor(readonly id: ModelId, scene: Object3D, clips: AnimationClip[]) {
    this.root = scene;
    this.root.matrixAutoUpdate = false;
    let top: Object3D | null = null;
    scene.traverse((o) => {
      const mesh = o as Mesh;
      // The skin is posed far from its bind bounds.
      if (mesh.isMesh) mesh.frustumCulled = false;
      if (o.name === 'root') top = o;
    });
    const index = new Map<string, number>();
    top!.traverse((o) => {
      if (o === top) return;
      index.set(o.name, this.bones.length);
      this.bones.push(o);
    });
    // Spent brass is thrown by the world effects, which let it land. The model's own copy would double it.
    this.brass = this.bones.filter((o) => o.parent === top && /^(case\d|hull)$/.test(o.name));
    for (const c of clips) this.clips.set(c.name.slice(c.name.indexOf('_') + 1), new Sampler(c, index));
    this.weapon = index.get('weapon')!;
    this.arms = SIDES.map((s) => ({ upper: index.get(`upper_arm${s}`)!, fore: index.get(`forearm${s}`)!, hand: index.get(`hand${s}`)! }));
    this.rest = new Float32Array(this.bones.length * STRIDE);
    this.bones.forEach((b, i) => {
      b.position.toArray(this.rest, i * STRIDE);
      b.quaternion.toArray(this.rest, i * STRIDE + 3);
      b.scale.toArray(this.rest, i * STRIDE + 7);
    });
    this.pose = this.rest.slice();
    this.from = this.rest.slice();
    this.other = this.rest.slice();
    this.muzzle = scene.getObjectByName('muzzle') ?? null;
    this.eject = scene.getObjectByName('bolt') ?? scene.getObjectByName('cylinder') ?? null;
    scene.updateMatrixWorld(true);
    // 'root' only turns Blender's axes. Everything above it is the identity.
    this.rootBone = top!.matrixWorld.clone();
    this.aims = this.clips.has('Ads');
    if (this.aims) {
      this.clips.get('Ads')!.sample(0, this.pose);
      this.weaponMatrix(this.pose, m1).invert();
      this.sight.set(0, 0, 0).applyMatrix4(m1);
      this.sightDir.set(0, 0, -1).transformDirection(m1);
    }
  }

  /** Weapon bone to eye space, for a pose. */
  private weaponMatrix(p: Float32Array, out: Matrix4) {
    return out.multiplyMatrices(this.rootBone, local(p, this.weapon, m3));
  }

  /** Start blending from what is on screen. */
  blendFrom(seconds: number) {
    this.from.set(this.pose);
    this.fade = this.fadeLeft = seconds;
  }

  /** Poses the bones. `aim` 0..1 blends the clip with its aimed twin. */
  update(clip: string, time: number, loop: boolean, aim: number, dt: number) {
    const base = this.clips.get(clip) ?? this.clips.get('Idle')!;
    const at = loop ? time % base.duration : Math.min(time, base.duration);
    const twin = this.aims && aim > 0 ? this.clips.get(AIMED_CLIPS[clip] ?? '') : undefined;
    this.pose.set(this.rest);
    if (twin && aim >= 1) twin.sample(at, this.pose);
    else {
      base.sample(at, this.pose);
      if (twin) {
        this.other.set(this.rest);
        twin.sample(at, this.other);
        this.mix(this.pose, this.other, aim, this.pose);
      }
    }
    if (this.fadeLeft > 0) {
      this.mix(this.from, this.pose, smooth(1 - this.fadeLeft / this.fade), this.pose);
      this.fadeLeft -= dt;
    }
    this.bones.forEach((b, i) => {
      b.position.fromArray(this.pose, i * STRIDE);
      b.quaternion.fromArray(this.pose, i * STRIDE + 3);
      b.scale.fromArray(this.pose, i * STRIDE + 7);
    });
    for (const b of this.brass) b.scale.setScalar(1e-3);
  }

  /**
   * Blends two poses. Joint angles alone would let the hands slide off the gun halfway, so each hand is blended relative
   * to the weapon and the arm is bent to reach it.
   */
  private mix(a: Float32Array, b: Float32Array, k: number, out: Float32Array) {
    const hands = this.arms.map((arm) => {
      const rel = (p: Float32Array, pos: Vector3, rot: Quaternion) => {
        this.chain(p, arm, m1);
        local(p, this.weapon, m2).invert().multiply(m1).decompose(pos, rot, scale);
      };
      const pos = new Vector3(), rot = new Quaternion();
      rel(a, pos, rot);
      rel(b, p1, q1);
      pos.lerp(p1, k);
      rot.slerp(q1, k);
      return { pos, rot };
    });
    for (let i = 0; i < this.bones.length; i++) {
      const o = i * STRIDE;
      readRot(a, i, q1).slerp(readRot(b, i, q2), k);
      for (let c = 0; c < 3; c++) {
        out[o + c] = lerp(a[o + c], b[o + c], k);
        out[o + 7 + c] = lerp(a[o + 7 + c], b[o + 7 + c], k);
      }
      q1.toArray(out, o + 3);
    }
    local(out, this.weapon, m2);
    this.arms.forEach((arm, i) => this.reach(out, arm, hands[i], m2));
  }

  /** Hand bone relative to 'root'. */
  private chain(p: Float32Array, arm: Arm, out: Matrix4) {
    local(p, arm.upper, out);
    out.multiply(local(p, arm.fore, m3));
    return out.multiply(local(p, arm.hand, m3));
  }

  /** Two-bone reach: puts the hand at its place on the weapon and keeps the elbow on the side it is on. */
  private reach(p: Float32Array, arm: Arm, hand: { pos: Vector3; rot: Quaternion }, weapon: Matrix4) {
    const target = p1.copy(hand.pos).applyMatrix4(weapon);
    const shoulder = readPos(p, arm.upper, p2);
    const upperRot = readRot(p, arm.upper, q1);
    const elbow = readPos(p, arm.fore, p3).applyQuaternion(upperRot);
    const upperLen = elbow.length();
    const foreLen = Math.hypot(p[arm.hand * STRIDE], p[arm.hand * STRIDE + 1], p[arm.hand * STRIDE + 2]);
    const to = target.sub(shoulder);
    const dist = clamp(to.length(), Math.abs(upperLen - foreLen) + 1e-4, upperLen + foreLen - 1e-4);
    to.normalize();
    // Elbow by the law of cosines, in the plane it already bends in.
    const cos = clamp((upperLen * upperLen + dist * dist - foreLen * foreLen) / (2 * upperLen * dist), -1, 1);
    const side = p4.copy(elbow).addScaledVector(to, -elbow.dot(to)).normalize();
    const bent = side.multiplyScalar(upperLen * Math.sqrt(1 - cos * cos)).addScaledVector(to, upperLen * cos);
    const foreRot = q3.multiplyQuaternions(upperRot, readRot(p, arm.fore, q2));

    q2.setFromUnitVectors(p5.copy(elbow).normalize(), scale.copy(bent).normalize());
    const upperNew = q2.multiply(upperRot);
    const foreDir = readPos(p, arm.hand, p5).applyQuaternion(foreRot).normalize();
    const foreTo = scale.copy(to).multiplyScalar(dist).sub(bent).normalize();
    const foreNew = q4.setFromUnitVectors(foreDir, foreTo).multiply(foreRot);
    const weaponRot = q1.setFromRotationMatrix(weapon);
    const handNew = weaponRot.multiply(hand.rot);

    upperNew.toArray(p, arm.upper * STRIDE + 3);
    const foreLocal = upperNew.invert().multiply(foreNew);
    foreLocal.toArray(p, arm.fore * STRIDE + 3);
    foreNew.invert().multiply(handNew).toArray(p, arm.hand * STRIDE + 3);
  }

  /**
   * How to move the model so its sights sit on the centre of the view. The fire clips kick the gun off the sight line; this
   * takes that out and leaves the kick along the barrel and the roll.
   */
  sightCorrection(strength: number, out: Matrix4) {
    if (!this.aims || strength <= 0) return out.identity();
    this.weaponMatrix(this.pose, m1);
    const point = p1.copy(this.sight).applyMatrix4(m1);
    const dir = p2.copy(this.sightDir).transformDirection(m1);
    const turn = q1.setFromUnitVectors(dir, FORWARD);
    p3.copy(point).applyQuaternion(turn);
    q2.identity().slerp(turn, strength);
    // At full strength the sight point lands on the axis at the depth it had.
    p4.copy(point).applyQuaternion(q2).negate().add(point);
    p4.x -= point.x * strength;
    p4.y -= point.y * strength;
    return out.compose(p4, q2, one);
  }
}

// ------------------------------------------------------------------ leg

/** The player's kicking leg. It has one clip, timed by the kick, and is hidden the rest of the time. */
class Leg {
  private readonly bones: Object3D[] = [];
  private readonly clip: Sampler;
  private readonly pose: Float32Array;
  /** Seconds into the kick, smoothed between sim steps. */
  time = Infinity;

  constructor(readonly root: Object3D, clip: AnimationClip) {
    const index = new Map<string, number>();
    root.traverse((o) => {
      // The skin is posed far from its bind bounds.
      if ((o as Mesh).isMesh) o.frustumCulled = false;
      if (!(o as Bone).isBone) return;
      index.set(o.name, this.bones.length);
      this.bones.push(o);
    });
    this.pose = new Float32Array(this.bones.length * STRIDE);
    this.bones.forEach((b, i) => {
      b.position.toArray(this.pose, i * STRIDE);
      b.quaternion.toArray(this.pose, i * STRIDE + 3);
      b.scale.toArray(this.pose, i * STRIDE + 7);
    });
    this.clip = new Sampler(clip, index);
    root.visible = false;
  }

  /** `kickTime` is the sim's, which moves in steps and stands still while a hit freezes the picture. */
  update(kickTime: number, dt: number) {
    this.time = kickTime < KICK.gunDown ? clamp(this.time + dt, kickTime - SIM_STEP, kickTime + SIM_STEP) : Infinity;
    this.root.visible = this.time < this.clip.duration;
    if (!this.root.visible) return;
    this.clip.sample(Math.max(0, this.time), this.pose);
    this.bones.forEach((b, i) => {
      b.position.fromArray(this.pose, i * STRIDE);
      b.quaternion.fromArray(this.pose, i * STRIDE + 3);
      b.scale.fromArray(this.pose, i * STRIDE + 7);
    });
  }
}

// ------------------------------------------------------------------ viewmodels

/** First-person weapons: own scene and camera, drawn over the world after clearing depth. */
export class Viewmodels {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 16 / 9, 0.01, 10);
  private readonly models = new Map<ModelId, Model>();
  private shown: Model | null = null;
  private leg: Leg | null = null;
  private seq = -1;
  /** Smoothed clip time between sim steps. */
  private time = 0;

  private readonly hemi = new HemisphereLight(0xaab4cc, 0x3a322e, 0.8);
  private readonly key = new DirectionalLight(0xffe9cf, 1.6);
  private readonly flashLight = new PointLight(0xffa040, 0, 4);
  private readonly hemiBase = this.hemi.color.clone();
  private readonly keyBase = this.key.color.clone();
  private readonly tint = new Color();
  private shots = 0;
  private flash = 0;

  private readonly sum = [0, 0, 0, 0, 0, 0];
  private readonly posed = Array.from({ length: 6 }, () => new Spring(VIEW.poseSpring.rate, VIEW.poseSpring.damping));
  private readonly swayYaw = new Spring(VIEW.sway.rate, VIEW.sway.damping);
  private readonly swayPitch = new Spring(VIEW.sway.rate, VIEW.sway.damping);
  private readonly lift = new Spring(VIEW.fall.rate, VIEW.fall.damping);
  private readonly kickBack = new Spring(VIEW.kickSpring.rate, VIEW.kickSpring.damping);
  private readonly kickUp = new Spring(VIEW.kickSpring.rate, VIEW.kickSpring.damping);
  private readonly kickRoll = new Spring(VIEW.kickSpring.rate, VIEW.kickSpring.damping);
  private readonly swing = new Spring(18, 0.9);
  private bob = 0;
  private run = 0;
  private wasGrounded = true;
  private fallSpeed = 0;

  private readonly layer = new Matrix4();
  private readonly fix = new Matrix4();
  private readonly pos = new Vector3();
  private readonly rot = new Quaternion();
  private readonly pivot = new Vector3(...VIEW.pivot);

  constructor() {
    this.key.position.set(-0.6, 1, 0.5);
    this.key.target.position.set(0.1, -0.1, -0.5);
    this.scene.add(this.hemi, this.key, this.key.target, this.flashLight, this.camera);
  }

  async load(baseUrl: string) {
    const loader = new GLTFLoader();
    const read = async (name: string) => {
      const gltf = await loader.loadAsync(`${baseUrl}models/${name}.glb`);
      gltf.scene.traverse((o) => {
        const mat = (o as Mesh).material as (Material & { map?: Texture | null; emissiveMap?: Texture | null }) | undefined;
        for (const t of [mat?.map, mat?.emissiveMap]) {
          if (!t) continue;
          t.magFilter = NearestFilter;
          t.minFilter = NearestMipmapLinearFilter;
        }
      });
      return gltf;
    };
    const guns = ([...WEAPON_IDS, 'plate'] as const).map(async (id) => {
      const gltf = await read(id);
      const model = new Model(id, gltf.scene, gltf.animations);
      model.root.visible = false;
      this.scene.add(model.root);
      this.models.set(id, model);
    });
    const kick = read('leg').then((gltf) => {
      this.leg = new Leg(gltf.scene, gltf.animations[0]);
      this.scene.add(this.leg.root);
    });
    await Promise.all([...guns, kick]);
  }

  /** The weapon alone, without hands or loose rounds, for lying on the ground and for its icon. Points along -Z. */
  still(id: ModelId): { geometry: BufferGeometry; material: MeshLambertMaterial } {
    let skin: SkinnedMesh | undefined;
    this.models.get(id)!.root.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh && o.name.endsWith('_Weapon')) skin = o as SkinnedMesh;
    });
    const { geometry, skeleton, material } = skin!;
    const part = skeleton.bones.map((b) => {
      for (let o: Object3D | null = b; o; o = o.parent) if (o.name === 'weapon') return true;
      return false;
    });
    const bones = geometry.attributes.skinIndex, index = geometry.index!, keep: number[] = [];
    for (let i = 0; i < index.count; i += 3) if (part[bones.getX(index.getX(i))]) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    const shape = new BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) shape.setAttribute(name, geometry.attributes[name]);
    shape.setIndex(keep);
    const { map } = material as MeshLambertMaterial;
    return { geometry: shape, material: new MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }) };
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, state: ViewmodelState) {
    const { weapons } = state;
    const anim = weapons.anim;
    const model = this.models.get(anim.weapon);
    if (!model) return;
    // Aimed shares the ease with the pose layers, so everything arrives together. The sim's aim is linear.
    const aim = smooth(weapons.aim);
    this.clock(anim, dt);
    if (anim.seq !== this.seq) {
      this.seq = anim.seq;
      if (this.shown !== model) {
        if (this.shown) this.shown.root.visible = false;
        model.root.visible = true;
        this.shown = model;
      } else if (anim.fade > 0) model.blendFrom(anim.fade);
    }
    model.update(anim.clip, this.time, anim.loop, aim, dt);

    this.leg?.update(weapons.kickTime, dt);
    this.layers(dt, state, aim);
    model.root.matrix.multiplyMatrices(this.layer, model.sightCorrection(aim, this.fix));
    model.root.matrixWorldNeedsUpdate = true;
    model.root.updateMatrixWorld(true);
    this.lights(dt, state, model);
  }

  /** The sim moves clip time in steps. Run it smoothly between them, never more than a step away from the truth. */
  private clock(anim: WeaponAnim, dt: number) {
    const step = anim.rate * SIM_STEP;
    this.time = anim.seq !== this.seq ? anim.time : clamp(this.time + dt * anim.rate, anim.time - step, anim.time + step);
  }

  /** Procedural motion on top of the clips, into this.layer. Springs everywhere, so states can change at any time. */
  private layers(dt: number, { weapons, player, lookDelta, motion }: ViewmodelState, aim: number) {
    const id = weapons.anim.weapon;
    const free = 1 - aim;
    const s = this.sum.fill(0);
    const add = (p: Pose, k: number) => { for (let i = 0; i < 6; i++) s[i] += p[i] * k; };

    // The gun may fire once `lowered` is 0, so the pose follows it instead of the sprint flag.
    const low = smooth(weapons.lowered) * (weapons.reloading > 0 || weapons.switching ? 0.35 : 1);
    // The plate is held up in front at any pace.
    if (id !== 'plate') add(player.tacSprint ? VIEW.poses.tac[id] : VIEW.poses.sprint[id], low);
    if (player.state === 'slide') add(VIEW.poses.slide, 1);
    else if (player.state === 'mantle') add(VIEW.poses.mantle, 1);
    else if (player.state === 'air') add(VIEW.poses.air, 1);
    else if (player.crouching) add(VIEW.poses.crouch, 1);
    for (let i = 0; i < 6; i++) s[i] = this.posed[i].update(s[i] * free, dt);

    // Out of the leg's way during a kick, aimed or not. Timed instead of sprung: it is back up when it may fire.
    const kick = this.leg?.time ?? Infinity;
    if (kick < KICK.gunDown) {
      const { gun, blade, down, up } = VIEW.kickLower;
      add(id === 'machete' ? blade : gun, smooth(Math.min(kick / down, (KICK.gunDown - kick) / up)));
    }

    // Turning: the gun trails behind the view.
    const w = VIEW.sway;
    const rate = dt > 1e-5 ? motion / dt : 0;
    const yaw = this.swayYaw.update(clamp(lookDelta.yaw * rate, -w.max, w.max), dt) * free;
    const pitch = this.swayPitch.update(clamp(lookDelta.pitch * rate, -w.max, w.max), dt) * free;
    s[0] += yaw * w.shift;
    s[1] -= pitch * w.shift;
    s[4] -= yaw * w.turn;
    s[3] -= pitch * w.turn;
    s[5] += yaw * w.roll;

    // Steps: a figure of eight on the player's step cycle.
    const ease = 1 - Math.exp(-10 * dt);
    this.bob += (player.bobAmount - this.bob) * ease;
    this.run += ((player.sprinting ? 1 : 0) - this.run) * ease;
    const strength = this.bob * motion * free;
    const { walk, run } = VIEW.bob;
    const phase = player.bobPhase * Math.PI * 2;
    const side = Math.sin(phase) * strength;
    s[0] += side * lerp(walk.x, run.x, this.run);
    s[1] -= Math.abs(Math.cos(phase)) * strength * lerp(walk.y, run.y, this.run);
    s[5] -= side * lerp(walk.roll, run.roll, this.run);
    s[4] -= side * lerp(walk.yaw, run.yaw, this.run);

    // Falling lifts the gun, landing knocks it down.
    const f = VIEW.fall;
    if (player.grounded && !this.wasGrounded) this.lift.v -= Math.min(this.fallSpeed, 14) * f.land * motion;
    this.wasGrounded = player.grounded;
    this.fallSpeed = Math.max(0, -player.vel.y);
    s[1] += this.lift.update(player.grounded ? 0 : clamp(-player.vel.y * f.lift, -f.max, f.max) * motion, dt) * free;

    // Shots: a shove on springs, weaker when aimed so the sights stay usable.
    if (weapons.shots !== this.shots) {
      const [back, up, roll] = VIEW.kick[weapons.current];
      const flip = weapons.shots % 2 ? 1 : -1;
      this.kickBack.v += back;
      this.kickUp.v += up;
      this.kickRoll.v += roll * flip;
      this.flash = id === 'machete' ? 0 : 1;
      this.shots = weapons.shots;
    }
    s[2] += this.kickBack.update(0, dt) * lerp(1, 0.6, aim);
    const share = lerp(1, VIEW.kickAimed, aim);
    s[3] += this.kickUp.update(0, dt) * share;
    s[5] += this.kickRoll.update(0, dt) * share;

    // There is one swing clip. The back swing leans the other way.
    const swinging = id === 'machete' && weapons.anim.clip === 'Swing';
    s[5] += this.swing.update(swinging && weapons.swingSide < 0 ? 24 : 0, dt);

    // Turn about the grip.
    this.rot.setFromEuler(euler.set(s[3] * DEG, s[4] * DEG, s[5] * DEG, 'YXZ'));
    this.pos.copy(this.pivot).applyQuaternion(this.rot).negate().add(this.pivot);
    this.pos.x += s[0];
    this.pos.y += s[1];
    this.pos.z += s[2];
    this.layer.compose(this.pos, this.rot, one);
  }

  private lights(dt: number, { light }: ViewmodelState, model: Model) {
    if (light) {
      this.tint.set(light.color).multiplyScalar(light.intensity);
      this.hemi.color.copy(this.hemiBase).multiply(this.tint);
      this.key.color.copy(this.keyBase).multiply(this.tint);
    }
    this.flash = Math.max(0, this.flash - dt / VIEW.flash.time);
    this.flashLight.intensity = VIEW.flash.power * this.flash;
    if (this.flash > 0 && model.muzzle) model.muzzle.getWorldPosition(this.flashLight.position);
  }

  /** World point that lines up on screen with the muzzle. The two cameras have different fields of view. */
  muzzleWorld(main: Camera, out: Vector3): Vector3 {
    return this.toWorld(this.shown?.muzzle ?? null, main, out);
  }

  /** The same for the place casings leave the gun. */
  ejectWorld(main: Camera, out: Vector3): Vector3 {
    return this.toWorld(this.shown?.eject ?? null, main, out);
  }

  private toWorld(from: Object3D | null, main: Camera, out: Vector3): Vector3 {
    if (from) from.getWorldPosition(out).project(this.camera);
    else out.set(0.2, -0.3, 0);
    const eye = p1.setFromMatrixPosition(main.matrixWorld);
    const forward = p2.setFromMatrixColumn(main.matrixWorld, 2).negate();
    out.z = 0.5;
    out.unproject(main).sub(eye).normalize();
    return out.multiplyScalar(POINT_DEPTH / Math.max(0.2, out.dot(forward))).add(eye);
  }
}

