import { Color, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameAudio } from './audio/audio';
import type { GameEvent } from './core/events';
import { BrowserInput } from './core/input';
import { FixedLoop } from './core/loop';
import { onSettings, settings } from './core/settings';
import type { Vec3 } from './core/math';
import { HEALTH } from './data/health';
import { laje } from './data/maps/laje';
import { WEAPONS } from './data/weapons';
import { ARENA_KEYS } from './data/arena';
import { WAVE_KEY } from './data/waves';
import { ActorViews } from './render/actors';
import { CameraRig } from './render/cameraRig';
import { Effects } from './render/fx';
import { buildMapMeshes, buildSky } from './render/mapMesh';
import { PickupViews } from './render/pickups';
import { Stage, textureLoader } from './render/scene';
import { Viewmodels } from './render/viewmodel';
import { Sim, SIM_HZ } from './sim/sim';
import { Hud, TEXT } from './ui/hud';
import type { HudState } from './ui/hudState';
import { Menus } from './ui/menus';
import { compileMap } from './world/compile';
import { CollisionWorld } from './world/trace';

/** Wires input, sim, rendering, sound and UI together. Holds no gameplay rules. */
export class Game {
  readonly sim: Sim;
  readonly input: BrowserInput;
  readonly stage: Stage;
  readonly rig = new CameraRig();
  readonly loop: FixedLoop;
  readonly viewmodels = new Viewmodels();
  readonly audio = new GameAudio();
  /** Tests drive the sim by hand: no pointer lock, no automatic stepping. */
  driven = false;
  private playing = false;
  private readonly world: CollisionWorld;
  private readonly fx: Effects;
  private readonly hud: Hud;
  private readonly menus: Menus;
  private readonly actors: ActorViews;
  private readonly pickups: PickupViews;
  private readonly sky;
  private readonly loadTexture = textureLoader(import.meta.env.BASE_URL);
  private readonly view = { muzzle: new Vector3(), eject: new Vector3(), right: new Vector3(), up: new Vector3(), forward: new Vector3() };
  private readonly hudState = {} as HudState;
  private lastYaw = 0;
  private lastPitch = 0;
  private fps = 60;
  private frameMs = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.input = new BrowserInput(canvas);
    this.stage = new Stage(canvas);
    const map = compileMap(laje);
    if (map.errors.length) throw new Error(`Map ${laje.name}: ${map.errors.join('; ')}`);
    const world = this.world = new CollisionWorld(map.solids);
    this.sim = new Sim(world, map.entities);
    // Recoil the player pulled down becomes part of their aim.
    this.sim.weapons.onFold = (yaw, pitch) => {
      this.input.frame.yaw += yaw;
      this.input.frame.pitch += pitch;
    };
    this.stage.setMap(laje, world);
    this.stage.scene.add(buildMapMeshes(map.solids, this.loadTexture));
    this.sky = buildSky(laje.sky, this.loadTexture);
    this.stage.scene.add(this.sky);
    this.actors = new ActorViews(this.stage.scene);
    this.pickups = new PickupViews(this.stage.scene);
    this.fx = new Effects(this.stage.scene, world);
    this.fx.ambient.set(laje.ambient.sky).lerp(new Color(1, 1, 1), 0.35);
    this.hud = new Hud(ui);
    this.menus = new Menus(ui, {
      play: () => this.start(),
      resume: () => this.start(),
      restart: () => { this.sim.restart(); this.faceStart(); this.fx.clear(); this.start(); },
    });
    this.faceStart();
    this.loop = new FixedLoop(SIM_HZ, () => { if (this.playing && !this.driven) this.step(); }, (alpha, dt) => this.render(this.driven || this.sim.frozen ? 1 : alpha, dt));
    onSettings((s) => {
      this.stage.apply(s);
      this.fx.setQuality(s.quality);
      this.audio.setVolume(s.volume);
    });
    addEventListener('keydown', (e) => {
      if (this.input.locked && !e.repeat) this.callEnemies(e.code);
    });
    addEventListener('resize', () => this.resize());
    document.addEventListener('pointerlockchange', () => { if (!this.input.locked && !this.driven) this.pause(); });
    document.addEventListener('visibilitychange', () => this.audio.setHidden(document.hidden));
  }

  async load() {
    const loader = new GLTFLoader();
    await Promise.all([this.viewmodels.load(import.meta.env.BASE_URL), this.actors.load(loader, import.meta.env.BASE_URL)]);
    this.actors.build(this.sim, this.loadTexture('lab_panel'));
    this.resize();
    this.hud.setVisible(false);
    this.menus.show('title');
    this.loop.start();
  }

  /** Practice arena: a key starts the waves, number keys call enemies. */
  private callEnemies(key: string) {
    const call = ARENA_KEYS[key];
    if (key === WAVE_KEY) this.sim.waves.start();
    else if (call === 'clear') {
      this.sim.waves.stop();
      this.sim.enemies.clear();
    }
    else call?.forEach((c) => this.sim.arena.spawn(c.kind, c.count));
  }

  private faceStart() {
    this.input.frame.yaw = this.sim.startYaw;
    this.input.frame.pitch = 0;
  }

  start() {
    this.audio.unlock();
    this.audio.setAmbience(1);
    if (!this.driven) void this.input.lock();
    this.playing = true;
    this.menus.show(null);
    this.hud.setVisible(true);
  }

  private pause() {
    if (!this.playing) return;
    this.playing = false;
    this.input.clear();
    const { health, waves, kills } = this.sim;
    this.menus.show(health.alive ? 'pause' : 'dead', waves.number ? TEXT.reached(waves.number, kills) : '');
  }

  private resize() {
    this.stage.resize();
    this.rig.camera.aspect = innerWidth / innerHeight;
    this.rig.camera.updateProjectionMatrix();
    this.viewmodels.resize(innerWidth / innerHeight);
  }

  step() {
    this.input.running = this.sim.player.sprinting;
    this.sim.step(this.driven ? this.input.frame : this.input.poll(1 / SIM_HZ));
  }

  private readonly onEvent = (e: GameEvent) => {
    const p = this.sim.player;
    if (e.type === 'sound') this.audio.play(e.name, e.pos ? { ...e, covered: this.covered(e.pos) } : e);
    if (e.type === 'hit') {
      this.actors.hit(e.actorId);
      this.audio.play(e.zone === 'head' ? 'headshot' : 'hitmarker');
      if (e.killed) this.audio.play('kill');
    }
    if (e.type === 'died' && !this.driven) {
      setTimeout(() => {
        // They may have paused and restarted already.
        if (this.sim.health.alive) return;
        document.exitPointerLock();
        this.pause();
      }, 1200);
    }
    this.rig.handle(e);
    this.hud.handle(e, p.pos, p.yaw);
    this.fx.handle(e, this.view);
  };

  /** Is there a wall between the camera and a sound? Those made on the ground are listened for a little above it. */
  private covered(pos: Vec3) {
    const { x, y, z } = this.rig.camera.position;
    return !this.world.clear({ x, y, z }, { x: pos.x, y: pos.y + 0.6, z: pos.z });
  }

  private render(alpha: number, dt: number) {
    const { sim, view } = this;
    const p = sim.player;
    const w = sim.weapons;
    const cam = this.rig.camera;
    // Mouse look uses the newest input, not the last sim step, so aiming has no added latency.
    const yaw = this.input.frame.yaw + p.recoilYaw;
    const pitch = Math.max(-1.54, Math.min(1.54, this.input.frame.pitch + p.recoilPitch));
    const def = WEAPONS[w.current];
    const zoom = def.adsZoom;
    this.input.aimScale = 1 + (settings.adsSensitivity * zoom - 1) * w.aim;
    this.rig.update(dt, alpha, p, yaw, pitch, w.aim, zoom, sim.health.alive);
    this.viewmodels.update(dt, {
      weapons: w, player: p, lookDelta: { yaw: yaw - this.lastYaw, pitch: pitch - this.lastPitch }, motion: settings.motion,
    });
    this.lastYaw = yaw;
    this.lastPitch = pitch;
    cam.matrixWorld.extractBasis(view.right, view.up, view.forward);
    view.forward.negate();
    this.viewmodels.muzzleWorld(cam, view.muzzle);
    this.viewmodels.ejectWorld(cam, view.eject);
    sim.drain(this.onEvent);
    this.actors.update(this.playing ? dt : 0, sim, alpha);
    this.pickups.update(this.playing ? dt : 0, sim.pickups.items);
    this.fx.drawOrbs(this.playing ? dt : 0, sim.enemies.orbs.list, alpha);
    this.fx.update(dt, cam);
    // Danger starts at the regeneration cap and peaks near zero.
    this.audio.setDanger(sim.health.alive ? Math.max(0, 1 - sim.health.health / HEALTH.regenCap) : 0);
    this.audio.setListener(cam.position, view.forward, view.up);
    this.sky.position.copy(cam.position);
    this.stage.update(dt, cam.position);
    this.updateHud(dt, def);
    const t = performance.now();
    this.stage.render(cam, sim.health.alive ? this.viewmodels : undefined);
    this.frameMs += (performance.now() - t - this.frameMs) * 0.05;
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
  }

  private updateHud(dt: number, def: (typeof WEAPONS)[keyof typeof WEAPONS]) {
    const { player: p, weapons: w, health: h, kills, waves } = this.sim;
    const s = this.hudState;
    s.health = h.health;
    s.healthMax = HEALTH.max;
    s.regenCap = HEALTH.regenCap;
    s.plates = h.plates;
    s.platePoints = HEALTH.platePoints;
    s.spare = h.spare;
    s.inserting = h.inserting;
    s.weapon = w.current;
    s.weaponName = def.name;
    s.mag = w.mag;
    s.magSize = def.magSize;
    s.reserve = w.reserve;
    s.reloading = w.reloading;
    // Cone half-angle to pixels at the current zoom.
    s.spreadPx = (Math.tan(w.spread) / Math.tan((this.rig.camera.fov * Math.PI) / 360)) * (innerHeight / 2);
    s.aim = w.aim;
    s.charge = w.charge;
    s.tacCharge = p.tacCharge;
    s.speed = p.speed;
    s.yaw = p.yaw;
    s.x = p.pos.x;
    s.z = p.pos.z;
    s.loudness = this.sim.loudness;
    s.kills = kills;
    s.wave = waves.number;
    s.foes = waves.left;
    s.rest = waves.state === 'rest' ? waves.timer : 0;
    s.fps = Math.round(this.fps);
    this.hud.update(s, dt);
  }

  perf() {
    const { calls, triangles } = this.stage.renderer.info.render;
    return { calls, triangles, fps: Math.round(this.fps), renderMs: +this.frameMs.toFixed(2) };
  }
}
