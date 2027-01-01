import {
  AnimationMixer, BoxGeometry, CylinderGeometry, Frustum, Group, LoopOnce, LoopRepeat, Matrix4, Mesh, MeshLambertMaterial, Sphere, Vector3,
  type AnimationAction, type AnimationClip, type Camera, type MeshStandardMaterial, type Object3D, type SkinnedMesh, type Texture,
} from 'three';
import type { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { damp, smooth } from '../core/math';
import { FX, SHADOW_REACH } from '../data/fx';
import { HUMAN_GUNS } from '../data/humans';
import { ANIM_FADE, ENEMY_KINDS, type EnemyKind } from '../data/enemies';
import { TURRET } from '../data/targets';
import type { Sim } from '../sim/sim';
import type { Actor } from '../sim/types';
import { addGore } from './grime';

/** Share of a human's texture that each look takes. */
const LOOK = 0.25;
/** The Gangster's second look wears jeans. Every other part of a model's name that starts with Gun is a gun. */
const JEANS_LOOK = 1;
/** Pictures shifted to each look, shared by all bodies. */
const looks = new Map<string, Texture>();
function shifted(map: Texture, look: number): Texture {
  const key = `${map.uuid} ${look}`;
  let t = looks.get(key);
  if (!t) {
    t = map.clone();
    t.offset.x = look * LOOK;
    looks.set(key, t);
  }
  return t;
}

/** Holds any pose of any body, lying down, thrown back or with the blade raised: metres above its feet, and radius. */
const BOUNDS = { up: 0.9, radius: 1.9 };
/** Long enough for every blend to be over. */
const SETTLED = 1;

/** A rigged body that follows an ActorAnim. */
class Body {
  readonly root: Object3D;
  /** The last frame in which its actor was still there. */
  frame = 0;
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private current?: AnimationAction;
  private seq = -1;
  private pace = 1;
  private target!: Actor;
  private fullHp = 1;
  /** Parts of a human that depend on what he carries and wears. */
  private readonly parts: Mesh[] = [];
  private flash?: Object3D;
  private skin?: { material: MeshLambertMaterial; map: Texture }[];
  /** How bloody it is. Its own copy of the material carries it, still one program for everybody. */
  private readonly gore = { value: 0 };

  constructor(readonly model: EnemyKind, gltf: GLTF) {
    this.root = clone(gltf.scene);
    this.root.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = o.receiveShadow = true;
        // The files ask for a physical material. Skin and cloth are matt, so the plain one looks alike and costs far less near lamps.
        const { map, color, emissive, emissiveMap, emissiveIntensity, vertexColors, side, alphaTest } = (o as Mesh).material as MeshStandardMaterial;
        const skin = new MeshLambertMaterial({ map, color, emissive, emissiveMap, emissiveIntensity, vertexColors, side, alphaTest });
        addGore(skin, this.gore);
        (o as Mesh).material = skin;
        if (/_(Gun|Jeans|Look)/.test(o.name)) this.parts.push(o as Mesh);
        if (o.name.endsWith('_Flash')) this.flash = o;
        if ((o as SkinnedMesh).isSkinnedMesh && map) (this.skin ??= []).push({ material: skin, map });
        // Animated poses leave the bind-pose bounds.
        if ((o as SkinnedMesh).isSkinnedMesh) (o as SkinnedMesh).boundingSphere = new Sphere(new Vector3(0, BOUNDS.up, 0), BOUNDS.radius);
      }
    });
    this.mixer = new AnimationMixer(this.root);
    for (const clip of gltf.animations) this.add(clip);
  }

  /** He has a gun in his hands. */
  private armed = false;

  /** Bodies are reused, so an enemy appearing costs nothing. */
  follow(target: Actor) {
    this.target = target;
    this.fullHp = target.hp;
    this.gore.value = 0;
    this.seq = -1;
    this.current = undefined;
    this.mixer.stopAllAction();
    const { dress } = target;
    this.armed = !!dress;
    if (!dress) return;
    // Look0 to Look2 are what each of the Militia wears on top. GunSmg, GunShotgun and GunShotgunPump, GunRevolver, GunRifle and GunRifleBolt.
    const gun = `_gun${dress.gun}`;
    for (const p of this.parts) {
      p.visible = /_Jeans/.test(p.name) ? dress.look === JEANS_LOOK
        : /_Look/.test(p.name) ? p.name.includes(`_Look${dress.look}`) : p.name.toLowerCase().includes(gun);
    }
    for (const s of this.skin ?? []) s.material.map = shifted(s.map, dress.look);
  }

  private add(clip: AnimationClip) {
    this.actions.set(clip.name.slice(clip.name.indexOf('_') + 1), this.mixer.clipAction(clip));
  }

  /** The gun he dropped lies beside him now. */
  private disarm() {
    this.armed = false;
    if (!HUMAN_GUNS[this.target.dress!.gun].drops) return;
    for (const p of this.parts) if (/_Gun/.test(p.name)) p.visible = false;
  }

  update(dt: number) {
    const a = this.target.anim!;
    if (this.armed && !this.target.alive) this.disarm();
    // Dummies get up again, clean.
    const hurt = this.target.alive ? 1 - this.target.hp / this.fullHp : 1;
    this.gore.value = hurt <= 0 ? 0 : damp(this.gore.value, hurt * FX.blood.gore, 9, dt);
    if (a.seq !== this.seq) {
      this.seq = a.seq;
      const next = this.actions.get(a.clip) ?? this.actions.get('Idle')!;
      next.reset().setLoop(a.loop ? LoopRepeat : LoopOnce, Infinity);
      next.clampWhenFinished = true;
      next.play();
      // Left behind, it runs on at its own pace while it fades.
      if (this.current) this.current.timeScale = this.pace;
      if (this.current && this.current !== next) next.crossFadeFrom(this.current, a.loop ? ANIM_FADE.loop : ANIM_FADE.reaction, false);
      this.current = next;
    }
    // The sim keeps the time. A clock of our own would drift from the hitboxes with every freeze and dropped frame.
    const now = this.current!, { duration } = now.getClip();
    now.timeScale = 0;
    now.time = a.loop ? a.time % duration : Math.min(a.time, duration);
    this.pace = a.speed;
    this.mixer.update(dt);
    // Its bone shrinks to nothing between shots. Drawn anyway, it would cost as much as the whole man.
    if (this.flash) this.flash.visible = this.flash.parent!.scale.x > 0.01;
  }
}

