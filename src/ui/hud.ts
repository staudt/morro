import './ui.css';
import type { GameEvent, WeaponId } from '../core/events';
import { clamp, damp, wrapAngle, type Vec3 } from '../core/math';
import { settings } from '../core/settings';
import { typeOf, type ItemId } from '../data/items';
import { CONTAINERS, LOOT, type ContainerKind, type LootId } from '../data/loot';
import type { PickupKind } from '../data/pickups';
import { RAID } from '../data/raid';
import { WEAPONS } from '../data/weapons';
import { icon } from './icons';
import type { HudState } from './hudState';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const money = (value: number) => `R$ ${value.toLocaleString('en-US')}`;

/** Every UI string, menus included, so Portuguese can be added in one place. */
export const TEXT = {
  fps: 'FPS',
  speedUnit: 'm/s',
  plating: 'PLATE',
  reload: 'RELOAD',
  noAmmo: 'NO AMMO',
  kill: 'KILL',
  headshotKill: 'HEADSHOT',
  wave: 'WAVE',
  foesLeft: 'LEFT',
  nextWave: 'NEXT IN',
  waveKey: 'G TO START',
  waveComing: 'They are coming',
  waveCleared: 'cleared',
  pickup: { pistol_ammo: '.38 rounds', smg_ammo: 'SMG rounds', shells: 'Shells', rifle_ammo: 'Rifle rounds', plate: 'Plate', medkit: 'Medkit' } as Record<PickupKind, string>,
  health: 'Health',
  full: 'Backpack full. Tab to make room',
  noPlates: 'Out of plates',
  /** Something on the ground. */
  take: (name: string, swap: string, price: number) => `${swap ? `F: SWAP ${swap} FOR ${name}` : `F: TAKE ${name}`}${price ? `, ${money(price)}` : ''}`.toUpperCase(),
  /** A gun the player has already, whose rounds don't fit any more. */
  enough: (rounds: string) => `${rounds}: FULL`.toUpperCase(),
  noRoom: (name: string, price: number) => `${name}${price ? `, ${money(price)}` : ''}: BACKPACK FULL`.toUpperCase(),
  inventory: {
    loadout: 'LOADOUT', empty: '(empty)', close: 'Tab or F: close',
    take: 'LMB: take', store: 'LMB: put in', stow: 'LMB: into backpack', use: 'LMB: use', equip: 'LMB: equip', move: 'Drag: move', drop: 'RMB: drop',
    unload: 'LMB: take the rounds, you have this gun', enough: 'You have as many as you can carry', stays: 'Always with you',
    worth: 'Worth', each: 'Each', damage: 'Damage', loaded: 'Loaded', heals: 'Heals', amount: 'Amount',
  },
  title: 'MORRO',
  deploy: 'Prepare raid',
  recovered: 'Radio log secured. Extract for payment',
  subtitle: 'Something got out. The city is empty.',
  raid: 'Raid: Praia',
  oldRaid: 'Old map: Morro do Sereno',
  practice: 'Practice arena',
  money,
  stash: (worth: number, raids: number, out: number, best: number) =>
    `Stash ${money(worth)}. Out alive ${out} of ${raids} ${raids === 1 ? 'raid' : 'raids'}${best ? `, best haul ${money(best)}` : ''}.`,
  briefing: 'Search the houses. Signal a ride and board before the last rescue. Die and lose everything you carry.',
  open: Object.fromEntries(Object.entries(CONTAINERS).map(([k, c]) => [k, `F: OPEN ${c.name.toUpperCase()}`])) as Record<ContainerKind, string>,
  container: Object.fromEntries(Object.entries(CONTAINERS).map(([k, c]) => [k, c.name.toUpperCase()])) as Record<ContainerKind, string>,
  bag: 'BACKPACK',
  alarmBar: 'ALARM',
  raidPhase: { day: 'DAYLIGHT', dusk: 'DUSK', night: 'NIGHT', final: 'FINAL RESCUE' },
  phaseChange: { day: 'SUNSET', dusk: 'NIGHTFALL', night: 'FINAL CALL' },
  lastDeparture: 'LAST DEPARTURE',
  search: Object.fromEntries(Object.entries(CONTAINERS).map(([k, c]) => [k, `HOLD F: SEARCH ${c.name.toUpperCase()}`])) as Record<ContainerKind, string>,
  call: 'F: SIGNAL FOR A WAY OUT',
  callTrain: 'F: CALL METRO',
  callBoat: 'F: LAUNCH FIREWORKS',
  signalling: (left: number) => `SIGNAL SENT · ANSWER IN ${left}s`,
  arrival: (name: string, left: number) => `${name} · RIDE ARRIVES IN ${left}s`,
  board: (name: string, left: number) => `GET ON ${name} · LEAVES IN ${left}s`,
  stay: (left: number) => `STAY ON · LEAVING IN ${left}s`,
  extracting: 'EXTRACTING',
  cooldown: (left: number) => `NEXT CALL IN ${left}s`,
  called: 'Signal sent. No need to wait here',
  coming: 'Signal received. Your ride is on its way',
  arrived: 'Your ride is here. Get on and stay on',
  missed: 'Your ride left without you',
  final: 'Final rescue inbound',
  dusk: 'Sunset. Night is coming',
  finalBoard: 'FINAL RESCUE · GET ON AT ANY EXIT',
  expired: 'The last rescue has departed',
  alarm: 'The hill is awake',
  reported: 'Militia radio · Position reported',
  missing: 'Militia radio · Patrol missed check-in',
  dispatch: 'Militia leaving the police station',
  out: 'You got out',
  brought: (worth: number) => `Brought home ${money(worth)}.`,
  lost: (worth: number) => `Lost ${money(worth)}.`,
  lostNothing: 'Lost nothing but time.',
  raidStats: (seconds: number, kills: number) => `${clock(seconds)} on the hill, ${kills} killed.`,
  again: 'Go again',
  toTitle: 'Main menu',
  abandon: 'Leaving or restarting loses what is in your backpack.',
  paused: 'Paused',
  resume: 'Resume',
  restart: 'Restart',
  dead: 'You died',
  deadText: 'The hill keeps what it takes.',
  /** The death screen after waves. */
  reached: (wave: number, kills: number) => `You made it to wave ${wave}. ${kills} killed.`,
  settings: 'Settings',
  back: 'Back',
  reset: 'Reset to defaults',
  controls: 'Controls',
  controlList: [
    ['Move', 'W A S D'], ['Aim / Fire', 'Mouse / LMB'], ['Aim down sights', 'RMB'], ['Sprint', 'Shift'], ['Tactical sprint', 'Shift x2'],
    ['Jump / Mantle', 'Space'], ['Crouch / Slide', 'C / Ctrl'], ['Reload', 'R'], ['Kick', 'E / V'],
    ['Insert plates', 'G, hold or tap for more'], ['Search / Take / Signal', 'F'], ['Inspect', 'I'],
    ['Backpack', 'Tab'], ['Tactical map', 'M / Caps Lock'], ['Ping', 'Middle mouse / Z'],
    ['Guns', '1, 2 / Wheel'], ['Draw machete', '3'], ['Use medkit', '4'], ['Pause', 'Esc'],
    ['Practice: waves', 'N'], ['Call a Possessed', 'K'], ['Call a Sprinter', '6'], ['Call an Electrician', '7'], ['Call a Bruiser', '8'],
    ['Call a mixed group', '9'], ['Call three Gangsters', 'H'], ['Call a Scavenger', 'J'], ['Call a Militia squad', 'L'], ['Send them away', '0'],
  ],
  sensitivity: 'Sensitivity',
  adsSensitivity: 'ADS sensitivity',
  invertY: 'Invert Y',
  fov: 'Field of view',
  volume: 'Volume',
  brightness: 'Brightness',
  motion: 'Camera motion',
  toggleAds: 'Toggle aim',
  toggleSprint: 'Toggle sprint',
  toggleCrouch: 'Toggle crouch',
  look: 'Look',
  lookOptions: { crisp: 'Crisp', pixel: 'Pixel' },
  quality: 'Quality',
  qualityOptions: { low: 'Low', medium: 'Medium', high: 'High', custom: 'Custom' },
  resolution: 'Resolution',
  resolutionOptions: { low: '60%', reduced: '80%', normal: '100%', full: 'Full' },
  shadows: 'Shadows',
  shadowsOptions: { off: 'Off', moon: 'Moon', some: 'Moon and nearest lamp', all: 'Moon and lamps' },
  lights: 'Lights',
  lightsOptions: { few: 'Few', some: 'Some', many: 'Many' },
  surface: 'Surfaces',
  surfaceOptions: { plain: 'Plain', dirt: 'Dirty', full: 'Dirty and wet' },
  water: 'Water',
  waterOptions: { plain: 'Plain', full: 'Shining' },
  view: 'View distance',
  viewOptions: { near: 'Near', middle: 'Medium', far: 'Far' },
  fpsCounter: 'FPS counter',
  soundRing: 'Sound direction ring',
};

