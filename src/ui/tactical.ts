import './tactical.css';
import { Vector3, type PerspectiveCamera } from 'three';
import { clamp } from '../core/math';
import { LANDMARKS } from '../data/landmarks';
import type { MapName } from '../data/maps';
import { RAID } from '../data/raid';
import { PICKUPS } from '../data/pickups';
import { TACTICAL as T } from '../data/tactical';
import type { Exit } from '../sim/raid';
import type { Sim } from '../sim/sim';
import { rayCapsule } from '../sim/weapons';
import type { CompiledMap } from '../world/compile';
import { newHit } from '../world/trace';
import { mapBase } from './mapBase';

const gold = '#ffba40', white = '#fff8ea', ink = '#101719';
const html = `
<div class="m-mini" hidden><canvas width="384" height="384"></canvas><div><b>M · MAP</b><span>N <i>↑</i></span></div></div>
<div class="m-waypoint" hidden><i></i><span></span></div>
<section class="m-tactical" aria-label="Tactical map" hidden>
  <header><strong></strong><span></span><button data-close>Close · Esc</button></header>
  <canvas class="m-atlas" aria-label="Click to place a waypoint"></canvas>
  <nav aria-label="Extraction points"></nav>
  <footer><span>▲ You　 <b>◇ Ping</b>　 N ↑　 ·　Left or middle-click to ping　 ·　Right-click to clear　 ·　Drag to pan　 ·　Wheel to zoom</span>
    <button data-fit>Fit map</button><button data-clear-ping>Clear ping</button></footer>
</section>`;

type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const clock = (seconds: number) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

/** A north-up projection shared by artwork, markers and pointer input. */
class Projection {
  x = 0;
  z = 0;
  scale = 1;
  width = 0;
  height = 0;
  px(x: number) { return (x - this.x) * this.scale + this.width / 2; }
  py(z: number) { return (z - this.z) * this.scale + this.height / 2; }
  world(u: number, v: number) {
    return { x: this.x + (u - this.width / 2) / this.scale, z: this.z + (v - this.height / 2) / this.scale };
  }
}

export class Tactical {
  private readonly mini: HTMLElement;
  private readonly small: HTMLCanvasElement;
  private readonly north: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly atlas: HTMLCanvasElement;
  private readonly marker: HTMLElement;
  private readonly label: HTMLElement;
  private readonly clear: HTMLButtonElement;
  private readonly view = new Projection();
  private readonly local = new Projection();
  private readonly projected = new Vector3();
  private base?: ReturnType<typeof mapBase>;
  private sim!: Sim;
  private name!: MapName;
  private buttons: HTMLButtonElement[] = [];
  private zoom = 1;
  private next = 0;
  private yaw = 0;
  ping: Vector3 | null = null;

  constructor(root: HTMLElement, close: () => void) {
    root.insertAdjacentHTML('beforeend', html);
    this.mini = root.querySelector('.m-mini')!;
    this.small = this.mini.querySelector('canvas')!;
    this.north = this.mini.querySelector('i')!;
    this.marker = root.querySelector('.m-waypoint')!;
    this.label = this.marker.querySelector('span')!;
    this.panel = root.querySelector('.m-tactical')!;
    this.atlas = this.panel.querySelector('canvas')!;
    this.clear = this.panel.querySelector('[data-clear-ping]')!;
    this.clear.onclick = () => this.mark(null);
    this.panel.querySelector<HTMLButtonElement>('[data-close]')!.onclick = close;
    this.panel.querySelector<HTMLButtonElement>('[data-fit]')!.onclick = () => this.fit();
    this.controls();
  }

  load(sim: Sim, map: CompiledMap, name: MapName) {
    this.sim = sim;
    this.name = name;
    this.base = sim.raid.exits.length ? mapBase(map, name) : undefined;
    this.panel.querySelector('strong')!.textContent = name === 'rio' ? 'RIO / PRAIA' : 'MORRO DO SERENO';
    this.buttons = sim.raid.exits.map((_, i) => {
      const b = document.createElement('button');
      b.onclick = () => this.mark(new Vector3().copy(sim.raid.exits[i].pos));
      return b;
    });
    this.panel.querySelector('nav')!.replaceChildren(...this.buttons);
    this.reset();
  }

