import {
  AnimationMixer, BoxGeometry, CylinderGeometry, Group, LoopOnce, LoopRepeat, Mesh, MeshLambertMaterial, type AnimationAction,
  type AnimationClip, type Object3D, type Scene, type Texture,
} from 'three';
import type { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { damp, smooth } from '../core/math';
import { TURRET } from '../data/targets';
import type { Sim } from '../sim/sim';
import type { Target } from '../sim/targets';

const FADE = 0.08;

/** A rigged body that follows an ActorAnim. */
class Body {
  readonly root: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private current?: AnimationAction;
  private seq = -1;

  constructor(gltf: GLTF, private readonly target: Target) {
    this.root = clone(gltf.scene);
    this.root.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = o.receiveShadow = true;
        // Animated poses leave the bind-pose bounds.
        o.frustumCulled = false;
      }
    });
    this.mixer = new AnimationMixer(this.root);
    for (const clip of gltf.animations) this.add(clip);
  }

  private add(clip: AnimationClip) {
    this.actions.set(clip.name.slice(clip.name.indexOf('_') + 1), this.mixer.clipAction(clip));
  }

  update(dt: number) {
    const a = this.target.anim;
    if (a.seq !== this.seq) {
      this.seq = a.seq;
      const next = this.actions.get(a.clip) ?? this.actions.get('Idle')!;
      next.reset().setLoop(a.loop ? LoopRepeat : LoopOnce, Infinity);
      next.clampWhenFinished = true;
      next.timeScale = a.speed;
      next.play();
      if (this.current && this.current !== next) next.crossFadeFrom(this.current, FADE, false);
      this.current = next;
    }
    this.mixer.update(dt);
  }
}

/** Draws every actor in the sim. */
export class ActorViews {
  private readonly bodies = new Map<number, Body>();
  private readonly plates = new Map<number, { root: Group; hinge: Group; flash: number; drop: number; mat: MeshLambertMaterial }>();
  private readonly turrets: { root: Group; mat: MeshLambertMaterial }[] = [];
  private readonly models = new Map<string, GLTF>();

  constructor(private readonly scene: Scene) {}

  async load(loader: GLTFLoader, base: string) {
    this.models.set('possessed', await loader.loadAsync(`${base}models/possessed.glb`));
  }

  build(sim: Sim, steel: Texture) {
    this.clear();
    for (const t of sim.actors) {
      if (t.kind === 'plate') this.plates.set(t.id, this.makePlate(steel));
      else {
        const b = new Body(this.models.get('possessed')!, t);
        this.bodies.set(t.id, b);
        this.scene.add(b.root);
      }
    }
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

  /** Brief flash on whatever was just hit. */
  hit(id: number) {
    const p = this.plates.get(id);
    if (p) p.flash = 1;
  }

  update(dt: number, sim: Sim) {
    this.turrets.forEach(({ root, mat }, i) => {
      const t = sim.turrets[i];
      if (t.warmth > 0) root.lookAt(t.aim);
      mat.emissiveIntensity = t.warmth * 0.9;
    });
    for (const t of sim.actors) {
      const b = this.bodies.get(t.id);
      const p = this.plates.get(t.id);
      const root = b?.root ?? p?.root;
      if (!root) continue;
      root.position.copy(t.pos);
      // Character models face +Z; yaw 0 looks along -Z.
      root.rotation.y = b ? t.yaw + Math.PI : t.yaw;
      if (b) {
        b.update(dt);
      } else if (p) {
        p.drop = damp(p.drop, t.alive ? 0 : 1, t.alive ? 9 : 16, dt);
        p.hinge.rotation.x = -smooth(p.drop) * 1.5;
        p.flash = Math.max(0, p.flash - dt * 6);
        p.mat.emissive.setScalar(p.flash * 0.6);
      }
    }
  }

  clear() {
    for (const b of this.bodies.values()) this.scene.remove(b.root);
    for (const p of this.plates.values()) this.scene.remove(p.root);
    this.bodies.clear();
    this.plates.clear();
  }
}
