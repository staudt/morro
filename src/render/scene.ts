import {
  Color, DirectionalLight, Fog, HemisphereLight, NearestFilter, PointLight, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
  type Camera, type Texture,
} from 'three';
import type { Settings } from '../core/settings';
import { installGrade } from './grade';
import type { MapDef, MapEntity } from '../world/mapFormat';

type LightDef = Extract<MapEntity, { type: 'light' }>;
/** How many of the map's lamps are lit at once, nearest first. */
const LIGHTS = { low: 4, medium: 8, high: 12 };
const PIXEL_LINES = 400;

/** Renderer, world scene, fog, sun and a pool of lamps. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly sun = new DirectionalLight();
  readonly hemi = new HemisphereLight();
  private lamps: PointLight[] = [];
  private defs: { def: LightDef; pos: Vector3; color: Color; d: number }[] = [];
  private quality: Settings['quality'] = 'high';
  private look: Settings['look'] = 'crisp';
  private readonly sunOffset = new Vector3();
  private time = 0;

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
    this.poolLamps();
    this.resize();
  }

  setMap(def: MapDef) {
    this.scene.fog = new Fog(def.fog.color, def.fog.near, def.fog.far);
    this.scene.background = new Color(def.fog.color);
    this.hemi.color.set(def.ambient.sky);
    this.hemi.groundColor.set(def.ambient.ground);
    this.hemi.intensity = def.ambient.intensity;
    this.sun.color.set(def.sun.color);
    this.sun.intensity = def.sun.intensity;
    this.sunOffset.set(...def.sun.dir).normalize().multiplyScalar(-45);
    this.defs = def.entities.filter((e): e is LightDef => e.type === 'light')
      .map((e) => ({ def: e, pos: new Vector3(...e.at), color: new Color(e.color), d: 0 }));
    this.poolLamps();
  }

  private poolLamps() {
    const n = Math.min(LIGHTS[this.quality], this.defs.length);
    if (n === this.lamps.length) return;
    this.scene.remove(...this.lamps);
    this.lamps = Array.from({ length: n }, () => new PointLight(0xffffff, 0, 1, 1.6));
    this.scene.add(...this.lamps);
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
    this.time += dt;
    this.sun.target.position.copy(eye).round();
    this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
    for (const l of this.defs) l.d = l.pos.distanceTo(eye);
    this.defs.sort((a, b) => a.d - b.d);
    // Fade out towards the first lamp that didn't fit, so swapping lamps never pops.
    const cut = this.defs[this.lamps.length]?.d ?? Infinity;
    this.lamps.forEach((lamp, i) => {
      const { def, pos, color, d } = this.defs[i];
      const flicker = def.flicker ? 1 - def.flicker * (0.5 + 0.5 * Math.sin(this.time * 23 + i) * Math.sin(this.time * 7.3 + i * 2)) : 1;
      lamp.position.copy(pos);
      lamp.color.copy(color);
      lamp.distance = def.radius;
      lamp.intensity = def.intensity * flicker * Math.min(1, Math.max(0, (cut - d) / 4));
    });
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