/** What an item is called. */
export const nameOf = (id: ItemId): string =>
  id in TEXT.pickup ? TEXT.pickup[id as PickupKind] : typeOf(id) === 'gun' || typeOf(id) === 'melee' ? WEAPONS[id as WeaponId].name : LOOT[id as LootId].name;

/** Screen angle of a damage source: radians clockwise from straight ahead. */
export function damageAngle(player: Vec3, yaw: number, from: Vec3): number {
  const dx = from.x - player.x;
  const dz = from.z - player.z;
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  return wrapAngle(Math.atan2(dx * c - dz * s, -dx * s - dz * c));
}

/** Health below which the screen starts to close in, and below which it beats and loses colour. */
const HURT_FROM = 50;
const CRITICAL = 30;
/** Metres at which the loudness bar is full, and seconds it stays amber after an enemy heard the player. */
const LOUDEST = 100;
const HEARD_TIME = 1.6;
/** Milliseconds a pickup stays listed, and until when more of the same joins it. How many are listed at once. */
const FEED = { time: 2600, join: 1800, rows: 5 };
/** Damage that draws the thickest arc. */
const HEAVY_HIT = 35;

/** One family of direction arcs: red for damage, grey for sounds. */
interface ArcStyle {
  className: string;
  count: number;
  /** Seconds on screen, and how many of them are spent fading. */
  time: number;
  fade: number;
  /** A new source within this angle (radians) refreshes an arc instead of adding one. */
  merge: number;
  /** Half the arc's length, degrees. */
  span: number;
  /** Stroke width in viewBox units at strength 0 and 1, and opacity likewise. */
  width: [number, number];
  opacity: [number, number];
}
const DAMAGE: ArcStyle = { className: 'm-arc', count: 6, time: 1.3, fade: 0.6, merge: 0.4, span: 23, width: [3.4, 7], opacity: [0.95, 1] };
const SOUND: ArcStyle = { className: 'm-noise', count: 8, time: 0.8, fade: 0.8, merge: 0.35, span: 13, width: [0.6, 2.4], opacity: [0.4, 0.85] };

