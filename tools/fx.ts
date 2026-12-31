/**
 * Effects test range. Query: ?fx=impact|blade|pellet|boot|blood|tracer|casing|smg|shot &s=<surface> &zone=head|body &lethal=1
 * &t=<seconds> freezes that long after the trigger, with seeded randomness. &night=1, &stats=1.
 * Without ?t it runs live: WASD and drag to look, buttons to trigger.
 */
import * as THREE from 'three';
import type { GameEvent, Surface } from '../src/core/events';
import type { Vec3 } from '../src/core/math';
import { GRAPHICS } from '../src/data/graphics';
import { Effects } from '../src/render/fx';
import type { TraceHit } from '../src/world/trace';

const q = new URLSearchParams(location.search);
const frozen = q.has('t');
if (frozen) {
  let seed = Number(q.get('seed') ?? 5);
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const night = q.has('night');

/** Axis-aligned boxes are all the page needs to collide with. */
interface Box { min: number[]; max: number[]; surface: Surface }
const boxes: Box[] = [];
const scene = new THREE.Scene();
scene.background = new THREE.Color(night ? 0x05060a : 0x6d7f95);
scene.fog = new THREE.Fog(scene.background.getHex(), 12, 45);
scene.add(new THREE.HemisphereLight(night ? 0x223050 : 0xcfe0ff, night ? 0x100c08 : 0x605040, night ? 0.5 : 1.6));
const sun = new THREE.DirectionalLight(0xfff0d8, night ? 0.15 : 1.3);
sun.position.set(3, 6, 5);
scene.add(sun);

const loader = new THREE.TextureLoader();
function addBox(min: number[], max: number[], tex: string, surface: Surface): void {
  boxes.push({ min, max, surface });
  const size = max.map((v, i) => v - min[i]);
  const map = loader.load(`/textures/${tex}.png`);
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(Math.max(size[0], size[2]) / 2, (size[1] > 0.5 ? size[1] : size[2]) / 2);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshLambertMaterial({ map }));
  mesh.position.set(min[0] + size[0] / 2, min[1] + size[1] / 2, min[2] + size[2] / 2);
  scene.add(mesh);
}
addBox([-12, -0.5, -8], [12, 0, 8], 'favela_cement', 'concrete');
const walls: [Surface, string][] = [
  ['concrete', 'favela_ochre'], ['brick', 'favela_brick'], ['metal', 'favela_tin'], ['wood', 'favela_boards'],
  ['tile', 'favela_ceramic'], ['glass', 'favela_window'], ['dirt', 'favela_red_cement'],
];
const wallX = (s: Surface) => (walls.findIndex((w) => w[0] === s) - 3) * 2.4;
walls.forEach(([surface, tex]) => addBox([wallX(surface) - 1.2, 0, -3.3], [wallX(surface) + 1.2, 3, -3], tex, surface));

const world = {
  ray(a: Vec3, b: Vec3, out: TraceHit): TraceHit {
    const o = [a.x, a.y, a.z];
    const d = [b.x - a.x, b.y - a.y, b.z - a.z];
    out.hit = false;
    out.startSolid = false;
    out.fraction = 1;
    for (const box of boxes) {
      let t0 = -Infinity, t1 = Infinity, axis = 0;
      for (let i = 0; i < 3; i++) {
        const near = ((d[i] > 0 ? box.min[i] : box.max[i]) - o[i]) / d[i];
        const far = ((d[i] > 0 ? box.max[i] : box.min[i]) - o[i]) / d[i];
        if (d[i] === 0) {
          if (o[i] < box.min[i] || o[i] > box.max[i]) t1 = -Infinity;
          continue;
        }
        if (near > t0) { t0 = near; axis = i; }
        t1 = Math.min(t1, far);
      }
      if (t0 > t1 || t0 < 0 || t0 >= out.fraction) continue;
      out.hit = true;
      out.fraction = t0;
      out.surface = box.surface;
      out.normal.x = out.normal.y = out.normal.z = 0;
      out.normal[(['x', 'y', 'z'] as const)[axis]] = d[axis] > 0 ? -1 : 1;
    }
    out.end.x = a.x + d[0] * out.fraction;
    out.end.y = a.y + d[1] * out.fraction;
    out.end.z = a.z + d[2] * out.fraction;
    return out;
  },
};

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 100);
camera.rotation.order = 'YXZ';
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const fx = new Effects(scene, world);
if (night) fx.ambient.setRGB(0.18, 0.2, 0.28);