export type Models = Map<EnemyKind, GLTF>;

export async function loadModels(loader: GLTFLoader, base: string): Promise<Models> {
  return new Map(await Promise.all(ENEMY_KINDS.map(async (k) => [k, await loader.loadAsync(`${base}models/${k}.glb`)] as const)));
}

/** Draws every actor in the sim. */
export class ActorViews {
  private readonly bodies = new Map<number, Body>();
  private readonly plates = new Map<number, { root: Group; hinge: Group; flash: number; drop: number; mat: MeshLambertMaterial }>();
  private readonly turrets: { root: Group; mat: MeshLambertMaterial }[] = [];
  private readonly spare: Body[] = [];
  private frame = 0;
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly bounds = new Sphere(new Vector3(), BOUNDS.radius);

  constructor(private readonly scene: Object3D, private readonly models: Models, sim: Sim, private readonly steel: Texture) {
    for (const t of sim.turrets) {
      const mat = new MeshLambertMaterial({ map: steel, emissive: 0xff5a1f, emissiveIntensity: 0 });
      const root = new Group();
      const body = new Mesh(new BoxGeometry(0.34, 0.3, 0.5), mat);
      const barrel = new Mesh(new CylinderGeometry(0.05, 0.05, 0.7, 6).rotateX(Math.PI / 2).translate(0, 0, 0.55), mat);
      const post = new Mesh(new BoxGeometry(0.14, TURRET.height, 0.14), new MeshLambertMaterial({ map: steel }));
      post.position.set(t.pos.x, t.pos.y - TURRET.height / 2, t.pos.z);
      root.position.copy(t.pos);
      root.add(body, barrel);
      this.scene.add(root, post);
      this.turrets.push({ root, mat });
    }
  }