const HTML = `
<div class="m-vignette m-drain"></div>
<div class="m-vignette m-low"></div>
<div class="m-vignette m-critical"></div>
<div class="m-vignette m-heart"><div class="m-vignette"></div></div>
<div class="m-vignette m-flash"></div>
<div class="m-vignette m-death red"></div>
<div class="m-vignette m-death black"></div>
<div class="m-noises"></div>
<div class="m-arcs"></div>
<div class="m-center">
  <div class="m-cross">
    <i class="m-tick t"></i><i class="m-tick b"></i><i class="m-tick l"></i><i class="m-tick r"></i>
  </div>
  <svg class="m-ring" viewBox="-300 -300 600 600"><circle class="o"/><circle class="i"/></svg>
  <svg class="m-charge" viewBox="-30 -30 60 60"><circle r="22" pathLength="100" transform="rotate(-90)"/></svg>
  <i class="m-dot"></i>
  ${['body', 'head', 'kill'].map((k) => `<svg class="m-hit ${k}" viewBox="-20 -20 40 40">
    <path class="o" d="M-13-13-6-6M13-13 6-6M-13 13-6 6M13 13 6 6"/>
    <path class="i" d="M-13-13-6-6M13-13 6-6M-13 13-6 6M13 13 6 6"/></svg>`).join('')}
  <div class="m-tac"><i></i></div>
  <div class="m-prompt"></div>
  <div class="m-confirm"></div>
</div>
<div class="m-toast"></div>
<div class="m-wave"><b></b><span></span></div>
<div class="m-loud"><i></i></div>
<div class="m-raid">
  <div class="m-raid-clock">
    <strong aria-live="polite"></strong>
    <div class="m-next-phase"><span></span><b></b></div>
    <div class="m-departure"><span>${TEXT.lastDeparture}</span><b></b></div>
    <small class="m-objective" hidden></small>
  </div>
  <div class="m-alarm"><span>${TEXT.alarmBar}</span><div class="m-bar"><i></i></div></div>
  <div class="m-bag"><span>${TEXT.bag}</span><b></b><div class="m-slots"></div></div>
</div>
<div class="m-exits"></div>
<div class="m-use"><span></span><div class="m-bar"><i></i></div></div>
<div class="m-feed"></div>
<div class="m-fps"></div>
<div class="m-speed"></div>
<div class="m-vitals">
  <div class="m-insert"><span>${TEXT.plating}</span><div class="m-bar"><i></i></div></div>
  <div class="m-platerow"><div class="m-plates"></div><div class="m-spare"><i></i><b></b></div></div>
  <div class="m-healthrow">
    <b class="m-hp"></b>
    <div class="m-health"><div class="m-bar"><i></i></div><em></em></div>
  </div>
</div>
<div class="m-ammo">
  <div class="m-weapon"></div>
  <div class="m-count"><b></b><span></span></div>
  <div class="m-reload m-bar"><i></i></div>
</div>`;

/** A CSS animation that can be restarted at any rate without forcing a style recalculation. */
function anim(el: Element, frames: Keyframe[], duration: number): Animation {
  return new Animation(new KeyframeEffect(el, frames, { duration, easing: 'ease-out' }), document.timeline);
}
function restart(a: Animation) {
  a.cancel();
  a.play();
}