const view = { muzzle: { x: 0, y: 0, z: 0 }, eject: { x: 0, y: 0, z: 0 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, forward: { x: 0, y: 0, z: -1 } };
const tmp = new THREE.Vector3();
function updateView(): void {
  camera.updateMatrixWorld();
  const m = camera.matrixWorld;
  const set = (out: Vec3, v: THREE.Vector3) => { out.x = v.x; out.y = v.y; out.z = v.z; };
  set(view.muzzle, tmp.set(0.16, -0.13, -0.6).applyMatrix4(m));
  set(view.eject, tmp.set(0.14, -0.1, -0.4).applyMatrix4(m));
  set(view.right, tmp.setFromMatrixColumn(m, 0));
  set(view.up, tmp.setFromMatrixColumn(m, 1));
  set(view.forward, tmp.setFromMatrixColumn(m, 2).negate());
}
const send = (e: GameEvent) => { updateView(); fx.handle(e, view); };

function impact(surface: Surface, kind: 'bullet' | 'pellet' | 'blade' | 'boot', x = 0, y = 0): void {
  const px = wallX(surface) + x;
  if (kind !== 'pellet') {
    send({ type: 'impact', pos: { x: px, y: 1.4 + y, z: -3 }, normal: { x: 0, y: 0, z: 1 }, surface, kind });
    return;
  }
  for (let i = 0; i < 8; i++) impact(surface, 'bullet', 0, 0), send({
    type: 'impact', pos: { x: px + (Math.random() - 0.5) * 0.6, y: 1.4 + (Math.random() - 0.5) * 0.6, z: -3 },
    normal: { x: 0, y: 0, z: 1 }, surface, kind: 'pellet',
  });
}
const blood = (zone: 'head' | 'body', lethal: boolean) =>
  send({ type: 'blood', pos: { x: wallX('concrete'), y: zone === 'head' ? 1.65 : 1.25, z: -1.6 }, dir: { x: 0, y: 0, z: -1 }, zone, amount: 30, lethal });
const tracer = () => {
  send({ type: 'tracer', owner: 'player', from: view.muzzle, to: { x: -4, y: 1.5, z: -3 } });
  send({ type: 'tracer', owner: 'enemy', from: { x: 7, y: 1.4, z: -2.5 }, to: { x: -8, y: 1.2, z: 0 } });
};
const smgRound = () => {
  send({ type: 'shot', weapon: 'smg', dir: view.forward });
  send({ type: 'casing', weapon: 'smg' });
  const x = (Math.random() - 0.5) * 1.6, y = 1.4 + (Math.random() - 0.5) * 0.8;
  const to = { x, y, z: -3 };
  send({ type: 'tracer', owner: 'player', from: view.muzzle, to });
  send({ type: 'impact', pos: to, normal: { x: 0, y: 0, z: 1 }, surface: 'wood', kind: 'bullet' });
};

/** CPU time of the effects alone under sustained SMG fire, and the draw calls they add. */
function stats(): { msPerFrame: number; fxCalls: number; programs: number } {
  let spent = 0;
  const frames = 3000;
  for (let i = 0; i < frames; i++) {
    const before = performance.now();
    if (i % 10 === 0) smgRound();
    if (i % 40 === 0) blood('head', true);
    if (i % 120 === 0) trigger('casing');
    fx.update(1 / 120, camera);
    spent += performance.now() - before;
  }
  frame();
  const withFx = renderer.info.render.calls;
  const hidden = scene.children.filter((o) => (o as THREE.Mesh).isMesh && !(o as THREE.Mesh).geometry.type.startsWith('Box'));
  hidden.forEach((o) => (o.visible = false));
  frame();
  const without = renderer.info.render.calls;
  hidden.forEach((o) => (o.visible = true));
  for (const { flashes } of Object.values(GRAPHICS.lights)) {
    fx.setFlashes(flashes);
    for (let i = 0; i < 600; i++) { if (i % 5 === 0) { smgRound(); blood('body', true); } fx.update(1 / 60, camera); }
    frame();
  }
  return { msPerFrame: spent / frames, fxCalls: withFx - without, programs: renderer.info.programs?.length ?? 0 };
}

/** Where to stand for each scene. */
function aim(x: number, y: number, z: number, yaw = 0, pitch = 0): void {
  camera.position.set(x, y, z);
  camera.rotation.set(pitch, yaw, 0);
}

const surface = (q.get('s') ?? 'concrete') as Surface;
const kindName = q.get('fx');
function trigger(name: string): void {
  if (name === 'blood') blood((q.get('zone') ?? 'body') as 'head' | 'body', q.has('lethal'));
  else if (name === 'tracer') tracer();
  else if (name === 'casing') for (const w of ['smg', 'smg', 'shotgun'] as const) send({ type: 'casing', weapon: w });
  else if (name === 'shot') send({ type: 'shot', weapon: 'shotgun', dir: view.forward });
  else if (name === 'smg') smgRound();
  else impact(surface, name === 'impact' ? 'bullet' : (name as 'blade'));
}

const frame = () => renderer.render(scene, camera);
const step = (dt: number) => fx.update(dt, camera);

if (kindName === 'blood' && q.has('front')) aim(wallX('concrete') + 0.2, 1.6, 0.4, 0, -0.12);
else if (kindName === 'blood') aim(wallX('concrete') + 1.6, 1.6, -0.4, 0.85, -0.18);
else if (kindName === 'tracer') aim(0, 1.6, 2);
else if (kindName === 'casing') aim(0, 1.6, 1, 0, -0.75);
else if (kindName === 'smg' || kindName === 'shot') aim(0, 1.6, 0);
else aim(wallX(surface) + 0.15, 1.35, -1.85);

document.querySelector('#ui')!.textContent = '';
if (frozen) {
  // Let the textures arrive first, then play the effect out in 60 Hz steps.
  THREE.DefaultLoadingManager.onLoad = () => {
    frame();
    const t = Number(q.get('t'));
    if (kindName === 'smg') {
      // Sustained fire at 12 rounds a second.
      for (let i = 0; i < Math.round(t * 60); i++) { if (i % 5 === 0) smgRound(); step(1 / 60); }
    } else {
      trigger(kindName ?? 'impact');
      for (let left = t; left > 1e-6; left -= 1 / 60) step(Math.min(left, 1 / 60));
    }
    frame();
    const calls = renderer.info.render.calls;
    (window as unknown as { __ready: unknown }).__ready = q.has('stats')
      ? { calls, ...stats() }
      : { calls, triangles: renderer.info.render.triangles };
  };
} else {
  const ui = document.querySelector('#ui')!;
  const button = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = run;
    ui.appendChild(b);
  };
  for (const [s] of walls) {
    for (const k of ['bullet', 'pellet', 'blade', 'boot'] as const) button(`${s} ${k}`, () => impact(s, k));
    ui.appendChild(document.createElement('br'));
  }
  button('blood body', () => blood('body', false));
  button('blood head', () => blood('head', false));
  button('blood lethal', () => blood('head', true));
  button('tracer', tracer);
  button('shot', () => trigger('shot'));
  button('casings', () => trigger('casing'));
  let firing = false;
  button('smg on/off', () => (firing = !firing));
  button('clear', () => fx.clear());
  for (const [name, { flashes }] of Object.entries(GRAPHICS.lights)) button(`${name} lights`, () => fx.setFlashes(flashes));
  aim(0, 1.6, 2);
  const keys = new Set<string>();
  addEventListener('keydown', (e) => keys.add(e.code));
  addEventListener('keyup', (e) => keys.delete(e.code));
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.buttons) { camera.rotation.y -= e.movementX * 0.005; camera.rotation.x -= e.movementY * 0.005; }
  });
  let last = performance.now(), fire = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const move = (a: string, b: string) => (Number(keys.has(a)) - Number(keys.has(b))) * 3 * dt;
    camera.translateX(move('KeyD', 'KeyA'));
    camera.translateZ(move('KeyS', 'KeyW'));
    if (firing && (fire -= dt) <= 0) { fire += 1 / 12; smgRound(); }
    step(dt);
    frame();
  });
}
