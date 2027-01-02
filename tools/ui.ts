/**
 * HUD and menu bench. Every state field is a control and a query param, e.g.
 * ?health=20&plates=0,0,0&hurt=120&screen=pause&bare=1
 * Extra params: screen=title|pause|settings|dead|out, raid=1, hurt=<degrees clockwise> (repeats), plate=1,
 * hit=body|head|kill (repeats), msg=<text>, fps=1, speed=1, sound=<degrees>:<metres>,... (repeats), damage=<n>, died=1.
 * hurt takes a list: hurt=30,200.
 */
import type { GameEvent, WeaponId } from '../src/core/events';
import { settings, setSetting } from '../src/core/settings';
import { HEALTH } from '../src/data/health';
import { RAID } from '../src/data/raid';
import { Hud } from '../src/ui/hud';
import type { HudState } from '../src/ui/hudState';
import { Menus, type Screen } from '../src/ui/menus';

const params = new URLSearchParams(location.search);
const WEAPONS: Record<WeaponId, [name: string, mag: number]> = {
  machete: ['Machete', 0], revolver: ['Revolver', 6], shotgun: ['Shotgun', 6], smg: ['SMG', 30], rifle: ['Marksman rifle', 5],
};
const num = (key: string, fallback: number) => Number(params.get(key) ?? fallback);
const phaseAt = (time: number): HudState['raidPhase'] =>
  time >= RAID.clock.finalCall ? 'final' : time >= RAID.clock.night ? 'night' : time >= RAID.clock.dusk ? 'dusk' : 'day';
const raid = params.has('raid'), raidTime = num('raidTime', 0);

const weapon = (params.get('weapon') ?? 'smg') as WeaponId;
const state = {
  health: num('health', 82),
  plates: (params.get('plates') ?? '50,50,20').split(',').map(Number),
  spare: num('spare', HEALTH.startSpare),
  inserting: num('inserting', 0),
  weapon,
  weaponName: WEAPONS[weapon][0],
  mag: num('mag', WEAPONS[weapon][1]),
  magSize: WEAPONS[weapon][1],
  reserve: num('reserve', 120),
  reloading: num('reloading', 0),
  spreadPx: num('spread', 18),
  aim: num('aim', 0),
  charge: num('charge', 0),
  tacCharge: num('tac', 1),
  speed: num('speedValue', 7.4),
  yaw: num('yaw', 0),
  x: num('x', 0),
  z: num('z', 0),
  healthMax: HEALTH.max,
  regenCap: HEALTH.regenCap,
  platePoints: HEALTH.platePoints,
  loudness: num('loudness', 22),
  kills: 0,
  wave: raid ? 0 : 3,
  foes: 6,
  rest: 0,
  fps: 144,
  raid,
  raidTime,
  objective: '',
  raidPhase: phaseAt(raidTime),
  bag: 5,
  bagSize: 8,
  worth: 640,
  alarm: num('alarm', 0.4),
  looting: false,
  prompt: 'HOLD F: SEARCH DRAWERS',
  doing: 0.4,
  exits: [{ name: 'Kombi', x: 300, y: 200, far: 63, shown: true }],
} satisfies HudState;

// A dark, noisy night street with a few hot lamps, to check contrast against both.
const canvas = document.querySelector('canvas')!;
function paint() {
  const w = (canvas.width = innerWidth);
  const h = (canvas.height = innerHeight);
  const g = canvas.getContext('2d')!;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#14141c';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const l = 8 + rnd() * 30;
    g.fillStyle = `hsl(${rnd() * 40 + (rnd() > 0.5 ? 200 : 10)} 25% ${l}%)`;
    g.fillRect(rnd() * w, h * 0.15 + rnd() * h * 0.85, 30 + rnd() * 160, 20 + rnd() * 120);
  }
  for (const [x, y, r] of [[0.12, 0.92, 0.2], [0.55, 0.42, 0.14], [0.9, 0.88, 0.16]]) {
    const lamp = g.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * w);
    lamp.addColorStop(0, '#ffe2aacc');
    lamp.addColorStop(1, '#ffb34700');
    g.fillStyle = lamp;
    g.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < (w * h) / 60; i++) {
    g.fillStyle = rnd() > 0.5 ? '#ffffff14' : '#00000030';
    g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }
}
paint();
addEventListener('resize', paint);

const root = document.querySelector<HTMLElement>('#ui')!;
const hud = new Hud(root);
const menus = new Menus(root, { play: () => show(null), resume: () => show(null), restart: () => show(null), quit: () => show('title') });
function show(screen: Screen) {
  menus.show(screen, { note: 'A line about how it went.', items: [['Watch', 'R$ 260'], ['Medicine', 'R$ 90']] });
  hud.setVisible(screen === null || screen === 'pause');
}

