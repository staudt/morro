/**
 * Combat effects. Reacts to sim events and only reads the world. Everything is pooled and instanced:
 * one draw call each for particles, decals, tracers, brass and shells.
 */
import * as THREE from 'three';
import type { GameEvent, Surface } from '../core/events';
import { clamp, copy3, type Vec3 } from '../core/math';
import { FX, ORB } from '../data/fx';
import { GRAPHICS } from '../data/graphics';
import type { Orb } from '../sim/orbs';
import { atSea } from '../sim/water';
import type { SeaDef } from '../world/mapFormat';
import { newHit } from '../world/trace';
import { B, D, P, bloodAtlas, decalAtlas, particleAtlas } from './fx/atlas';
import { Casings, type RayWorld } from './fx/casings';
import { Decals } from './fx/decals';
import { Flashes } from './fx/flashes';
import { Particles, spec } from './fx/particles';
import { OrbViews } from './fx/orbs';
import { Surfaces } from './fx/surface';
import { Tracers } from './fx/tracers';

export interface FxView {
  muzzle: Vec3;
  eject: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
}

type Impact = Extract<GameEvent, { type: 'impact' }>;
type Blood = Extract<GameEvent, { type: 'blood' }>;
type RGB = [number, number, number];

const lin = (hex: number): RGB => new THREE.Color(hex).toArray() as RGB;
const WATER = lin(0xc4d8d6), UP: Vec3 = { x: 0, y: 1, z: 0 };
/** Colour of what gets knocked off each surface. */
const DUST: Record<Surface, RGB> = {
  concrete: lin(0xb4ab9c), brick: lin(0xb5654a), metal: lin(0x9a9a9a), wood: lin(0xb98a55),
  tile: lin(0xe4e2d8), dirt: lin(0x84603c), glass: lin(0xc4e4ea),
};
/** Tint of the mark left behind. */
const MARK: Record<Surface, RGB> = {
  concrete: lin(0xa29a8c), brick: lin(0xb0725a), metal: lin(0xc4c8cc), wood: lin(0xc79a62),
  tile: lin(0xd6d6d0), dirt: lin(0x6e5238), glass: lin(0xe0f4f8),
};
const BLOOD = lin(FX.blood.red);
const BLOOD_DARK = lin(FX.blood.dark);

/** Bullet holes and other marks kept. Blood has its own. */
const MARKS = 220;

const NOWHERE: Vec3 = { x: 0, y: 0, z: 0 };
const DOWN: Vec3 = { x: 0, y: -1, z: 0 };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const within = (range: readonly number[]) => rnd(range[0], range[1]);
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

export class Effects {
  /** Light falling on dust and blood. Set it darker at night. Sparks and tracers ignore it. */
  readonly ambient = new THREE.Color(1, 1, 1);
  /** World size of one screen pixel at 1 m, kept current by the renderer callbacks. */
  private readonly pixel = { value: 0.0015 };
  private readonly particles: Particles;
  private readonly decals: Decals;
  private readonly gore: Decals;
  private readonly tracers: Tracers;
  private readonly casings: Casings;
  private readonly orbs: OrbViews;
  private orbSparks = 0;
  private readonly flashes: Flashes;
  private readonly eye = new THREE.Vector3();
  private surfaces: Surfaces;
  private readonly hit = newHit();
  private readonly end: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly down: Vec3 = { x: 0, y: 0, z: 0 };
  private sea?: SeaDef;
  /** Things that wait for a bullet or a drop of blood to arrive. */
  private readonly waiting: { left: number; run: () => void }[] = [];
  /** Where this frame's bullets ended and when their streaks get there. */
  private readonly arrivals: { at: Vec3; time: number }[] = [];

