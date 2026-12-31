/**
 * Map viewer with a fly camera. Click to look, WASD to move, Space/C up and down, Shift for speed.
 * Query: map=name  pos=x,y,z  look=yaw,pitch (degrees)  top=1 (plan view)  cut=height (plan view hides what is above)
 * sky=day  hud=0  marks=0 (hide entity markers)  ride=0..1 (where the cable cars are).
 */
import {
  BoxGeometry, DefaultLoadingManager, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, Vector3, type Object3D,
} from 'three';
import { settings } from '../src/core/settings';
import { PRESETS } from '../src/data/graphics';
import { daylight, MAPS, type MapName } from '../src/data/maps';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Airs } from '../src/render/airs';
import { CableCarViews } from '../src/render/cableCar';
import { ForestView, loadPlants } from '../src/render/forest';
import type { LampDef } from '../src/render/lamps';
import { buildMapMeshes, buildSky } from '../src/render/mapMesh';
import { buildPalms } from '../src/render/palms';
import { SeaView } from '../src/render/sea';
import { Stage, textureLoader } from '../src/render/scene';
import { compileMap } from '../src/world/compile';
import { CollisionWorld } from '../src/world/trace';

const query = new URLSearchParams(location.search);
const numbers = (name: string, fallback: number[]) => query.get(name)?.split(',').map(Number) ?? fallback;

const canvas = document.getElementById('view') as HTMLCanvasElement;
const info = document.getElementById('info')!;
const stage = new Stage(canvas);
const load = textureLoader('/');
const night = MAPS[(query.get('map') ?? 'laje') as MapName], day = query.get('sky') === 'day';
const def = day ? daylight(night) : night;
const map = compileMap(def);
// The cabins stand where they start. `ride=0..1` puts them somewhere along the line.
const cars = map.cableway && new CableCarViews(stage.scene, map.cableway, load);
stage.setMap(def, new CollisionWorld(map.solids), [...map.entities.filter((e): e is LampDef => e.type === 'light' && !(day && e.dusk)), ...(cars?.lamps ?? [])]);
if (cars) {
  const route = map.cableway!, first = Number(query.get('ride') ?? 0) * route.length;
  cars.update(([1, -1] as const).map((track, i) => {
    const at = i ? route.length - first : first, pos = route.floor(at, track, { x: 0, y: 0, z: 0 });
    return { at, pos, prev: pos };
  }), 1, stage);
}
stage.apply({ ...settings, ...PRESETS.high, look: 'crisp' });

const started = performance.now();
const meshes = buildMapMeshes(map.solids, load);
const buildMs = performance.now() - started;
stage.scene.add(meshes);
const sky = buildSky(def.sky, load);
stage.scene.add(sky);

const plants = (map.forest || map.palms) && await loadPlants(new GLTFLoader(), '/');
const forest = map.forest && new ForestView(map.forest, def, plants!, load);
const sea = map.sea && new SeaView(map.sea, load);
if (sea) stage.scene.add(sea.group);
if (map.palms) stage.scene.add(buildPalms(map.palms, plants!, load));
if (forest) stage.scene.add(forest.group);

const airs = new Airs(def);

let triangles = 0;
meshes.traverse((o: Object3D) => { if (o instanceof Mesh && o.receiveShadow) triangles += (o.geometry.index ?? o.geometry.attributes.position).count / 3; });

const top = query.get('top') === '1';
if (query.get('marks') !== '0') {
  const colours: Record<string, number> = { turret: 0xff8800, player_start: 0x30ff60, target: 0xff3060, container: 0xffe040, extraction: 0x40ffff, enemy_spawn: 0xff2020 };
  for (const e of map.entities) {
    if (e.type === 'light') continue;
    const h = e.type === 'target' && e.kind === 'plate' ? 1.2 : 1.8;
    const m = new Mesh(new BoxGeometry(0.5, h, 0.3), new MeshBasicMaterial({ color: colours[e.type] ?? 0xff00ff }));
    m.position.set(e.at[0], e.at[1] + h / 2, e.at[2]);
    stage.scene.add(m);
  }
}

const eye = new Vector3(...(numbers('pos', [-27, 1.62, 19.5]) as [number, number, number]));
const look = numbers('look', [0, 0]);
let yaw = (look[0] * Math.PI) / 180;
let pitch = (look[1] * Math.PI) / 180;

const persp = new PerspectiveCamera(70, 1, 0.1, 400);
persp.rotation.order = 'YXZ';
const plan = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
if (top) {
  stage.scene.fog = null;
  sky.visible = false;
  plan.position.set(numbers('mid', [-4, 0])[0], 80, numbers('mid', [-4, 0])[1]);
  plan.rotation.set(-Math.PI / 2, 0, 0);
  plan.near = 80 - Number(query.get('cut') ?? 40);
}

function frame() {
  const aspect = innerWidth / innerHeight;
  persp.aspect = aspect;
  // 100 degrees horizontal at 16:9, the game's default.
  persp.fov = (2 * Math.atan(Math.tan((100 * Math.PI) / 360) / (16 / 9)) * 180) / Math.PI;
  persp.updateProjectionMatrix();
  const half = Number(query.get('half') ?? Math.max(27, 33 / aspect));
  plan.left = -half * aspect;
  plan.right = half * aspect;
  plan.top = half;
  plan.bottom = -half;
  plan.updateProjectionMatrix();
}
addEventListener('resize', () => { frame(); stage.resize(); });
frame();

const keys = new Set<string>();
addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('click', () => canvas.requestPointerLock());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  yaw -= e.movementX * 0.0022;
  pitch = Math.max(-1.55, Math.min(1.55, pitch - e.movementY * 0.0022));
});

let loaded = false;
let frames = 0;
let last = performance.now();
function tick(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
  const speed = (keys.has('ShiftLeft') ? 20 : 6) * dt;
  const forward = axis('KeyW', 'KeyS') * speed;
  const right = axis('KeyD', 'KeyA') * speed;
  eye.x += -Math.sin(yaw) * forward + Math.cos(yaw) * right;
  eye.z += -Math.cos(yaw) * forward - Math.sin(yaw) * right;
  eye.y += axis('Space', 'KeyC') * speed;
  persp.position.copy(eye);
  persp.rotation.set(pitch, yaw, 0);
  sea?.update(dt);
  // The plan view wants every lamp lit around the middle of the map.
  forest?.update(dt, eye, top ? Infinity : stage.sight);
  sky.material.uniforms.misty.value = forest?.wild ?? 0;
  const air = airs.update(eye, sky.material.uniforms, forest?.air);
  if (top) Object.assign(air, { near: 1e4, far: 2e4 });
  stage.update(dt, top ? new Vector3(plan.position.x, 3, plan.position.z) : eye, air);
  stage.render(top ? plan : persp);
  const stats = {
    calls: stage.renderer.info.render.calls, triangles: stage.renderer.info.render.triangles, plants: map.forest?.plants.length, meshes: meshes.children.length, mapTriangles: triangles,
    solids: map.solids.length, buildMs: Math.round(buildMs), errors: map.errors,
  };
  if (query.get('hud') !== '0') {
    info.textContent = `${JSON.stringify(stats)}\npos=${eye.toArray().map((v) => v.toFixed(1))} look=${[yaw, pitch].map((a) => Math.round((a * 180) / Math.PI))}`;
  }
  if (loaded && ++frames === 3) Object.assign(window, { __map: stats });
  requestAnimationFrame(tick);
}
DefaultLoadingManager.onLoad = () => { loaded = true; };
requestAnimationFrame(tick);
