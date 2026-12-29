import {
  Color, DirectionalLight, Fog, HemisphereLight, NearestFilter, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
  type Camera, type Object3D, type Texture,
} from 'three';
import type { Settings } from '../core/settings';
import { installGrade } from './grade';
import type { MapDef } from '../world/mapFormat';
import type { CollisionWorld } from '../world/trace';
import { Lamps, type LampDef } from './lamps';

const PIXEL_LINES = 400;

/** Renderer, world scene, fog, sun and lamps. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly sun = new DirectionalLight();
  readonly hemi = new HemisphereLight();
  private lamps?: Lamps;
  private quality: Settings['quality'] = 'high';
  private look: Settings['look'] = 'crisp';
  private readonly sunOffset = new Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    installGrade(this.renderer);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -26;
    cam.right = cam.top = 26;
    cam.near = 1;
    cam.far = 90;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
  }

  apply(s: Settings) {
    this.quality = s.quality;
    this.look = s.look;
    this.renderer.toneMappingExposure = s.brightness;
    const shadows = s.quality !== 'low';
    this.renderer.shadowMap.enabled = shadows;
    this.sun.castShadow = shadows;
    const size = s.quality === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.lamps?.setQuality(s.quality);
    this.resize();
  }

  /** `root`: where the map's own things go. */
  setMap(def: MapDef, world: CollisionWorld, root: Object3D = this.scene) {
    this.scene.fog = new Fog(def.fog.color, def.fog.near, def.fog.far);
    this.scene.background = new Color(def.fog.color);
    this.hemi.color.set(def.ambient.sky);
    this.hemi.groundColor.set(def.ambient.ground);
    this.hemi.intensity = def.ambient.intensity;
    this.sun.color.set(def.sun.color);
    this.sun.intensity = def.sun.intensity;
    this.sunOffset.set(...def.sun.dir).normalize().multiplyScalar(-45);
    this.lamps = new Lamps(root, def.entities.filter((e): e is LampDef => e.type === 'light'), world);
    this.lamps.setQuality(this.quality);
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    const pixel = this.look === 'pixel';
    const cap = { low: 0.8, medium: 1, high: 1.5 }[this.quality];
    this.renderer.setPixelRatio(pixel ? PIXEL_LINES / h : Math.min(devicePixelRatio, cap));
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.imageRendering = pixel ? 'pixelated' : 'auto';
  }

  update(dt: number, eye: Vector3) {
    this.sun.target.position.copy(eye).round();
    this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
    this.lamps?.update(dt, eye);
  }

  render(world: Camera, overlay?: { scene: Scene; camera: Camera }) {
    const r = this.renderer;
    r.info.reset();
    r.clear();
    r.render(this.scene, world);
    if (overlay) {
      r.clearDepth();
      r.render(overlay.scene, overlay.camera);
    }
  }
}

/** Pixel-art texture loader with a cache. */
export function textureLoader(base: string) {
  const loader = new TextureLoader();
  const cache = new Map<string, Texture>();
  return (name: string) => {
    let t = cache.get(name);
    if (!t) {
      t = loader.load(`${base}textures/${name}.png`);
      t.colorSpace = SRGBColorSpace;
      t.magFilter = NearestFilter;
      cache.set(name, t);
    }
    return t;
  };
}
