/**
 * Test page for the weapons and viewmodels: the real Weapons class in a corridor with two dummies.
 *
 * Click for mouse look. 1-5 or wheel: weapon, LMB fire, RMB aim, R reload, E or V kick (V swings the machete), I inspect, G plates, Shift sprint,
 * T tac sprint, C crouch, Z slide, M mantle, Space jump, X crosshair overlay.
 *
 * Query: weapon=smg, hold=ads,sprint (buttons or states to hold), press=reload&at=0.6 (press once, then stop after that many
 * seconds), aim=0.5 (freeze the aim), cross=1, stop=1 (don't run; tests call vm.step), fov=70.
 */
import {
  BoxGeometry, Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry,
  Vector3, WebGLRenderer, type Object3D,
} from 'three';
import type { GameEvent, WeaponId } from '../src/core/events';
import { BrowserInput, emptyInput, type Button, type InputFrame } from '../src/core/input';
import { damp, lerp, v3 } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { WEAPONS } from '../src/data/weapons';
import { Viewmodels } from '../src/render/viewmodel';
import { Player } from '../src/sim/player';
import type { Actor, Damage, Hitbox, SimContext } from '../src/sim/types';
import { Weapons } from '../src/sim/weapons';
import type { CollisionWorld, TraceHit } from '../src/world/trace';

const q = new URLSearchParams(location.search);
const DT = 1 / 120;
const HALF = 2.2;
const END = 24;

const canvas = document.createElement('canvas');
document.body.prepend(canvas);
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.autoClear = false;
const scene = new Scene();
scene.background = new Color(0x10131f);
scene.fog = new Fog(0x10131f, 6, 30);
const camera = new PerspectiveCamera(Number(q.get('fov') ?? 67.7), 16 / 9, 0.05, 100);
camera.rotation.order = 'YXZ';
const add = <T extends Object3D>(o: T, x: number, y: number, z: number) => { o.position.set(x, y, z); scene.add(o); return o; };
const mat = (color: number) => new MeshLambertMaterial({ color });
for (const x of [-HALF - 0.1, HALF + 0.1]) add(new Mesh(new BoxGeometry(0.2, 3, 60), mat(0x6a5a50)), x, 1.5, 0);
add(new Mesh(new BoxGeometry(5, 0.1, 60), mat(0x4a5060)), 0, -0.05, 0);
add(new Mesh(new BoxGeometry(5, 3, 0.2), mat(0x7a6a50)), 0, 1.5, -END - 0.1);
for (let z = -2; z > -END; z -= 2) add(new Mesh(new PlaneGeometry(4.4, 0.04), mat(0x8890a0)), 0, 0.005, z).rotation.x = -Math.PI / 2;
scene.add(new HemisphereLight(0xb9c4e6, 0x4a3a34, 2.2));
add(new DirectionalLight(0xffe9cf, 1.5), -1, 3, 2);

class Dummy implements Actor {
  readonly kind = 'dummy';
  readonly pos: Vector3;
  readonly prevPos: Vector3;
  yaw = 0;
  readonly radius = 0.3;
  readonly height = 1.78;
  alive = true;
  hp = 1;
  readonly material = 'flesh';
  taken = 0;
  private readonly boxes: Hitbox[];
  private readonly body = new MeshLambertMaterial({ color: 0x8a3a30 });
  constructor(readonly id: number, x: number, z: number) {
    this.pos = new Vector3(x, 0, z);
    this.prevPos = this.pos;
    const box = (zone: Hitbox['zone'], y0: number, y1: number, r: number): Hitbox => ({ zone, a: v3(x, y0, z), b: v3(x, y1, z), r });
    this.boxes = [box('head', 1.55, 1.62, 0.15), box('body', 0.95, 1.3, 0.25), box('leg', 0.12, 0.7, 0.2)];
    for (const b of this.boxes) add(new Mesh(new BoxGeometry(b.r * 1.6, b.b.y - b.a.y + b.r * 1.6, b.r * 1.6), this.body), x, (b.a.y + b.b.y) / 2, z);
  }
  hitboxes() { return this.boxes; }
  hurt(d: Damage) {
    this.taken += d.amount;
    this.body.emissive.set(0xffffff);
    setTimeout(() => this.body.emissive.set(0), 60);
    return false;
  }
}

