import {
  Color, DirectionalLight, Fog, HemisphereLight, NearestFilter, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
  type Camera, type Object3D, type Texture,
} from 'three';
import type { Settings } from '../core/settings';
import { lerp, smooth } from '../core/math';
import { RAID } from '../data/raid';
import { GRAPHICS, PRESETS, type Graphics } from '../data/graphics';
import { Fires } from './fires';
import { installGrade } from './grade';
import type { MapDef } from '../world/mapFormat';
import type { CollisionWorld } from '../world/trace';
import { Lamps, type LampDef } from './lamps';
import { SHADOW_LAYER } from './mapMesh';

const PIXEL_LINES = 400;

/** What the air is like where the player is, in linear colours. */
export interface AirNow { color: Color; near: number; far: number; ambient: number }

/** Renderer, world scene, fog, sun and lamps. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly sun = new DirectionalLight();
  readonly hemi = new HemisphereLight();
  private lamps?: Lamps;
  private fires?: Fires;
  private graphics: Graphics = PRESETS.high;
  private look: Settings['look'] = 'crisp';
  private readonly sunOffset = new Vector3();
  private readonly fog = new Fog(0);
  private ambient = 1;
  private night = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    installGrade(this.renderer);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    const maps = this.renderer.shadowMap, draw = maps.render;
    maps.render = (lights, scene, camera) => {
      camera.layers.enable(SHADOW_LAYER);
      draw.call(maps, lights, scene, camera);
      camera.layers.disable(SHADOW_LAYER);
    };
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -26;
    cam.right = cam.top = 26;
    cam.near = 1;
    cam.far = 90;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
  }

  apply(s: Settings) {
    const { shadows, lights } = this.graphics;
    this.graphics = { resolution: s.resolution, shadows: s.shadows, lights: s.lights, surface: s.surface, water: s.water, view: s.view };
    this.look = s.look;
    this.renderer.toneMappingExposure = s.brightness;
    const size = GRAPHICS.shadows[s.shadows].moon;
    this.renderer.shadowMap.enabled = this.sun.castShadow = size > 0;
    if (size && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (s.shadows !== shadows || s.lights !== lights) this.lamps?.apply(this.graphics);
    this.resize();
  }

  /** `lights`: all lamps, those that move included. `root`: where the map's own things go. */
  setMap(def: MapDef, world: CollisionWorld, lights: readonly LampDef[], root: Object3D = this.scene) {
    this.fog.color.set(def.fog.color);
    this.mist(def.fog.near, def.fog.far);
    this.scene.fog = this.fog;
    this.scene.background = new Color(def.fog.color);
    this.hemi.color.set(def.ambient.sky);
    this.hemi.groundColor.set(def.ambient.ground);
    this.hemi.intensity = this.ambient = def.ambient.intensity;
    this.sun.color.set(def.sun.color);
    this.sun.intensity = def.sun.intensity;
    this.sunOffset.set(...def.sun.dir).normalize().multiplyScalar(-45);
    this.lamps?.dispose();
    this.lamps = new Lamps(root, lights, world);
    this.fires = new Fires(root, lights);
    this.lamps.apply(this.graphics);
  }

  /** Capture endpoints once so the sky can dim without rebuilding the scene. */
  dayCycle(day: MapDef, night: MapDef, direction: Vector3) {
    const sky = new Color(day.ambient.sky), stars = new Color(night.ambient.sky);
    const ground = new Color(day.ambient.ground), dark = new Color(night.ambient.ground);
    const sun = new Color(day.sun.color), moon = new Color(night.sun.color);
    const moonDir = new Vector3(...night.sun.dir).normalize().negate();
    const sunset = new Color('#ff9950');
    const { high, low, set, startBearing, endBearing } = RAID.sun;
    const { dusk, night: darkAt } = RAID.clock;
    const setAt = lerp(dusk, darkAt, set);
    const deg = Math.PI / 180;
    return (k: number, elapsed: number) => {
      const angle = elapsed < dusk ? lerp(high, low, elapsed / dusk)
        : low * Math.max(0, (setAt - elapsed) / (setAt - dusk));
      const bearing = deg * lerp(startBearing, endBearing, Math.min(1, elapsed / setAt));
      const radius = Math.cos(angle * deg);
      direction.set(Math.sin(bearing) * radius, Math.sin(angle * deg), -Math.cos(bearing) * radius);
      // Hand the single shadow light back to the moon as the disc sinks behind the ridge.
      const moonlight = smooth((elapsed - setAt) / (darkAt - setAt));
      this.sunOffset.copy(direction).lerp(moonDir, moonlight).normalize().multiplyScalar(45);
      this.night = k;
      this.hemi.color.lerpColors(sky, stars, k);
      this.hemi.groundColor.lerpColors(ground, dark, k);
      this.hemi.intensity = this.ambient = lerp(day.ambient.intensity, night.ambient.intensity, k);
      this.sun.color.lerpColors(sun, sunset, smooth(1 - angle / low)).lerp(moon, moonlight);
      this.sun.intensity = lerp(day.sun.intensity, night.sun.intensity, k);
    };
  }

  /** As the place wants it, but closer when the player asked for less view. */
  private mist(near: number, far: number) {
    this.fog.far = Math.min(far, GRAPHICS.view[this.graphics.view]);
    this.fog.near = (near * this.fog.far) / far;
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    const pixel = this.look === 'pixel';
    this.renderer.setPixelRatio(pixel ? PIXEL_LINES / h : Math.min(devicePixelRatio, GRAPHICS.resolution[this.graphics.resolution]));
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.imageRendering = pixel ? 'pixelated' : 'auto';
  }

  /** Takes one of the map's lamps somewhere else. */
  moveLamp(lamp: LampDef, to: Vector3) { this.lamps?.move(lamp, to); }

  /** How far anything can be seen. */
  get sight() { return this.fog.far; }

  /** `air`: where it changes from place to place. */
  update(dt: number, eye: Vector3, air?: AirNow) {
    if (air) {
      this.fog.color.copy(air.color);
      this.mist(air.near, air.far);
      (this.scene.background as Color).copy(air.color);
      this.hemi.intensity = this.ambient * air.ambient;
    }
    this.sun.target.position.copy(eye).round();
    this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
    this.lamps?.update(dt, eye, this.night);
    this.fires?.update(dt);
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