  reset() {
    this.mark(null);
    this.show(false);
    this.mini.hidden = true;
  }

  show(open: boolean) {
    this.panel.hidden = !open;
    this.next = 0;
    if (open) {
      this.mini.hidden = this.marker.hidden = true;
      this.fit();
    }
  }

  private fit() {
    const b = this.base!;
    this.zoom = 1;
    this.view.x = b.x + b.width / 2;
    this.view.z = b.z + b.depth / 2;
    this.next = 0;
  }

  private mark(p: Vector3 | null) {
    this.ping = p;
    this.clear.disabled = !p;
    this.next = 0;
    if (!p) this.marker.hidden = true;
  }

  /** Capture a location once. Actors never become live trackers and walls stop the ray. */
  aim(camera: PerspectiveCamera) {
    if (!this.base) return;
    const from = camera.position, dir = camera.getWorldDirection(new Vector3());
    const range = Math.hypot(this.base.width, this.base.depth);
    const hit = this.sim.world.ray(from, from.clone().addScaledVector(dir, range), newHit());
    let far = hit.hit ? hit.fraction * range : Infinity;
    for (const a of this.sim.actors) {
      if (!a.alive) continue;
      for (const h of a.hitboxes()) {
        const d = rayCapsule(from, dir, h.a, h.b, h.r);
        if (d >= 0 && d < far) far = d;
      }
    }
    const center = new Vector3();
    for (const item of this.sim.pickups.items) {
      if (item.away > 0) continue;
      center.copy(item.pos);
      center.y += PICKUPS.hover;
      const along = center.clone().sub(from).dot(dir);
      if (along <= 0 || along >= far) continue;
      if (from.clone().addScaledVector(dir, along).distanceTo(center) < T.itemRadius) far = along;
    }
    if (!Number.isFinite(far)) return;
    const p = from.clone().addScaledVector(dir, far);
    this.mark(this.ping && p.distanceTo(this.ping) < T.clearRadius ? null : p);
  }

  private select(u: number, v: number) {
    const b = this.base!, { x, z } = this.view.world(u, v);
    for (const e of this.sim.raid.exits) {
      if (distance(e.pos, { x, z }) * this.view.scale < 14) return this.mark(new Vector3().copy(e.pos));
    }
    if (x < b.x || z < b.z || x > b.x + b.width || z > b.z + b.depth) return;
    const hit = this.sim.world.ray({ x, y: T.ceiling, z }, { x, y: T.floor, z }, newHit());
    this.mark(new Vector3(x, hit.hit ? hit.end.y : this.sim.sea?.y ?? this.sim.player.pos.y, z));
  }