/** The corridor as a world: walls, floor, ceiling and the far end. */
const world = {
  ray(a: Vector3, b: Vector3, out: TraceHit) {
    let t = 1;
    const plane = (from: number, to: number, at: number, nx: number, ny: number, nz: number) => {
      const k = (at - from) / (to - from);
      if (k <= 0 || k >= t || !Number.isFinite(k)) return;
      t = k;
      out.normal = v3(nx, ny, nz);
    };
    plane(a.x, b.x, -HALF, 1, 0, 0);
    plane(a.x, b.x, HALF, -1, 0, 0);
    plane(a.y, b.y, 0, 0, 1, 0);
    plane(a.z, b.z, -END, 0, 0, 1);
    out.hit = t < 1;
    out.fraction = t;
    out.end = v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
    return out;
  },
  clear: () => true,
} as unknown as CollisionWorld;

const input = new BrowserInput(canvas);
const now: InputFrame = emptyInput();
const prev: InputFrame = emptyInput();
const player = new Player();
player.eye = player.prevEye = 1.62;
player.push = (x, _y, z) => { player.pos.x += x * 0.06; player.pos.z += z * 0.06; };
const weapons = new Weapons();
weapons.onFold = (yaw, pitch) => {
  input.frame.yaw += yaw;
  input.frame.pitch += pitch;
};
// Always room for three more, so that plating can be tried over and over.
weapons.vest = { room: 3, spare: 3, seat() {} };
const actors = [new Dummy(1, -0.6, -6), new Dummy(2, 0.7, -12)];
const events: GameEvent[] = [];
const log: string[] = [];
let time = 0;
let attacks = 0;
const ctx: SimContext = {
  world, rng: new Rng(3), player, actors, input: now,
  get time() { return time; },
  pressed: (b) => !!now[b] && !prev[b],
  released: (b) => !now[b] && !!prev[b],
  emit: (e) => { events.push(e); },
  noise() {}, noises: [], nav: null!, playerAlive: true, hurtPlayer: () => 'hit', enemyDied() {},
  sees: () => true, nextAttackId: () => ++attacks,
};

/** Held down by the query or a test, on top of the keyboard. */
const held = new Set<string>((q.get('hold') ?? '').split(',').filter(Boolean));
const keys = new Set<string>();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyX') document.body.classList.toggle('cross');
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('mousedown', () => { if (!input.locked) void input.lock(); });
if (q.has('cross')) document.body.classList.add('cross');

let slide = 0;
let mantle = 0;
let air = 0;
/** Just enough movement to drive the poses. The real one lives in src/sim/player.ts. */
function movePlayer(dt: number) {
  const on = (state: string, key: string) => held.has(state) || keys.has(key);
  const walking = held.has('walk') || now.moveY !== 0 || now.moveX !== 0;
  const sprint = (now.sprint || on('tac', 'KeyT') || held.has('sprint')) && !player.blockSprint;
  slide = on('slide', 'KeyZ') ? 1 : Math.max(0, slide - dt * 3);
  mantle = on('mantle', 'KeyM') ? 1 : 0;
  if (now.jump && air <= 0) air = 0.6;
  air = Math.max(0, air - dt);
  player.vel.y = air > 0 ? (air - 0.3) * 16 : 0;
  player.grounded = air <= 0 && !mantle;
  player.state = mantle ? 'mantle' : slide > 0.5 ? 'slide' : air > 0 ? 'air' : 'ground';
  player.sprinting = sprint && player.state === 'ground';
  player.tacSprint = player.sprinting && on('tac', 'KeyT');
  player.crouching = now.crouch || held.has('crouch');
  const speed = player.tacSprint ? 8 : player.sprinting ? 6.5 : walking ? 4.4 * player.speedMul : 0;
  player.speed = damp(player.speed, speed, 10, dt);
  player.bobAmount = player.grounded && player.state !== 'slide' ? Math.min(1, player.speed / 6) : 0;
  player.bobPhase = (player.bobPhase + dt * player.speed * 0.3) % 1;
  player.eye = damp(player.eye, player.state === 'slide' ? 0.8 : player.crouching ? 1.1 : 1.62, 12, dt);
  player.yaw = now.yaw + player.recoilYaw;
  player.pitch = now.pitch + player.recoilPitch;
}