  constructor(scene: THREE.Scene, private world: RayWorld) {
    this.surfaces = new Surfaces(world.solids);
    this.particles = new Particles(particleAtlas(), this.ambient, this.pixel);
    this.decals = new Decals(decalAtlas(), this.ambient, { max: MARKS });
    this.gore = new Decals(bloodAtlas(), this.ambient, { max: FX.blood.kept, own: 0.3 });
    this.tracers = new Tracers(this.pixel);
    this.casings = new Casings(scene);
    this.flashes = new Flashes(scene);
    this.orbs = new OrbViews(scene);
    this.setFlashes(GRAPHICS.lights.many.flashes);
    scene.add(this.particles.mesh, this.decals.mesh, this.gore.mesh, this.tracers.mesh);

    const viewport = new THREE.Vector4();
    const measure = (renderer: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera) => {
      renderer.getCurrentViewport(viewport);
      this.pixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, viewport.w));
    };
    this.particles.mesh.onBeforeRender = measure;
    this.tracers.mesh.onBeforeRender = measure;
  }

  handle(e: GameEvent, view: FxView): void {
    switch (e.type) {
      case 'tracer':
        this.arrivals.push({ at: e.to, time: this.tracers.add(e.owner === 'player' ? view.muzzle : e.from, e.to, e.owner === 'enemy') });
        this.intoSea(e.from, e.to, this.arrivals[this.arrivals.length - 1].time);
        if (e.owner === 'enemy') this.flashes.add('gunfire', e.from.x, e.from.y, e.from.z);
        break;
      case 'impact':
        if (!this.sea || e.pos.y > this.sea.y || !atSea(this.sea, e.pos.z)) this.onArrival(e.pos, () => this.impact(e));
        break;
      case 'spark':
        this.spark(e.pos, e.power);
        break;
      case 'blood':
        this.onArrival(e.pos, () => this.blood(e));
        break;
      case 'hurt':
        if (e.from && !e.plate) this.ownBlood(e.from, e.damage);
        break;
      case 'casing':
        // The revolver keeps its brass until reload, and the machete has none.
        if (e.weapon === 'smg' || e.weapon === 'shotgun' || e.weapon === 'rifle') {
          this.casings.spawn(e.weapon === 'shotgun', view.eject, view.right, view.up, view.forward);
        }
        break;
      case 'shot':
        // No smoke: hanging beside the crosshair it looked like a bullet striking something there.
        if (e.weapon !== 'machete') this.flashes.at('muzzle', view.muzzle, view.forward, 0.15);
        break;
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.arrivals.length = 0;
    // What runs may queue more, which then waits its turn at the end.
    for (let i = 0, n = this.waiting.length; i < n; i++) {
      const w = this.waiting[i];
      if ((w.left -= dt) > 0) continue;
      w.left = -Infinity;
      w.run();
    }
    for (let i = this.waiting.length - 1; i >= 0; i--) if (this.waiting[i].left === -Infinity) this.waiting.splice(i, 1);
    this.gore.update(dt);
    this.particles.update(dt, camera);
    this.tracers.update(dt);
    this.casings.update(dt, this.world);
    this.flashes.update(dt);
  }

  private later(seconds: number, run: () => void): void {
    this.waiting.push({ left: seconds, run });
  }

  /** At once, unless a streak drawn this frame is on its way there. */
  private onArrival(at: Vec3, run: () => void): void {
    const a = this.arrivals.find((x) => x.at.x === at.x && x.at.y === at.y && x.at.z === at.z);
    if (a && a.time > 0) this.later(a.time, run);
    else run();
  }

  /** Lightning balls in flight. `alpha`: how far this frame is from the previous sim step to the last one. */
  drawOrbs(dt: number, orbs: readonly Orb[], alpha: number): void {
    this.orbs.update(orbs, alpha);
    this.orbSparks += dt * ORB.sparks;
    const shed = Math.floor(this.orbSparks);
    this.orbSparks -= shed;
    for (const o of orbs) {
      this.flashes.add('orb', o.pos.x, o.pos.y, o.pos.z, o.id);
      if (shed) this.lightning(o.pos, shed, 1.2, 0.2);
    }
  }

  private spark(p: Vec3, power: number): void {
    this.flashes.add(power > 1 ? 'blast' : power < 1 ? 'jolt' : 'spark', p.x, p.y, p.z);
    this.lightning(p, this.n(26 * power), 5 * Math.sqrt(power), 0.35);
    if (power < 1) return;
    // Two puffs of light in the middle, so a burst has a body.
    for (const size of [0.5, 0.24]) {
      this.at(p, null, 0, -1e9);
      spec.vx = spec.vy = spec.vz = spec.gravity = 0;
      spec.cell = P.drop;
      spec.glow = 1;
      spec.size = size * power;
      spec.life = 0.12;
      spec.r = size > 0.3 ? 0.25 : 1;
      spec.g = size > 0.3 ? 0.65 : 1;
      spec.b = 1;
      this.particles.spawn();
    }
  }

  private lightning(p: Vec3, count: number, speed: number, life: number): void {
    for (let i = 0; i < count; i++) {
      this.at(p, null, 0, -1e9);
      this.velocity(NOWHERE, 0, speed);
      spec.cell = P.spark;
      spec.glow = 1;
      spec.size = 0.016;
      spec.stretch = 0.03;
      spec.life = rnd(0.3, 1) * life;
      spec.gravity = 3;
      spec.drag = 3;
      spec.r = rnd(0.25, 0.9);
      spec.g = rnd(0.7, 1);
      spec.b = 1;
      this.particles.spawn();
    }
  }

  /** Lights for flashes, the muzzle's included. */
  setFlashes(count: number): void {
    this.flashes.resize(count);
  }

  setWorld(world: RayWorld): void {
    this.world = world;
    this.surfaces = new Surfaces(world.solids);
    this.clear();
  }

  clear(): void {
    this.particles.clear();
    this.decals.clear();
    this.gore.clear();
    this.waiting.length = this.arrivals.length = 0;
    this.tracers.clear();
    this.casings.clear();
    this.flashes.clear();
  }

  /** A whole number of particles, at least one. */
  private n(count: number): number {
    return Math.max(1, Math.round(count));
  }

  /** How much larger to draw something so it still reads from afar. */
  private reach(p: Vec3): number {
    const d = Math.hypot(p.x - this.eye.x, p.y - this.eye.y, p.z - this.eye.z);
    return clamp(d / FX.impact.growFrom, 1, FX.impact.most);
  }

  private floorUnder(x: number, y: number, z: number): number {
    const from = this.end, to = this.down;
    from.x = to.x = x;
    from.z = to.z = z;
    from.y = y;
    to.y = y - 6;
    const h = this.world.ray(from, to, this.hit);
    return h.hit ? h.end.y : -1e9;
  }

  /** Reset the shared spec at a point. */
  private at(p: Vec3, off: Vec3 | null, k: number, floor: number): void {
    spec.x = p.x + (off ? off.x * k : 0);
    spec.y = p.y + (off ? off.y * k : 0);
    spec.z = p.z + (off ? off.z * k : 0);
    spec.floor = floor;
    spec.glow = spec.bounce = spec.stretch = spec.grow = spec.spin = spec.drag = 0;
    spec.alpha = 1;
    spec.gravity = 9.8;
    spec.roll = rnd(0, 6.28);
  }

  private velocity(dir: Vec3, along: number, spread: number): void {
    spec.vx = dir.x * along + rnd(-spread, spread);
    spec.vy = dir.y * along + rnd(-spread, spread);
    spec.vz = dir.z * along + rnd(-spread, spread);
  }

  private tint(c: RGB, k = 1): void {
    spec.r = c[0] * k;
    spec.g = c[1] * k;
    spec.b = c[2] * k;
  }

  private dust(p: Vec3, normal: Vec3, colour: RGB, count: number, scale: number, floor: number): void {
    for (let i = 0; i < count; i++) {
      this.at(p, normal, 0.04 * scale, floor);
      this.velocity(normal, rnd(0.3, 1.8) * scale, 0.35 * scale);
      spec.cell = Math.random() < 0.5 ? P.puffA : P.puffB;
      spec.size = rnd(0.06, 0.1) * scale;
      spec.grow = rnd(0.14, 0.24) * scale;
      spec.life = rnd(0.35, 0.7);
      spec.gravity = 0.5;
      spec.drag = 4;
      spec.spin = rnd(-1, 1);
      spec.alpha = rnd(0.65, 0.9);
      this.tint(colour, rnd(0.85, 1.15));
      this.particles.spawn();
    }
  }

  private debris(p: Vec3, normal: Vec3, cell: number, colour: RGB, count: number, scale: number, floor: number): void {
    for (let i = 0; i < count; i++) {
      this.at(p, normal, 0.03, floor);
      this.velocity(normal, rnd(1, 3.2), 1.5);
      spec.vy += 0.8;
      spec.cell = cell;
      spec.size = rnd(0.028, 0.06) * scale * (cell === P.splinter ? 1.8 : 1);
      spec.spin = rnd(-18, 18);
      spec.life = rnd(0.6, 1.2);
      spec.bounce = 0.35;
      this.tint(colour, rnd(0.65, 1.1));
      this.particles.spawn();
    }
  }

  private sparks(p: Vec3, normal: Vec3, count: number, speed: number, floor: number): void {
    for (let i = 0; i < count; i++) {
      this.at(p, normal, 0.02, floor);
      this.velocity(normal, rnd(1, 4) * speed, 2.6 * speed);
      spec.cell = P.spark;
      spec.glow = 1;
      spec.size = 0.014;
      spec.stretch = 0.022;
      spec.life = rnd(0.15, 0.55);
      spec.bounce = 0.55;
      spec.drag = 1.5;
      spec.r = 1;
      spec.g = rnd(0.45, 0.85);
      spec.b = rnd(0.05, 0.35);
      this.particles.spawn();
    }
  }

  setSea(sea?: SeaDef) { this.sea = sea; }

  /** A bullet that ends below the surface throws up water where it went in, `time` being when it would arrive. */
  private intoSea(from: Vec3, to: Vec3, time: number): void {
    if (!this.sea || to.y >= this.sea.y || from.y <= this.sea.y) return;
    const k = (from.y - this.sea.y) / (from.y - to.y), p = { x: from.x + (to.x - from.x) * k, y: this.sea.y, z: from.z + (to.z - from.z) * k };
    if (!atSea(this.sea, p.z)) return;
    const run = () => {
      const scale = this.reach(p);
      this.dust(p, UP, WATER, this.n(5 * scale), scale * 1.2, p.y);
      this.debris(p, UP, P.drop, WATER, this.n(9 * scale), scale, p.y - 1);
    };
    this.waiting.push({ left: time * k, run });
  }

  private impact(e: Impact): void {
    const { pos, normal, surface, kind, moving } = e;
    const floor = this.floorUnder(pos.x + normal.x * 0.1, pos.y + normal.y * 0.1, pos.z + normal.z * 0.1);
    const colour = DUST[surface];
    const mark = MARK[surface];
    const at = this.surfaces.settle(pos, normal);
    if (kind === 'boot') {
      this.dust(pos, normal, colour, this.n(6), 1.1, floor);
      return;
    }
    // Effects grow with the distance, the mark on the wall doesn't.
    const k = (kind === 'pellet' ? 0.6 : 1) * (kind === 'blade' ? 1 : this.reach(pos));
    if (kind !== 'blade') {
      this.flare(pos, normal, FX.impact.flare * k);
      this.flashes.at(surface === 'metal' ? 'metal' : 'impact', pos, normal, 0.25);
      if (surface === 'concrete' || surface === 'brick' || surface === 'tile') this.sparks(pos, normal, this.n(FX.impact.sparks * k), 0.8, floor);
    }
    if (moving) {
      // Leaves no mark.
    } else if (kind === 'blade') {
      // A slash: mostly diagonal, either way.
      const roll = rnd(0.35, 0.8) * (Math.random() < 0.5 ? 1 : -1);
      this.decals.add(at, normal, D.scratch, rnd(0.45, 0.6), 0.13, roll, mark[0], mark[1], mark[2]);
    } else {
      const cell = surface === 'metal' ? D.dent
        : surface === 'wood' ? D.woodHole
          : surface === 'tile' || surface === 'glass' ? D.crack
            : Math.random() < 0.5 ? D.holeA : D.holeB;
      const size = (surface === 'tile' || surface === 'glass' ? 0.24 : surface === 'metal' ? 0.14 : 0.17) * (kind === 'pellet' ? 0.65 : 1);
      // Wood grain stays upright.
      const roll = cell === D.woodHole ? rnd(-0.12, 0.12) : rnd(0, 6.28);
      this.decals.add(at, normal, cell, size, size, roll, mark[0], mark[1], mark[2]);
    }
    switch (surface) {
      case 'metal':
        this.sparks(pos, normal, this.n(14 * k), k, floor);
        break;
      case 'wood':
        this.debris(pos, normal, P.splinter, colour, this.n((kind === 'blade' ? 4 : 8) * k), k, floor);
        this.dust(pos, normal, colour, this.n(2 * k), k * 0.8, floor);
        break;
      case 'tile':
      case 'glass':
        this.debris(pos, normal, P.shard, colour, this.n((kind === 'blade' ? 4 : 8) * k), k * 1.1, floor);
        this.dust(pos, normal, colour, this.n(2 * k), k * 0.7, floor);
        break;
      case 'dirt':
        this.dust(pos, normal, colour, this.n(7 * k), k * 1.1, floor);
        this.debris(pos, normal, P.chip, colour, this.n(3 * k), k * 0.8, floor);
        break;
      default:
        this.dust(pos, normal, colour, this.n((kind === 'blade' ? 2 : 7) * Math.min(k, 1.3)), k * 1.15, floor);
        this.debris(pos, normal, P.chip, colour, this.n((kind === 'blade' ? 3 : 6) * k), k, floor);
    }
  }

  /** The white-hot blink where metal is struck. */
  private flare(p: Vec3, normal: Vec3, size: number): void {
    this.at(p, normal, 0.03, -1e9);
    spec.vx = spec.vy = spec.vz = spec.gravity = 0;
    spec.cell = P.drop;
    spec.glow = 1;
    spec.size = size;
    spec.life = FX.impact.flareTime;
    spec.r = 1;
    spec.g = 0.8;
    spec.b = 0.4;
    this.particles.spawn();
  }

  private blood(e: Blood): void {
    const { pos, dir, zone, lethal, amount } = e;
    const G = FX.blood;
    const power = (zone === 'head' ? 1.5 : zone === 'leg' ? 0.8 : 1) * (lethal ? 1.5 : 1) * clamp(0.9 + amount * 0.08, 1, 1.5);
    const far = this.reach(pos);
    const floor = this.floorUnder(pos.x, pos.y, pos.z);
    // Mist where it went in and out.
    for (let i = this.n(G.mist * power); i > 0; i--) {
      this.at(pos, dir, rnd(-0.05, 0.25), floor);
      this.velocity(dir, rnd(0.3, 2.6), 0.8);
      spec.cell = P.mist;
      spec.size = rnd(0.08, 0.15) * far;
      spec.grow = rnd(0.14, 0.26) * power * far;
      spec.life = rnd(0.18, 0.4);
      spec.alpha = 0.8;
      spec.gravity = 1.5;
      spec.drag = 5;
      this.tint(BLOOD, rnd(0.8, 1.2));
      this.particles.spawn();
    }
    for (let i = this.n(G.drops * power); i > 0; i--) {
      this.at(pos, dir, rnd(0, 0.15), floor);
      this.velocity(dir, rnd(1, 7) * (lethal ? 1.2 : 1), 1.5);
      spec.vy += rnd(0, 2);
      spec.cell = P.drop;
      spec.size = rnd(0.022, 0.058) * (lethal ? 1.15 : 1) * Math.sqrt(far);
      spec.stretch = 0.028;
      spec.life = rnd(0.5, 1.1);
      spec.drag = 1;
      this.tint(Math.random() < 0.6 ? BLOOD : BLOOD_DARK, rnd(0.85, 1.25));
      this.particles.spawn();
    }
    this.fling(pos, dir, 0.06, within(G.size) * 1.3 * Math.sqrt(power), G.reach);
    for (let i = this.n((G.splats + (lethal ? G.killSplats : 0)) * Math.min(1.4, power)); i > 0; i--) {
      this.fling(pos, dir, G.scatter * (lethal ? 1.7 : 1), within(G.size) * Math.sqrt(power), G.reach * rnd(0.25, 1));
    }
    if (!lethal) return;
    for (let i = this.n(G.chunks * power); i > 0; i--) {
      this.at(pos, dir, rnd(0, 0.1), floor);
      this.velocity(dir, rnd(0.5, 4.5), 1.8);
      spec.vy += rnd(0.5, 3);
      spec.cell = P.chip;
      spec.size = rnd(0.035, 0.085);
      spec.spin = rnd(-14, 14);
      spec.life = rnd(1.2, 2.6);
      spec.bounce = 0.25;
      this.tint(Math.random() < 0.5 ? BLOOD : BLOOD_DARK, rnd(0.7, 1.4));
      this.particles.spawn();
    }
    // Bodies fall about half their height along the blow.
    const x = pos.x + dir.x * 0.6, z = pos.z + dir.z * 0.6;
    this.later(G.poolAfter, () => {
      this.drop({ x, y: pos.y, z }, DOWN, pick(B.pool), within(G.pool), BLOOD_DARK, G.poolTime);
    });
  }

  /** The player bleeds away from whatever hit them, onto the ground and walls behind, never into the picture. */
  private ownBlood(from: Vec3, damage: number): void {
    const pos = { x: this.eye.x, y: this.eye.y - 0.5, z: this.eye.z };
    const l = Math.hypot(pos.x - from.x, pos.z - from.z) || 1;
    const dir = { x: (pos.x - from.x) / l, y: -0.25, z: (pos.z - from.z) / l };
    for (let i = this.n(clamp((FX.blood.own * damage) / 10, 1, 6)); i > 0; i--) this.fling(pos, dir, 0.6, within(FX.blood.size) * 0.7, rnd(0.5, 2.5));
  }

  /** Blood that flies `reach` metres and then drops, and marks whatever it meets first. */
  private fling(pos: Vec3, dir: Vec3, scatter: number, size: number, reach: number): void {
    const go = { x: dir.x + rnd(-scatter, scatter), y: dir.y + rnd(-scatter, scatter * 0.6), z: dir.z + rnd(-scatter, scatter) };
    const l = Math.hypot(go.x, go.y, go.z) || 1;
    go.x /= l;
    go.y /= l;
    go.z /= l;
    const to = this.end;
    to.x = pos.x + go.x * reach;
    to.y = pos.y + go.y * reach;
    to.z = pos.z + go.z * reach;
    const h = this.world.ray(pos, to, this.hit);
    if (h.startSolid) return;
    const dist = reach * h.fraction;
    if (!h.hit) {
      const land = { x: to.x, y: to.y, z: to.z };
      // Still has some of its speed when it lands, so it leaves a streak.
      this.later(dist / FX.blood.speed + 0.2, () => this.drop(land, { x: go.x * 0.7, y: -0.7, z: go.z * 0.7 }, -1, size));
      return;
    }
    if (this.surfaces.open(h.solid)) return;
    const at = copy3(h.end), normal = copy3(h.normal);
    this.later(dist / FX.blood.speed, () => this.stain(at, normal, go, size));
  }

  /** Falls straight down from here and marks the floor. `cell` -1: whatever suits the angle. */
  private drop(from: Vec3, dir: Vec3, cell: number, size: number, colour: RGB = Math.random() < 0.5 ? BLOOD : BLOOD_DARK, spread = 0): void {
    const to = this.down;
    to.x = from.x;
    to.y = from.y - 6;
    to.z = from.z;
    const h = this.world.ray(from, to, this.hit);
    if (h.hit && !h.startSolid && !this.surfaces.open(h.solid)) this.stain(copy3(h.end), copy3(h.normal), dir, size, cell, colour, spread);
  }

  private stain(at: Vec3, normal: Vec3, dir: Vec3, wanted: number, cell = -1, colour: RGB = Math.random() < 0.7 ? BLOOD : BLOOD_DARK, spread = 0): void {
    const G = FX.blood;
    const [r, g, b] = colour;
    const size = this.fit(at, normal, wanted);
    const straight = -(dir.x * normal.x + dir.y * normal.y + dir.z * normal.z);
    let roll = rnd(0, 6.28);
    if (cell < 0) {
      const kind = Math.random();
      // Glancing drops draw streaks the way they were going.
      if (straight < 0.8 && kind < 0.55) {
        cell = pick(B.burst);
        roll = this.gore.rollAlong(normal, dir);
      } else cell = kind < 0.85 ? pick(B.splat) : pick(B.dots);
    }
    this.gore.add(this.surfaces.settle(at, normal), normal, cell, size, size, roll, r, g, b, spread);
    if (Math.abs(normal.y) > 0.4 || size < 0.25 || Math.random() > G.run) return;
    const length = within(G.runLength);
    const below = { x: at.x, y: at.y - length / 2, z: at.z };
    if (this.fit(below, normal, length) < length) return;
    this.gore.add(below, normal, pick(B.run), size * 0.6, length, 0, r, g, b, G.runTime * rnd(0.7, 1.3), true);
  }

  /** The largest size up to `size` whose corners all lie on the surface, so nothing hangs over an edge. */
  private fit(at: Vec3, n: Vec3, size: number): number {
    const flat = Math.abs(n.y) > 0.99, l = flat ? 1 : Math.hypot(n.x, n.z);
    const ux = flat ? 1 : n.z / l, uz = flat ? 0 : -n.x / l;
    const vx = n.y * uz, vy = n.z * ux - n.x * uz, vz = -n.y * ux;
    const from = this.end, to = this.down;
    for (const k of [1, 0.6, 0.35]) {
      const half = size * k * 0.38;
      let whole = true;
      for (let i = 0; i < 4 && whole; i++) {
        const u = i & 1 ? half : -half, v = i & 2 ? half : -half;
        const x = at.x + ux * u + vx * v, y = at.y + vy * v, z = at.z + uz * u + vz * v;
        from.x = x + n.x * 0.05;
        from.y = y + n.y * 0.05;
        from.z = z + n.z * 0.05;
        to.x = x - n.x * 0.05;
        to.y = y - n.y * 0.05;
        to.z = z - n.z * 0.05;
        const h = this.world.ray(from, to, this.hit);
        whole = h.hit && !h.startSolid;
      }
      if (whole) return size * k;
    }
    return size * 0.2;
  }
}