interface Arc {
  el: HTMLElement;
  /** World position of the source. */
  x: number;
  z: number;
  time: number;
  strength: number;
  angle: number;
  alpha: number;
}

/** A pool of arcs that stay pointed at world positions while the player turns and moves. */
class ArcRing {
  private readonly arcs: Arc[] = [];
  private readonly player = { x: 0, y: 0, z: 0 };
  private readonly source = { x: 0, y: 0, z: 0 };
  private yaw = 0;

  constructor(parent: HTMLElement, private readonly style: ArcStyle) {
    const a = (style.span * Math.PI) / 180;
    const x = (44 * Math.sin(a)).toFixed(2);
    const y = (-44 * Math.cos(a)).toFixed(2);
    const d = `M-${x} ${y}A44 44 0 0 1 ${x} ${y}`;
    for (let i = 0; i < style.count; i++) {
      const el = parent.appendChild(document.createElement('div'));
      el.className = style.className;
      el.innerHTML = `<svg viewBox="-50 -50 100 100"><path class="halo" d="${d}"/><path class="o" d="${d}"/><path class="i" d="${d}"/></svg>`;
      this.arcs.push({ el, x: 0, z: 0, time: 0, strength: 0, angle: 0, alpha: 0 });
    }
  }

  follow(x: number, z: number, yaw: number) {
    this.player.x = x;
    this.player.z = z;
    this.yaw = yaw;
  }

  add(from: Vec3, strength: number) {
    const angle = this.angleTo(from.x, from.z);
    let arc = this.arcs.find((a) => a.time > 0 && Math.abs(wrapAngle(this.angleTo(a.x, a.z) - angle)) < this.style.merge);
    if (arc) strength = Math.max(strength, arc.strength * this.remaining(arc));
    // With the pool full, the faintest arc makes way.
    else arc = this.arcs.reduce((a, b) => (this.weight(b) < this.weight(a) ? b : a));
    arc.x = from.x;
    arc.z = from.z;
    arc.time = this.style.time;
    arc.strength = strength;
    const [lo, hi] = this.style.width;
    arc.el.style.setProperty('--w', `${(lo + (hi - lo) * strength).toFixed(2)}px`);
    arc.alpha = -1;
    this.draw(arc);
  }

  update(dt: number) {
    for (const a of this.arcs) {
      if (a.time <= 0) continue;
      a.time = Math.max(0, a.time - dt);
      this.draw(a);
    }
  }

  clear() {
    for (const a of this.arcs) {
      a.time = 0;
      this.draw(a);
    }
  }

  private angleTo(x: number, z: number) {
    this.source.x = x;
    this.source.z = z;
    return damageAngle(this.player, this.yaw, this.source);
  }

  private remaining(a: Arc) {
    return Math.min(1, a.time / this.style.fade);
  }

  private weight(a: Arc) {
    return this.remaining(a) * (0.2 + a.strength);
  }

  private draw(a: Arc) {
    const [lo, hi] = this.style.opacity;
    const alpha = Math.round(this.remaining(a) * (lo + (hi - lo) * a.strength) * 50) / 50;
    if (alpha !== a.alpha) a.el.style.opacity = String((a.alpha = alpha));
    if (a.time <= 0) return;
    const angle = Math.round(this.angleTo(a.x, a.z) * 100) / 100;
    if (angle !== a.angle) a.el.style.transform = `rotate(${(a.angle = angle)}rad)`;
  }
}

export class Hud {
  showSpeed = false;
  private readonly el = document.createElement('div');
  /** Last value written per DOM property, so unchanged frames touch nothing. */
  private readonly cache = new Map<string, number | string>();
  private readonly damage: ArcRing;
  private readonly noises: ArcRing;
  private readonly kick: Animation[];
  private readonly heart: Animation;
  private readonly death: Animation[];
  private dead = false;
  private readonly plates: HTMLElement[] = [];
  private gap = -1;
  private heard = 0;
  private readonly feed: { el: HTMLElement; name: string; amount: number; since: number; fade: Animation }[] = [];
  private readonly hits: Record<'body' | 'head' | 'kill', Animation>;
  private readonly confirm: Animation;
  private readonly flash: Animation;
  private readonly toast: Animation;