  private controls() {
    const c = this.atlas, v = this.view;
    let drag: { u: number; v: number; x: number; z: number; moved: boolean } | null = null;
    c.oncontextmenu = (e) => { e.preventDefault(); this.mark(null); };
    c.onpointerdown = (e) => {
      if (e.button === 1) {
        e.preventDefault(); // Avoid middle-button autoscroll.
        this.select(e.offsetX, e.offsetY);
        return;
      }
      if (e.button !== 0) return;
      c.setPointerCapture(e.pointerId);
      drag = { u: e.offsetX, v: e.offsetY, x: v.x, z: v.z, moved: false };
    };
    c.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.offsetX - drag.u, dy = e.offsetY - drag.v;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      v.x = drag.x - dx / v.scale;
      v.z = drag.z - dy / v.scale;
      this.next = 0;
    };
    c.onpointerup = (e) => {
      if (drag && !drag.moved) this.select(e.offsetX, e.offsetY);
      drag = null;
    };
    c.onlostpointercapture = () => { drag = null; };
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const anchor = v.world(e.offsetX, e.offsetY), old = this.zoom;
      this.zoom = clamp(old * Math.exp(-e.deltaY * 0.0015), 1, T.maxZoom);
      if (this.zoom === 1) return this.fit();
      v.scale *= this.zoom / old;
      const after = v.world(e.offsetX, e.offsetY);
      v.x += anchor.x - after.x;
      v.z += anchor.z - after.z;
      this.next = 0;
    }, { passive: false });
  }

  update(active: boolean, camera: PerspectiveCamera, yaw: number) {
    const visible = active && !!this.base && this.panel.hidden;
    if (this.mini.hidden === visible) this.mini.hidden = !visible;
    if (!active || !this.base) {
      if (!this.marker.hidden) this.marker.hidden = true;
      return;
    }
    this.yaw = yaw;
    if (visible && this.ping) this.project(camera, this.ping);
    const now = performance.now();
    if (now < this.next) return;
    this.next = now + 1000 / T.hz;
    if (!visible) return this.full();
    const p = this.sim.player.pos, v = this.local;
    v.x = p.x;
    v.z = p.z;
    v.width = v.height = this.small.width;
    v.scale = v.width / T.span;
    this.draw(this.small.getContext('2d')!, v, true);
  }

  private project(camera: PerspectiveCamera, p: Vector3) {
    const q = this.projected.copy(p).applyMatrix4(camera.matrixWorldInverse);
    if (q.z >= 0) {
      q.x = Math.sign(q.x || 1) * 2;
      q.y = 0;
    } else q.applyMatrix4(camera.projectionMatrix);
    const edge = Math.max(1, Math.abs(q.x) / 0.90, Math.abs(q.y) / 0.84);
    if (this.marker.hidden) this.marker.hidden = false;
    this.marker.style.left = (50 + 50 * q.x / edge) + '%';
    this.marker.style.top = (50 - 50 * q.y / edge) + '%';
    const metres = Math.round(p.distanceTo(camera.position)) + ' m';
    if (this.label.textContent !== metres) this.label.textContent = metres;
  }

  private full() {
    const c = this.atlas, b = this.base!, v = this.view, raid = this.sim.raid;
    const ratio = Math.min(devicePixelRatio, 2);
    v.width = c.clientWidth;
    v.height = c.clientHeight;
    if (!v.width || !v.height) return;
    if (c.width !== Math.round(v.width * ratio)) c.width = Math.round(v.width * ratio);
    if (c.height !== Math.round(v.height * ratio)) c.height = Math.round(v.height * ratio);
    v.scale = this.zoom * Math.min(v.width / b.width, v.height / b.depth);
    const dx = Math.min(b.width, v.width / v.scale) / 2, dz = Math.min(b.depth, v.height / v.scale) / 2;
    v.x = clamp(v.x, b.x + dx, b.x + b.width - dx);
    v.z = clamp(v.z, b.z + dz, b.z + b.depth - dz);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.draw(ctx, v, false);
    const title = this.panel.querySelector('header span')!;
    const time = raid.phase.toUpperCase() + '  ·  LAST RESCUE ' + clock(Math.ceil(RAID.clock.departure - raid.time));
    if (title.textContent !== time) title.textContent = time;
  }

  private draw(ctx: CanvasRenderingContext2D, v: Projection, mini: boolean) {
    const b = this.base!, raid = this.sim.raid, p = this.sim.player.pos;
    ctx.fillStyle = '#101a1d';
    ctx.fillRect(0, 0, v.width, v.height);
    if (mini) {
      ctx.save();
      ctx.translate(v.width / 2, v.height / 2);
      ctx.rotate(this.yaw);
      ctx.translate(-v.width / 2, -v.height / 2);
      this.north.style.transform = `rotate(${this.yaw}rad)`;
    }
    ctx.drawImage(b.canvas, v.px(b.x), v.py(b.z), v.scale * b.width, v.scale * b.depth);
    if (mini) ctx.restore();
    if (!mini) this.labels(ctx, v);
    for (let i = 0; i < raid.exits.length; i++) {
      const e = raid.exits[i];
      const color = raid.isBoarding(e) ? '#73ccff' : raid.isCalled(e) ? gold : e.readyAt > raid.time ? '#ff8171' : '#87ebbb';
      if (!mini) this.stop(e, i, color);
      this.symbol(ctx, v, e.pos, mini, color, String(i + 1));
    }
    const x = v.px(p.x), y = v.py(p.z);
    ctx.save();
    ctx.translate(x, y);
    if (!mini) ctx.rotate(-this.yaw);
    const r = mini ? 16 : 10;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 4 * r, -2.3, -0.84);
    ctx.fillStyle = '#ffffff30';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.8, r);
    ctx.lineTo(0, r * 0.6);
    ctx.lineTo(-r * 0.8, r);
    ctx.closePath();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = white;
    ctx.fill();
    ctx.restore();
    if (this.ping) this.symbol(ctx, v, this.ping, mini, gold, '');
  }

  private stop(e: Exit, i: number, color: string) {
    const r = this.sim.raid, button = this.buttons[i];
    const state = r.isBoarding(e) ? 'BOARD' : r.isCalled(e) ? Math.ceil(r.arrivalIn(e)) + 's' :
      e.readyAt > r.time ? 'WAIT ' + Math.ceil(e.readyAt - r.time) + 's' : Math.round(distance(this.sim.player.pos, e.pos)) + ' m';
    const text = (i + 1) + ' · ' + e.name + ' ' + state;
    if (button.dataset.text === text) return;
    button.dataset.text = text;
    button.style.setProperty('--stop', color);
    button.textContent = (i + 1) + ' · ' + e.name + (e.train ? ' ↓' : '');
    button.appendChild(document.createElement('small')).textContent = state;
  }

  private symbol(ctx: CanvasRenderingContext2D, v: Projection, p: Point, mini: boolean, color: string, number: string) {
    const size = (mini ? 15 : 10) * (number ? 1 : 1.25);
    let x = v.px(p.x), y = v.py(p.z);
    if (mini) {
      // Rotate positions before clipping to the square so numbers and diamonds stay upright.
      const half = v.width / 2, cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
      const dx = (x - half) * cos - (y - half) * sin;
      const dy = (x - half) * sin + (y - half) * cos;
      const k = Math.max(1, Math.max(Math.abs(dx), Math.abs(dy)) / (half - size - 2));
      x = half + dx / k;
      y = half + dy / k;
    } else if (this.zoom === 1) {
      x = clamp(x, size, v.width - size);
      y = clamp(y, size, v.height - size);
    }
    ctx.beginPath();
    if (number) ctx.arc(x, y, size, 0, 2 * Math.PI);
    else {
      ctx.moveTo(x, y - size); ctx.lineTo(x + size, y);
      ctx.lineTo(x, y + size); ctx.lineTo(x - size, y);
      ctx.closePath();
    }
    if (number) {
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.lineWidth = number ? 2 : 3;
    ctx.strokeStyle = number ? ink : color;
    ctx.stroke();
    if (number) {
      ctx.font = 'bold ' + Math.round(size * 1.4) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ink;
      ctx.fillText(number, x, y);
    }
  }

  private labels(ctx: CanvasRenderingContext2D, v: Projection) {
    const b = this.base!;
    ctx.strokeStyle = '#f9edca22';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = b.x; x <= b.x + b.width; x += T.grid) {
      ctx.moveTo(v.px(x), v.py(b.z)); ctx.lineTo(v.px(x), v.py(b.z + b.depth));
    }
    for (let z = b.z; z <= b.z + b.depth; z += T.grid) {
      ctx.moveTo(v.px(b.x), v.py(z)); ctx.lineTo(v.px(b.x + b.width), v.py(z));
    }
    ctx.stroke();
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#111a1be8';
    // Keep type clear of the exit numbers, including when zooming out on small displays.
    const used = this.sim.raid.exits.map((e) => ({ x: v.px(e.pos.x), y: v.py(e.pos.z), w: 13 }));
    for (const l of LANDMARKS[this.name]) {
      const label = l.name.toUpperCase(), w = ctx.measureText(label).width / 2 + 4;
      const x = this.zoom === 1 ? clamp(v.px(l.x), w, v.width - w) : v.px(l.x);
      const y = v.py(l.z);
      const offset = [0, 21, -21, 40, -40].find((dy) =>
        !used.some((o) => Math.abs(o.x - x) < w + o.w && Math.abs(o.y - y - dy) < 19));
      if (offset === undefined) continue;
      used.push({ x, y: y + offset, w });
      ctx.fillStyle = l.name === 'Bank' && this.sim.raid.contract ? gold : white;
      ctx.strokeText(label, x, y + offset);
      ctx.fillText(label, x, y + offset);
    }
    const metres = T.grid / 2 ** Math.floor(Math.log2(this.zoom));
    const length = metres * v.scale;
    ctx.fillStyle = white;
    ctx.fillRect(16, v.height - 15, length, 2);
    ctx.textAlign = 'left';
    ctx.strokeText(metres + ' m', 16, v.height - 25);
    ctx.fillText(metres + ' m', 16, v.height - 25);
  }
}