const send = (e: GameEvent) => hud.handle(e, { x: state.x, y: 0, z: state.z }, state.yaw);
/** A world position that appears this many degrees clockwise of straight ahead. */
function around(degrees: number, metres: number) {
  // Clockwise on screen is a negative turn in world yaw.
  const a = state.yaw - (degrees * Math.PI) / 180;
  return { x: state.x - Math.sin(a) * metres, y: 0, z: state.z - Math.cos(a) * metres };
}
function sound(degrees: number, metres: number) {
  send({ type: 'sound', name: 'x' as never, pos: around(degrees, metres), cue: 30 });
}
function hurt(degrees: number, plate: boolean, damage = num('damage', 18)) {
  send({ type: 'hurt', damage, from: around(degrees, 5), plate, plateBroke: false, health: state.health });
}
function hit(kind: string) {
  send({ type: 'hit', actorId: 1, zone: kind === 'body' ? 'body' : 'head', damage: 20, killed: kind === 'kill', source: state.weapon });
}

const bench = document.querySelector<HTMLElement>('#bench')!;
if (params.has('bare')) bench.hidden = true;
function slider(name: string, max: number, step: number, get: () => number, set: (v: number) => void) {
  const label = bench.appendChild(document.createElement('label'));
  label.textContent = name;
  const input = label.appendChild(document.createElement('input'));
  Object.assign(input, { type: 'range', min: name === 'reserve' ? -1 : 0, max, step, value: get() });
  input.oninput = () => set(input.valueAsNumber);
}
for (const [key, max, step] of [
  ['health', 100, 1], ['spare', 9, 1], ['inserting', 1, 0.01], ['mag', 30, 1], ['reserve', 240, 1], ['reloading', 1, 0.01],
  ['spreadPx', 120, 1], ['aim', 1, 0.05], ['charge', 1, 0.01], ['tacCharge', 1, 0.01], ['yaw', 6.28, 0.01], ['x', 20, 0.1], ['z', 20, 0.1], ['speed', 20, 0.1], ['loudness', 100, 1],
] as const) {
  slider(key, max, step, () => state[key], (v) => (state[key] = v));
}
if (raid) slider('raidTime', RAID.clock.departure, 1, () => state.raidTime, (v) => {
  state.raidTime = v;
  state.raidPhase = phaseAt(v);
});
for (let i = 0; i < HEALTH.plateSlots; i++) slider(`plate ${i + 1}`, 50, 1, () => state.plates[i], (v) => (state.plates[i] = v));
function action(name: string, run: () => void) {
  const b = bench.appendChild(document.createElement('button'));
  b.textContent = name;
  b.onclick = run;
}
for (const id of Object.keys(WEAPONS) as WeaponId[]) {
  action(id, () => {
    state.weapon = id;
    [state.weaponName, state.magSize] = WEAPONS[id];
    state.mag = state.magSize;
  });
}
for (const kind of ['body', 'head', 'kill']) action(`hit ${kind}`, () => hit(kind));
for (const deg of [0, 90, 180, 270]) action(`hurt ${deg}`, () => hurt(deg, false));
action('hurt plate', () => hurt(45, true));
for (const [deg, m] of [[0, 3], [90, 15], [225, 27]]) action(`sound ${deg} ${m}m`, () => sound(deg, m));
action('die', () => {
  state.health = 0;
  send({ type: 'died' });
});
action('sound ring', () => setSetting('soundRing', !settings.soundRing));
action('message', () => send({ type: 'message', text: 'Plate picked up' }));
action('show fps', () => setSetting('fpsCounter', !settings.fpsCounter));
action('show speed', () => (hud.showSpeed = !hud.showSpeed));
for (const s of ['title', 'pause', 'dead', 'out'] as const) action(s, () => show(s));
action('hide menu', () => show(null));

if (params.has('fps')) settings.fpsCounter = true;
hud.showSpeed = params.has('speed');

let last = performance.now();
function frame(now: number) {
  hud.update(state, Math.min(0.1, (now - last) / 1000));
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const screen = params.get('screen');
if (screen === 'settings') {
  show('pause');
  document.querySelector<HTMLElement>('.m-view:not([hidden]) [data-action="settings"]')!.click();
} else if (screen) show(screen as Screen);
const repeat = (run: () => void) => (run(), setInterval(run, 250));
const hurtAt = params.get('hurt');
if (hurtAt !== null) repeat(() => hurtAt.split(',').forEach((d) => hurt(Number(d), params.has('plate'))));
const sounds = params.get('sound');
if (sounds) repeat(() => sounds.split(',').forEach((s) => sound(...(s.split(':').map(Number) as [number, number]))));
if (params.has('died')) {
  state.health = 0;
  send({ type: 'died' });
}
const hitKind = params.get('hit');
if (hitKind) repeat(() => hit(hitKind));
const msg = params.get('msg');
if (msg) send({ type: 'message', text: msg });