function step(source: InputFrame, dt = DT) {
  Object.assign(now, source);
  for (const b of held) if (b in now) (now as unknown as Record<string, boolean>)[b] = true;
  time += dt;
  movePlayer(dt);
  weapons.update(dt, ctx);
  if (q.has('aim') || forced.aim >= 0) weapons.aim = forced.aim >= 0 ? forced.aim : Number(q.get('aim'));
  Object.assign(prev, now);
}

const vm = new Viewmodels();
const forced = { aim: -1 };
const dot = add(new Mesh(new SphereGeometry(0.012), mat(0x00ffff)), 0, 0, 0);
dot.visible = q.has('muzzle');
let lastYaw = 0;
let lastPitch = 0;
let frames = 0;

function draw(dt: number, show = true) {
  const yaw = input.frame.yaw + player.recoilYaw;
  const pitch = input.frame.pitch + player.recoilPitch;
  camera.position.set(player.pos.x, player.pos.y + player.eye, player.pos.z);
  camera.rotation.set(pitch, yaw, 0);
  camera.zoom = 1 / lerp(1, WEAPONS[weapons.current].adsZoom, weapons.aim);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  vm.update(dt, { weapons, player, lookDelta: { yaw: yaw - lastYaw, pitch: pitch - lastPitch }, motion: 1 });
  lastYaw = yaw;
  lastPitch = pitch;
  vm.muzzleWorld(camera, dot.position);
  for (const e of events) log.push(e.type === 'sound' ? `~${e.name}` : e.type === 'hit' ? `HIT ${e.zone} ${e.damage.toFixed(0)}` : e.type);
  events.length = 0;
  if (log.length > 14) log.splice(0, log.length - 14);
  if (!show) return;
  renderer.clear();
  renderer.render(scene, camera);
  renderer.clearDepth();
  renderer.render(vm.scene, vm.camera);
  const a = weapons.anim;
  document.getElementById('ui')!.textContent = q.has('noui') ? '' : `${weapons.def.name} ${weapons.mag}/${weapons.reserve}
${a.weapon} ${a.clip} ${a.time.toFixed(2)}
aim ${weapons.aim.toFixed(2)}  spread ${((weapons.spread * 180) / Math.PI).toFixed(2)}
lowered ${weapons.lowered.toFixed(2)}  reload ${weapons.reloading.toFixed(2)}  charge ${weapons.charge.toFixed(2)}
damage ${actors.map((d) => d.taken.toFixed(0)).join(' ')}
${log.join('\n')}`;
  frames++;
}

function size() {
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  vm.resize(camera.aspect);
}
addEventListener('resize', size);

await vm.load(import.meta.env.BASE_URL);
size();

/** For Playwright: everything a test needs to reach a state and take a picture. */
const api = {
  vm, weapons, player, held, forced, camera, input, actors,
  /** Advance the sim and the viewmodel at 60 fps and draw the last frame. */
  step(seconds: number, fps = 60) {
    for (let t = 0; t < seconds - 1e-9; t += 1 / fps) {
      for (let i = 0; i < Math.round(120 / fps); i++) step(input.frame);
      draw(1 / fps, false);
    }
    draw(0);
  },
  tap(b: Button, seconds = 0) {
    held.add(b);
    api.step(1 / 60);
    held.delete(b);
    api.step(seconds);
  },
  select(id: WeaponId) {
    weapons.reset({ guns: id === 'machete' ? [] : [id], melee: 'machete' });
    held.clear();
    forced.aim = -1;
    input.frame.yaw = input.frame.pitch = player.recoilPitch = player.recoilYaw = 0;
    api.step(1);
  },
  get frames() { return frames; },
};
(window as unknown as { vm: typeof api }).vm = api;

const first = q.get('weapon') as WeaponId | null;
const wanted = [...held];
if (first) api.select(first);
wanted.forEach((b) => held.add(b));
if (q.has('press')) api.tap(q.get('press') as Button, Number(q.get('at') ?? 0.5));
else if (first) api.step(0.6);

if (!q.has('stop')) {
  let last = performance.now();
  let acc = 0;
  renderer.setAnimationLoop((t) => {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      step(input.poll(1 / 120));
    }
    draw(dt);
  });
}
document.title = 'ready';