  private makePlate(steel: Texture) {
    const mat = new MeshLambertMaterial({ map: steel });
    const root = new Group();
    const hinge = new Group();
    const part = (g: BoxGeometry | CylinderGeometry, y: number) => {
      const m = new Mesh(g, mat);
      m.position.y = y;
      m.castShadow = true;
      hinge.add(m);
      return m;
    };
    part(new BoxGeometry(0.5, 0.8, 0.04), 1.05);
    part(new BoxGeometry(0.24, 0.6, 0.04), 0.35);
    part(new CylinderGeometry(0.15, 0.15, 0.04, 8), 1.58).rotation.x = Math.PI / 2;
    root.add(hinge);
    this.scene.add(root);
    return { root, hinge, flash: 0, drop: 0, mat };
  }

  private show(a: Actor) {
    if (a.kind === 'plate') {
      this.plates.set(a.id, this.makePlate(this.steel));
      return;
    }
    // Dummies borrow the Possessed's body.
    const model = a.kind === 'dummy' ? 'possessed' : a.kind as EnemyKind;
    const i = this.spare.findIndex((b) => b.model === model);
    const body = i >= 0 ? this.spare.splice(i, 1)[0] : new Body(model, this.models.get(model)!);
    body.follow(a);
    this.bodies.set(a.id, body);
  }

  /** Brief flash on whatever was just hit. */
  hit(id: number) {
    const p = this.plates.get(id);
    if (p) p.flash = 1;
  }

  /** Is it in view, or could at least its shadow be? */
  private matters(a: Actor, eye: Vector3, sight: number): boolean {
    const far = Math.hypot(a.pos.x - eye.x, a.pos.z - eye.z);
    if (far >= sight) return false;
    this.bounds.center.set(a.pos.x, a.pos.y + BOUNDS.up, a.pos.z);
    return far < SHADOW_REACH || this.frustum.intersectsSphere(this.bounds);
  }

  /** `alpha`: how far this frame is from the previous sim step to the last one. `sight`: nobody can be seen from farther away. */
  update(dt: number, sim: Sim, alpha: number, camera: Camera, sight: number) {
    const eye = camera.position;
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.turrets.forEach(({ root, mat }, i) => {
      const t = sim.turrets[i];
      if (t.warmth > 0) root.lookAt(t.aim);
      mat.emissiveIntensity = t.warmth * 0.9;
    });
    this.frame++;
    for (const { id } of sim.actors) {
      const b = this.bodies.get(id);
      if (b) b.frame = this.frame;
    }
    // First of all, so that those who appear can have their bodies.
    for (const [id, body] of this.bodies) {
      if (body.frame === this.frame) continue;
      this.scene.remove(body.root);
      this.bodies.delete(id);
      this.spare.push(body);
    }
    for (const t of sim.actors) {
      if (!this.bodies.has(t.id) && !this.plates.has(t.id)) this.show(t);
      const b = this.bodies.get(t.id);
      const p = this.plates.get(t.id);
      const root = b?.root ?? p?.root;
      if (!root) continue;
      let back = false;
      if (b) {
        // On a large map most bodies are out of view. Even invisible, their bones would be worked out as long as they are in the scene.
        if (!this.matters(t, eye, sight)) {
          root.removeFromParent();
          continue;
        }
        back = !root.parent;
        if (back) this.scene.add(root);
      }
      root.position.lerpVectors(t.prevPos, t.pos, alpha);
      // Character models face +Z; yaw 0 looks along -Z.
      root.rotation.y = b ? t.yaw + Math.PI : t.yaw;
      if (b) {
        // Whatever it was doing before it left is long over.
        b.update(back ? SETTLED : dt);
      } else if (p) {
        p.drop = damp(p.drop, t.alive ? 0 : 1, t.alive ? 9 : 16, dt);
        p.hinge.rotation.x = -smooth(p.drop) * 1.5;
        p.flash = Math.max(0, p.flash - dt * 6);
        p.mat.emissive.setScalar(p.flash * 0.6);
      }
    }
  }
}