  constructor(root: HTMLElement) {
    this.el.className = 'm-hud';
    this.el.innerHTML = HTML;
    root.appendChild(this.el);
    this.damage = new ArcRing(this.q('.m-arcs'), DAMAGE);
    this.noises = new ArcRing(this.q('.m-noises'), SOUND);
    const hit = (kind: string, from: number, to: number, ms: number) => anim(this.q(`.m-hit.${kind}`), [
      { opacity: 1, transform: `scale(${from})` },
      { opacity: 1, transform: 'scale(1)', offset: 0.45 },
      { opacity: 0, transform: `scale(${to})` },
    ], ms);
    this.hits = { body: hit('body', 1.25, 0.95, 180), head: hit('head', 1.6, 1, 260), kill: hit('kill', 2.2, 1.15, 450) };
    this.confirm = anim(this.q('.m-confirm'), [
      { opacity: 0, transform: 'translate(-50%, 0.5em)' },
      { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.1 },
      { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.75 },
      { opacity: 0, transform: 'translate(-50%, 0)' },
    ], 900);
    this.flash = anim(this.q('.m-flash'), [{ opacity: 1 }, { opacity: 0.85, offset: 0.25 }, { opacity: 0 }], 380);
    this.kick = ['.m-cross', '.m-ring'].map((sel) => anim(this.q(sel), [{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], 180));
    // Two thumps and a rest.
    this.heart = anim(this.q('.m-heart > div'), [
      { opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.25, offset: 0.2 },
      { opacity: 0.75, offset: 0.3 }, { opacity: 0, offset: 0.6 }, { opacity: 0 },
    ], 1100);
    this.heart.effect!.updateTiming({ iterations: Infinity, easing: 'linear' });
    const fade = (sel: string, delay: number, duration: number) => {
      const a = anim(this.q(sel), [{ opacity: 0 }, { opacity: 1 }], duration);
      a.effect!.updateTiming({ delay, fill: 'both' });
      return a;
    };
    this.death = [fade('.m-death.red', 0, 250), fade('.m-death.black', 150, 900)];
    this.toast = anim(this.q('.m-toast'), [
      { opacity: 0, transform: 'translate(-50%, -0.6em)' },
      { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.07 },
      { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.85 },
      { opacity: 0, transform: 'translate(-50%, 0)' },
    ], 2600);
  }

  setVisible(v: boolean) {
    this.el.style.display = v ? '' : 'none';
  }

  update(s: HudState, dt: number) {
    if (this.dead && s.health > 0) this.revive();
    this.crosshair(s, dt);
    this.wave(s);
    this.loudness(s, dt);
    this.raid(s);
    this.use(s);
    this.vitals(s);
    this.ammo(s);
    this.dying(s);

    for (const ring of [this.damage, this.noises]) {
      ring.follow(s.x, s.z, s.yaw);
      ring.update(dt);
    }
    if (this.changed('soundRing', settings.soundRing ? 1 : 0)) this.q('.m-noises').hidden = !settings.soundRing;

    const fps = settings.fpsCounter ? Math.round(s.fps) : -1;
    if (this.changed('fps', fps)) this.q('.m-fps').textContent = fps < 0 ? '' : `${fps} ${TEXT.fps}`;
    const speed = this.showSpeed ? Math.round(s.speed * 10) : -1;
    if (this.changed('speed', speed)) this.q('.m-speed').textContent = speed < 0 ? '' : `${(speed / 10).toFixed(1)} ${TEXT.speedUnit}`;
  }

  handle(e: GameEvent, playerPos: Vec3, playerYaw: number) {
    if (e.type === 'hit') {
      const kind = e.killed ? 'kill' : e.zone === 'head' ? 'head' : 'body';
      const { body, head, kill } = this.hits;
      // Trailing pellets must not wipe the kill marker of the same blast.
      if (kind !== 'kill' && kill.playState === 'running' && Number(kill.currentTime) < 150) return;
      body.cancel();
      head.cancel();
      kill.cancel();
      this.hits[kind].play();
      if (e.killed) {
        const el = this.q('.m-confirm');
        el.textContent = e.zone === 'head' ? TEXT.headshotKill : TEXT.kill;
        el.classList.toggle('head', e.zone === 'head');
        restart(this.confirm);
      }
    } else if (e.type === 'hurt') {
      const el = this.q('.m-flash');
      el.classList.toggle('plate', e.plate);
      el.classList.toggle('broke', e.plateBroke);
      restart(this.flash);
      this.kick.forEach(restart);
      if (e.from) {
        this.damage.follow(playerPos.x, playerPos.z, playerYaw);
        this.damage.add(e.from, clamp(e.damage / HEAVY_HIT, 0, 1));
      }
    } else if (e.type === 'sound') {
      if (!settings.soundRing || !e.cue || !e.pos) return;
      const near = 1 - Math.hypot(e.pos.x - playerPos.x, e.pos.z - playerPos.z) / e.cue;
      if (near <= 0) return;
      this.noises.follow(playerPos.x, playerPos.z, playerYaw);
      this.noises.add(e.pos, near);
    } else if (e.type === 'pickup') {
      // What comes out of a container is shown there.
      if (e.cell === undefined) this.gained(e.item, e.amount);
    } else if (e.type === 'healed') {
      this.gained('medkit', Math.round(e.amount), TEXT.health);
    } else if (e.type === 'full' || e.type === 'noPlates') {
      this.say(TEXT[e.type]);
    } else if (e.type === 'raid') {
      if (e.state !== 'out') this.say(TEXT[e.state]);
    } else if (e.type === 'message' || e.type === 'wave') {
      this.say(e.type === 'message' ? e.text
        : e.state === 'coming' ? TEXT.waveComing : `${TEXT.wave} ${e.number}${e.state === 'cleared' ? ` ${TEXT.waveCleared}` : ''}`);
    } else if (e.type === 'heard') {
      this.heard = HEARD_TIME;
    } else if (e.type === 'died') {
      this.dead = true;
      this.el.classList.add('dead');
      this.damage.clear();
      this.noises.clear();
      this.heart.cancel();
      this.death.forEach(restart);
    }
  }

  private say(text: string) {
    this.q('.m-toast').textContent = text;
    restart(this.toast);
  }

  /** Adds a line about something collected, or raises the one that is still there. */
  private gained(item: ItemId, amount: number, name = nameOf(item)) {
    const now = performance.now();
    let row = this.feed.find((r) => r.name === name && now - r.since < FEED.join);
    if (!row) {
      const el = this.q('.m-feed').appendChild(document.createElement('div'));
      el.innerHTML = `${icon(item)}<span></span>`;
      row = { el, name, amount: 0, since: now, fade: el.animate([
        { opacity: 0, transform: 'translate(-9em, 1.5em) scale(1.5)' },
        { opacity: 1, transform: 'translate(0, 0) scale(1)', offset: 0.1, easing: 'linear' },
        { opacity: 1, transform: 'translate(0, 0) scale(1)', offset: 0.85 },
        { opacity: 0, transform: 'translate(2em, 0) scale(1)' },
      ], { duration: FEED.time, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }) };
      this.feed.push(row);
      const line = row;
      line.fade.onfinish = () => {
        el.remove();
        this.feed.splice(this.feed.indexOf(line), 1);
      };
      if (this.feed.length > FEED.rows) this.feed[0].fade.finish();
    } else {
      // Stays as long as a new one, without coming in again.
      row.fade.currentTime = Math.min(Number(row.fade.currentTime), FEED.time * 0.12);
      row.since = now;
      row.el.firstElementChild!.animate([{ scale: 1.5 }, { scale: 1 }], 200);
    }
    row.amount += amount;
    const type = typeOf(item), many = type === 'ammo' || type === 'armor' || name === TEXT.health;
    row.el.lastElementChild!.textContent = type === 'money' ? `+${money(row.amount * LOOT.cash.value)}` : many ? `+${row.amount} ${name}`
      : `${name}${row.amount > 1 ? ` x${row.amount}` : ''}`;
  }

  /** What the use key does. */
  private use(s: HudState) {
    if (this.changed('looting', s.looting ? 1 : 0)) this.el.classList.toggle('looting', s.looting);
    if (this.changed('use', s.prompt)) {
      this.q('.m-use').style.opacity = s.prompt ? '1' : '0';
      if (s.prompt) this.q('.m-use span').textContent = s.prompt;
    }
    this.scale('doing', '.m-use i', s.doing);
  }

  /** Backpack, alarm, raid clock and ways out. */
  private raid(s: HudState) {
    if (this.changed('raid', s.raid ? 1 : 0)) {
      this.el.classList.toggle('in-raid', s.raid);
      for (const sel of ['.m-raid', '.m-exits']) this.q(sel).style.display = s.raid ? '' : 'none';
    }
    if (!s.raid) return;
    this.raidClock(s.raidPhase, s.raidTime);
    if (this.changed('objective', s.objective)) {
      const line = this.q('.m-objective');
      line.hidden = !s.objective;
      line.textContent = s.objective;
    }
    if (this.changed('bag', s.bag) || this.changed('worth', s.worth)) {
      this.q('.m-bag b').textContent = money(s.worth);
      this.q('.m-slots').innerHTML = Array.from({ length: s.bagSize }, (_, i) => `<i${i < s.bag ? ' class="full"' : ''}></i>`).join('');
    }
    if (this.changed('alarmVisible', Number(s.alarm > 0))) this.q('.m-alarm').style.display = s.alarm > 0 ? '' : 'none';
    this.scale('alarm', '.m-alarm i', s.alarm);
    const box = this.q('.m-exits');
    while (box.children.length < s.exits.length) box.appendChild(document.createElement('div'));
    for (let i = 0; i < s.exits.length; i++) {
      const e = s.exits[i], el = box.children[i] as HTMLElement;
      if (this.changed(EXIT_KEYS[i][0], e.shown ? 1 : 0)) el.style.display = e.shown ? '' : 'none';
      if (!e.shown) continue;
      if (this.changed(EXIT_KEYS[i][1], e.x * 10_000 + e.y)) el.style.transform = `translate(${e.x}px, ${e.y}px) translate(-50%, -50%)`;
      if (this.changed(EXIT_KEYS[i][2], e.far) || el.dataset.stop !== e.name) {
        el.dataset.stop = e.name;
        el.textContent = `${e.name} ${e.far} m`;
      }
    }
  }

  private raidClock(phase: HudState['raidPhase'], elapsed: number) {
    const speed = RAID.debug.speed;
    const speedChanged = this.changed('clockSpeed', speed);
    if (this.changed('raidPhase', phase) || speedChanged) {
      this.q('.m-raid-clock').dataset.phase = phase;
      this.q('.m-raid-clock strong').textContent = TEXT.raidPhase[phase] + (speed > 1 ? ' ×' + speed : '');
      this.q('.m-next-phase').hidden = phase === 'final';
      if (phase !== 'final') this.q('.m-next-phase span').textContent = TEXT.phaseChange[phase];
    }
    const { dusk, night, finalCall, departure } = RAID.clock;
    if (phase !== 'final') {
      const next = phase === 'day' ? dusk : phase === 'dusk' ? night : finalCall;
      const left = Math.max(0, Math.ceil(next - elapsed));
      if (this.changed('nextRaidPhase', left)) this.q('.m-next-phase b').textContent = clock(left);
    }
    const left = Math.max(0, Math.ceil(departure - elapsed));
    if (this.changed('lastDeparture', left)) this.q('.m-departure b').textContent = clock(left);
  }

  private revive() {
    this.dead = false;
    this.el.classList.remove('dead');
    for (const a of this.death) a.cancel();
    this.cache.delete('beat');
  }

  /** The screen closes in as health drops, and opens again as it comes back. */
  private dying(s: HudState) {
    const hp = Math.round(clamp(s.health, 0, s.healthMax));
    if (this.changed('wounds', hp)) {
      const hurt = clamp((HURT_FROM - hp) / HURT_FROM, 0, 1);
      const critical = clamp((CRITICAL - hp) / (CRITICAL - 5), 0, 1);
      const under = hp < CRITICAL;
      this.q('.m-low').style.opacity = String(Math.min(1, hurt * 1.8));
      this.q('.m-critical').style.opacity = String(under ? 0.45 + 0.55 * critical : 0);
      this.q('.m-heart').style.opacity = String(under ? 0.55 + 0.45 * critical : 0);
      const drain = this.q('.m-drain');
      // Removed entirely while healthy, so the filter costs nothing in normal play.
      drain.style.display = under ? 'block' : 'none';
      drain.style.backdropFilter = under ? `saturate(${(0.55 - 0.45 * critical).toFixed(2)})` : '';
    }
    const beating = hp < CRITICAL && !this.dead ? 1 : 0;
    if (this.changed('beat', beating)) {
      if (beating) this.heart.play();
      else this.heart.cancel();
    }
    // 55 beats a minute at the threshold, about 130 near death. Stepped so the rate is not rewritten constantly.
    const rate = Math.round((1 + 1.4 * clamp((CRITICAL - hp) / CRITICAL, 0, 1)) * 10) / 10;
    if (beating && this.changed('rate', rate)) this.heart.updatePlaybackRate(rate);
  }

  private crosshair(s: HudState, dt: number) {
    const melee = s.weapon === 'machete';
    if (this.changed('weaponId', s.weapon)) this.el.dataset.weapon = s.weapon;

    this.gap = this.gap < 0 ? s.spreadPx : damp(this.gap, s.spreadPx, 35, dt);
    const gap = Math.round(this.gap * 2) / 2;
    if (this.changed('gap', gap)) {
      this.q('.m-cross').style.setProperty('--gap', `${gap}px`);
      const r = String(Math.max(6, gap));
      for (const c of this.q('.m-ring').children) c.setAttribute('r', r);
    }

    const alpha = melee ? 1 : Math.round(Math.max(0, 1 - s.aim * 1.6) * 20) / 20;
    if (this.changed('crossAlpha', alpha)) {
      for (const sel of ['.m-cross', '.m-ring', '.m-dot']) this.q(sel).style.opacity = String(alpha);
    }

    const charge = melee ? Math.round(s.charge * 100) : 0;
    if (this.changed('charge', charge)) {
      const el = this.q('.m-charge');
      el.style.opacity = charge ? '1' : '0';
      el.style.strokeDashoffset = String(100 - charge);
      el.classList.toggle('full', charge >= 100);
    }

    const tac = Math.round(s.tacCharge * 100);
    if (this.changed('tac', tac)) {
      const el = this.q('.m-tac');
      el.style.opacity = tac < 100 ? '1' : '0';
      (el.firstElementChild as HTMLElement).style.transform = `scaleX(${tac / 100})`;
    }
  }

  private wave(s: HudState) {
    if (this.changed('wave', s.wave)) {
      this.q('.m-wave').style.opacity = s.wave ? '1' : '0';
      this.q('.m-wave b').textContent = `${TEXT.wave} ${s.wave}`;
    }
    const rest = Math.ceil(s.rest);
    if (this.changed('foes', rest > 0 ? -rest : s.foes)) {
      this.q('.m-wave span').textContent = rest > 0 ? `${TEXT.nextWave} ${rest} · ${TEXT.waveKey}` : `${s.foes} ${TEXT.foesLeft}`;
    }
  }

  /** Grows with how far the player is heard. The root brings steps and gunshots onto one scale. */
  private loudness(s: HudState, dt: number) {
    this.scale('loud', '.m-loud i', Math.sqrt(s.loudness / LOUDEST));
    this.heard = Math.max(0, this.heard - dt);
    if (this.changed('heard', this.heard > 0 ? 1 : 0)) this.q('.m-loud').classList.toggle('heard', this.heard > 0);
  }

  private vitals(s: HudState) {
    const hp = Math.max(0, Math.ceil(s.health));
    if (this.changed('hp', hp)) {
      this.q('.m-hp').textContent = String(hp);
      this.q('.m-vitals').classList.toggle('low', hp < CRITICAL);
    }
    this.scale('health', '.m-health .m-bar i', s.health / s.healthMax);
    const cap = Math.round((s.regenCap / s.healthMax) * 1000) / 10;
    if (this.changed('cap', cap)) this.q('.m-health em').style.left = `${cap}%`;

    if (this.plates.length !== s.plates.length) {
      const box = this.q('.m-plates');
      box.textContent = '';
      this.plates.length = 0;
      for (let i = 0; i < s.plates.length; i++) {
        const seg = box.appendChild(document.createElement('div'));
        this.plates.push(seg.appendChild(document.createElement('i')));
        this.cache.delete(PLATE_KEYS[i]);
      }
    }
    for (let i = 0; i < s.plates.length; i++) {
      const v = Math.round(Math.min(1, Math.max(0, s.plates[i] / s.platePoints)) * 100);
      if (this.changed(PLATE_KEYS[i], v)) this.plates[i].style.transform = `scaleX(${v / 100})`;
    }

    if (this.changed('spare', s.spare)) {
      this.q('.m-spare b').textContent = String(s.spare);
      this.q('.m-spare').classList.toggle('none', s.spare === 0);
    }
    const inserting = s.inserting > 0 ? 1 : 0;
    if (this.changed('inserting', inserting)) this.q('.m-insert').style.opacity = String(inserting);
    this.scale('insert', '.m-insert .m-bar i', s.inserting);
  }

  private ammo(s: HudState) {
    const melee = s.weapon === 'machete';
    if (this.changed('weaponName', s.weaponName)) this.q('.m-weapon').textContent = s.weaponName;

    const red = !melee && s.mag <= Math.max(1, Math.floor(s.magSize * 0.15));
    const amber = !melee && !red && s.mag <= Math.ceil(s.magSize * 0.34);
    const level = red ? 'red' : amber ? 'amber' : '';
    if (this.changed('level', level)) this.q('.m-count').className = `m-count ${level}`;
    if (this.changed('mag', s.mag)) this.q('.m-count b').textContent = String(s.mag);
    if (this.changed('reserve', s.reserve)) this.q('.m-count span').textContent = s.reserve < 0 ? '∞' : String(s.reserve);

    const reloading = s.reloading > 0 ? 1 : 0;
    if (this.changed('reloading', reloading)) this.q('.m-reload').style.opacity = String(reloading);
    this.scale('reload', '.m-reload i', s.reloading);

    let prompt = '';
    if (!melee && !reloading) {
      if (s.mag === 0 && s.reserve === 0) prompt = TEXT.noAmmo;
      else if (red && s.reserve !== 0 && s.mag < s.magSize) prompt = TEXT.reload;
    }
    if (this.changed('prompt', prompt)) {
      const el = this.q('.m-prompt');
      el.textContent = prompt;
      el.classList.toggle('empty', s.mag === 0);
    }
  }

  private scale(key: string, sel: string, v: number) {
    const q = Math.round(Math.min(1, Math.max(0, v)) * 500) / 500;
    if (this.changed(key, q)) this.q(sel).style.transform = `scaleX(${q})`;
  }

  private changed(key: string, v: number | string) {
    if (this.cache.get(key) === v) return false;
    this.cache.set(key, v);
    return true;
  }

  private readonly found = new Map<string, HTMLElement>();
  private q(sel: string): HTMLElement {
    let el = this.found.get(sel);
    if (!el) this.found.set(sel, (el = this.el.querySelector<HTMLElement>(sel)!));
    return el;
  }
}

/** Prebuilt so the per-frame loops build no strings. */
const EXIT_KEYS = Array.from({ length: 4 }, (_, i) => [`exit${i}`, `exitAt${i}`, `exitFar${i}`]);
const PLATE_KEYS = Array.from({ length: 8 }, (_, i) => `plate${i}`);
