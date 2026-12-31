import { Color, Group, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameAudio } from './audio/audio';
import type { GameEvent } from './core/events';
import { BrowserInput } from './core/input';
import { FixedLoop } from './core/loop';
import { onSettings, settings } from './core/settings';
import { smooth, type Vec3 } from './core/math';
import { bringHome, loadStash, saveStash, stashWorth } from './core/stash';
import type { Prepared } from './bake/bake';
import { prepared } from './bake/load';
import { GRAPHICS, type Graphics } from './data/graphics';
import { HEALTH } from './data/health';
import { INVENTORY, isGun, priceOf } from './data/items';
import { LOOT } from './data/loot';
import { daylight, MAPS, type MapName } from './data/maps';
import { RAID } from './data/raid';
import { WEAPONS } from './data/weapons';
import { ARENA_KEYS } from './data/arena';
import { WAVE_KEY } from './data/waves';
import { ActorViews, loadModels, type Models } from './render/actors';
import { Airs } from './render/airs';
import { CableCarViews } from './render/cableCar';
import { CameraRig } from './render/cameraRig';
import { ForestView, loadPlants, type PlantShapes } from './render/forest';
import { Effects } from './render/fx';
import { buildMapMeshes, buildSky, dressMap, hideFar, setSurface } from './render/mapMesh';
import type { LampDef } from './render/lamps';
import { buildPalms } from './render/palms';
import { ItemShapes } from './render/items';
import { PickupViews } from './render/pickups';
import { RaidViews } from './render/raid';
import { Stage, textureLoader } from './render/scene';
import { SeaView } from './render/sea';
import { buildStains } from './render/stains';
import { Viewmodels } from './render/viewmodel';
import { Sim, SIM_HZ } from './sim/sim';
import { Bag } from './ui/bag';
import { Hud, nameOf, TEXT } from './ui/hud';
import type { BagState, HudState } from './ui/hudState';
import { useIcons } from './ui/icons';
import { Menus, type Report } from './ui/menus';
import { compileMap, type CompiledMap } from './world/compile';
import { CollisionWorld } from './world/trace';

/** Milliseconds between two readings of the frame counter. */
const FPS_EVERY = 500;
/** Metres from the waterline to where the surf can no longer be heard. */
const SURF_HEARD = 130;

/** Wires input, sim, rendering, sound and UI together. Holds no gameplay rules. */
export class Game {
  sim!: Sim;
  readonly input: BrowserInput;
  readonly stage: Stage;
  readonly rig = new CameraRig();
  readonly loop: FixedLoop;
  readonly viewmodels = new Viewmodels();
  readonly audio = new GameAudio();
  /** Tests drive the sim by hand: no pointer lock, no automatic stepping. */
  driven = false;
  private playing = false;
  /** The map being played, and everything drawn that belongs to it. */
  private map!: MapName;
  private level = new Group();
  private walls!: Group;
  /** What the map's materials are made for. */
  private surface: Graphics['surface'] = 'full';
  private world!: CollisionWorld;
  private models!: Models;
  private readonly stash = loadStash();
  private fx!: Effects;
  private readonly hud: Hud;
  private readonly menus: Menus;
  private readonly bag: Bag;
  private readonly bagState: BagState;
  private shapes!: ItemShapes;
  private actors!: ActorViews;
  private pickups!: PickupViews;
  private raid!: RaidViews;
  /** Waiting for the data of a map picked in the menu. */
  private fetching = false;
  private sky!: ReturnType<typeof buildSky>;
  /** What changes between day and night: sky and lamps. */
  private lit?: Group;
  private day: boolean;
  private compiled!: CompiledMap;
  private seaView?: SeaView;
  private forest?: ForestView;
  private cars?: CableCarViews;
  private airs!: Airs;
  private plants!: PlantShapes;
  private readonly loadTexture = textureLoader(import.meta.env.BASE_URL);
  private readonly view = { muzzle: new Vector3(), eject: new Vector3(), right: new Vector3(), up: new Vector3(), forward: new Vector3() };
  private readonly hudState = { exits: [] } as unknown as HudState;
  private readonly point = new Vector3();
  private lastYaw = 0;
  private lastPitch = 0;
  private fps = 60;
  /** Frames drawn since `fpsFrom`. */
  private frames = 0;
  private fpsFrom = 0;
  private frameMs = 0;

  /**
   * `seed`: for the finds and everything else left to chance. `start`: where every raid begins, instead of a random place.
   * `time`: when it is, instead of either.
   */
  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, private readonly first: MapName, private readonly seed: number,
    private readonly startAt: number | null = null, private readonly time: 'day' | 'night' | null = null) {
    this.day = time === 'day';
    this.input = new BrowserInput(canvas);
    this.stage = new Stage(canvas);
    this.hud = new Hud(ui);
    this.bag = new Bag(ui, (o) => this.sim.inventory.order(o));
    this.bagState = { pack: [], arms: [], held: 0, box: null, cash: 0, plates: 0, platesMax: HEALTH.spareMax, ammo: (gun) => this.sim.weapons.reserveOf(gun) };
    this.menus = new Menus(ui, {
      play: (map) => void this.play(map),
      resume: () => this.start(),
      restart: () => { this.reset(); this.begin(); },
      quit: () => { this.reset(); this.title(); },
    });
    this.loop = new FixedLoop(SIM_HZ, () => { if (this.playing && !this.driven) this.step(); }, (alpha, dt) => this.render(this.driven || this.sim.frozen ? 1 : alpha, dt));
  }

  private listen() {
    onSettings((s) => {
      this.stage.apply(s);
      this.fx.setFlashes(GRAPHICS.lights[s.lights].flashes);
      this.applySurface();
      this.audio.setVolume(s.volume);
    });
    addEventListener('keydown', (e) => {
      if (this.bag.shown && e.code === 'Escape') this.sim.inventory.close();
      if (this.input.locked && !e.repeat) this.callEnemies(e.code);
    });
    // With the mouse captured this pauses by itself, over the backpack it doesn't.
    addEventListener('blur', () => { if (this.bag.shown && !this.driven) this.pause(); });
    addEventListener('resize', () => this.resize());
    document.addEventListener('pointerlockchange', () => { if (!this.input.locked && !this.driven && !this.sim.inventory.open) this.pause(); });
    document.addEventListener('visibilitychange', () => this.audio.setHidden(document.hidden));
  }

  async load() {
    const loader = new GLTFLoader();
    const base = import.meta.env.BASE_URL;
    [this.models, this.plants] = await Promise.all([loadModels(loader, base), loadPlants(loader, base), this.viewmodels.load(base)]);
    this.shapes = new ItemShapes(this.viewmodels);
    useIcons(await this.shapes.icons(this.stage.renderer));
    this.open(this.first, await prepared(this.first));
    this.listen();
    this.resize();
    this.title();
    this.loop.start();
  }

  private async play(map: MapName) {
    if (this.fetching) return;
    this.fetching = true;
    const ready = map === this.map ? null : await prepared(map);
    this.fetching = false;
    this.open(map, ready);
    this.begin();
  }

  /** Builds a map from scratch, or puts the current one back to how it starts. Quick with what was `prepared` for it. */
  open(name: MapName, prepared: Prepared | null = null) {
    if (name === this.map) return this.reset();
    this.map = name;
    const { scene } = this.stage;
    const def = MAPS[name];
    const map = this.compiled = compileMap(def);
    if (map.errors.length) throw new Error(`Map ${name}: ${map.errors.join('; ')}`);
    const ready = prepared?.solids === map.solids.length ? prepared : null;
    if (prepared && !ready) console.warn(`The prepared data of map ${name} is out of date`);
    const world = this.world = new CollisionWorld(map.solids);
    this.sim = new Sim(world, map.entities, this.seed, map.forest?.undergrowth, map.cableway, map.sea, ready ?? undefined);
    if (this.startAt !== null) {
      this.sim.startAt = this.startAt;
      this.sim.restart();
    }
    // Recoil the player pulled down becomes part of their aim.
    this.sim.weapons.onFold = (yaw, pitch) => {
      this.input.frame.yaw += yaw;
      this.input.frame.pitch += pitch;
    };
    scene.remove(this.level);
    this.level.traverse((o) => {
      // Models are shared between maps, the rest is not.
      if ((o as Mesh).isMesh && !(o as Partial<{ isSkinnedMesh: boolean }>).isSkinnedMesh && !o.userData.shared) (o as Mesh).geometry.dispose();
    });
    const level = this.level = new Group();
    scene.add(level);
    this.cars = map.cableway && new CableCarViews(level, map.cableway, this.loadTexture);
    this.walls = ready ? dressMap(ready.shape, this.loadTexture) : buildMapMeshes(map.solids, this.loadTexture);
    level.add(this.walls, buildStains(world, this.sim.nav).mesh);
    this.seaView = map.sea && new SeaView(map.sea, this.loadTexture);
    if (this.seaView) level.add(this.seaView.group);
    if (map.palms) level.add(buildPalms(map.palms, this.plants, this.loadTexture));
    this.forest = undefined;
    if (map.forest) {
      this.forest = new ForestView(map.forest, def, this.plants, this.loadTexture);
      level.add(this.forest.group);
    }
    this.surface = 'full';
    this.applySurface();
    this.actors = new ActorViews(level, this.models, this.sim, this.loadTexture('lab_panel'));
    this.pickups = new PickupViews(level, this.shapes);
    this.raid = new RaidViews(level, this.sim.raid, world);
    if (this.fx) this.fx.setWorld(world);
    else this.fx = new Effects(scene, world);
    this.fx.setSea(map.sea);
    this.lit = undefined;
    this.light();
    this.hudState.exits = this.sim.raid.exits.map((e) => ({ name: e.name, x: 0, y: 0, far: 0, shown: false }));
    this.faceStart();
  }

  /** Sky, sun, lamps and mist for the time of day. Nothing solid changes, so this takes no time. */
  private light() {
    const def = this.day ? daylight(MAPS[this.map]) : MAPS[this.map], { level } = this;
    if (this.lit) {
      level.remove(this.lit);
      this.lit.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose(); });
    }
    level.add(this.lit = new Group());
    const lamps = this.compiled.entities.filter((e): e is LampDef => e.type === 'light' && !(this.day && e.dusk));
    this.stage.setMap(def, this.world, [...lamps, ...(this.cars?.lamps ?? [])], this.lit);
    this.sky = buildSky(def.sky, this.loadTexture);
    this.lit.add(this.sky);
    this.airs = new Airs(def);
    this.forest?.setAir(def);
    this.fx.ambient.set(def.ambient.sky).lerp(new Color(1, 1, 1), 0.35).multiplyScalar(def.ambient.intensity);
  }

  private applySurface() {
    this.seaView?.setWater(settings.water);
    if (settings.surface === this.surface) return;
    this.surface = settings.surface;
    setSurface(this.level, GRAPHICS.surface[this.surface]);
  }

  private reset() {
    this.sim.restart();
    this.sim.drain(() => {});
    this.fx.clear();
    this.faceStart();
  }

  private begin() {
    // The practice arena is a place at night, whatever the last raid was.
    const raid = this.sim.raid.state === 'on', day = this.time ? this.time === 'day' : raid && Math.random() < 0.5;
    if (day !== this.day) {
      this.day = day;
      this.light();
    }
    if (raid) {
      this.stash.raids++;
      this.save();
    }
    this.start();
  }

  /** Tests must not touch the player's save. */
  private save() {
    if (!this.driven) saveStash(this.stash);
  }

  private title() {
    this.playing = false;
    this.hud.setVisible(false);
    const { raids, out, best } = this.stash;
    this.menus.show('title', { note: raids ? TEXT.stash(stashWorth(this.stash), raids, out, best) : '' });
  }

  /** What the end screens say. */
  private report(): Report {
    const { raid, waves, kills, inventory } = this.sim;
    if (raid.state === 'off') return { note: waves.number ? TEXT.reached(waves.number, kills) : TEXT.deadText };
    const all = inventory.haul().filter((id) => id !== 'cash').sort((a, b) => LOOT[b].value - LOOT[a].value);
    const items = [...new Set(all)].map((id): [string, string] => {
      const n = all.filter((o) => o === id).length;
      return [LOOT[id].name + (n > 1 ? ` x${n}` : ''), TEXT.money(LOOT[id].value * n)];
    });
    if (inventory.cash) items.unshift([LOOT.cash.name, TEXT.money(inventory.cash * LOOT.cash.value)]);
    const { worth } = inventory;
    const note = `${TEXT.raidStats(raid.time, kills)} ${raid.state === 'out' ? TEXT.brought(worth) : worth ? TEXT.lost(worth) : TEXT.lostNothing}`;
    return { note, items };
  }

  /** Practice arena: a key starts the waves, number keys call enemies. */
  private callEnemies(key: string) {
    if (this.sim.raid.state !== 'off') return;
    const call = ARENA_KEYS[key];
    if (key === WAVE_KEY) this.sim.waves.start();
    else if (call === 'clear') {
      this.sim.waves.stop();
      this.sim.enemies.clear();
    }
    else call?.forEach((c) => this.sim.arena.spawn(c.kind, c.count, c.together));
  }

  private faceStart() {
    this.input.frame.yaw = this.sim.startYaw;
    this.input.frame.pitch = 0;
  }

  start() {
    this.audio.unlock();
    // The browser may refuse, for one when the map took long to arrive after the click.
    if (!this.driven) void this.input.lock().then((locked) => { if (!locked && this.playing) this.pause(); });
    this.playing = true;
    this.menus.show(null);
    this.hud.setVisible(true);
  }

  private pause() {
    if (!this.playing) return;
    this.playing = false;
    this.sim.inventory.close();
    this.input.clear();
    const { health, raid } = this.sim;
    if (raid.state === 'out') this.menus.show('out', this.report());
    else if (health.alive) this.menus.show('pause', { note: raid.state === 'on' ? TEXT.abandon : '' });
    else this.menus.show('dead', this.report());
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

  /** The backpack needs a mouse cursor, the game has to capture it. */
  private showBag() {
    const { open } = this.sim.inventory;
    if (open === this.bag.shown) return;
    this.bag.show(open);
    this.input.cursor = open;
    this.input.releaseMouse();
    if (this.driven) return;
    if (open) document.exitPointerLock();
    else if (this.playing && this.sim.health.alive) {
      // The browser may refuse. Then a click on the pause menu does it.
      void this.input.lock().then((locked) => { if (!locked && !this.sim.inventory.open) this.pause(); });
    }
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
    if (e.type === 'raid' && e.state === 'out') {
      bringHome(this.stash, this.sim.inventory.haul());
      this.save();
      if (!this.driven) document.exitPointerLock();
      this.pause();
    }
    if (e.type === 'pickup' && e.pickup !== undefined) this.pickups.take(e.pickup);
    this.rig.handle(e);
    this.bag.handle(e);
    this.hud.handle(e, p.pos, p.yaw);
    this.fx.handle(e, this.view);
  };

  /** Is there a wall between the camera and a sound? Those made on the ground are listened for a little above it. */
  private covered(pos: Vec3) {
    const { x, y, z } = this.rig.camera.position;
    return !this.world.clear({ x, y, z }, { x: pos.x, y: pos.y + 0.6, z: pos.z });
  }

  /** Draws one frame. The loop calls it, and so does the benchmark. */
  render(alpha: number, dt: number) {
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
    this.showBag();
    sim.drain(this.onEvent);
    this.actors.update(this.playing ? dt : 0, sim, alpha, cam, this.stage.sight);
    this.pickups.update(this.playing ? dt : 0, sim.pickups.items, cam.position);
    this.raid.update(dt, cam.position, view.forward);
    this.fx.drawOrbs(this.playing ? dt : 0, sim.enemies.orbs.list, alpha);
    this.fx.update(dt, cam);
    // Danger starts at the regeneration cap and peaks near zero.
    this.audio.setDanger(sim.health.alive ? Math.max(0, 1 - sim.health.health / HEALTH.regenCap) : 0);
    this.audio.setListener(cam.position, view.forward, view.up);
    this.sky.position.copy(cam.position);
    this.forest?.update(dt, cam.position, this.stage.sight);
    this.seaView?.update(dt);
    const wild = this.forest?.wild ?? 0, sky = this.sky.material.uniforms;
    // Trees and towers far away would look lighter than the night behind them if the mist didn't hide the lower sky.
    sky.misty.value = wild;
    if (sim.cars) this.cars?.update(sim.cars.cabins, alpha, this.stage);
    this.stage.update(dt, cam.position, this.airs.update(cam.position, sky, this.forest?.air));
    hideFar(this.walls, cam.position, this.stage.sight);
    if (this.playing) {
      const { sea } = this.compiled, surf = sea ? smooth(1 - (sea.shore - cam.position.z) / SURF_HEARD) : 0;
      this.audio.setAmbience({ city: 1 - Math.max(wild * 0.85, surf * 0.6), forest: wild, sea: surf });
    }
    this.updateHud(dt, def);
    const t = performance.now();
    this.stage.render(cam, sim.health.alive ? this.viewmodels : undefined);
    this.frameMs += (performance.now() - t - this.frameMs) * 0.05;
    // Counted, not averaged from single frames: that reads too high when frames are uneven.
    this.frames++;
    const span = t - this.fpsFrom;
    if (span >= FPS_EVERY) {
      this.fps = (this.frames * 1000) / span;
      this.frames = 0;
      this.fpsFrom = t;
    }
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
    this.bagHud(s);
    this.raidHud(s);
    this.hud.update(s, dt);
  }

  /** The open backpack, and what lies on the ground in front of the player. */
  private bagHud(s: HudState) {
    const { inventory: inv, weapons, health, raid } = this.sim, b = this.bagState;
    s.looting = inv.open;
    s.doing = 0;
    s.prompt = '';
    if (inv.open) {
      b.pack = inv.pack;
      b.arms = weapons.slots;
      b.held = weapons.held;
      b.box = inv.box && { name: TEXT.container[inv.box.kind], items: inv.box.items };
      b.cash = inv.cash;
      b.plates = health.spare;
      this.bag.update(b);
    } else if (inv.target && (inv.fits || !raid.near)) {
      const { id, n } = inv.target.item, name = nameOf(id) + (n > 1 ? ` x${n}` : ''), price = priceOf(id) * n, swap = isGun(id) ? inv.replaces() : null;
      s.prompt = inv.fits ? TEXT.take(name, swap ? nameOf(swap.id) : '', price) : TEXT.noRoom(name, price);
    }
  }

  private raidHud(s: HudState) {
    const { raid, player, inventory } = this.sim;
    s.raid = raid.state === 'on';
    if (!s.raid) return;
    s.bag = inventory.used;
    s.bagSize = INVENTORY.pack;
    s.worth = inventory.worth;
    s.alarm = raid.alarm;
    if (s.prompt || s.looting) {
      // That comes first.
    } else if (raid.near) {
      s.prompt = raid.near.opened ? TEXT.open[raid.near.kind] : TEXT.search[raid.near.kind];
      s.doing = raid.searching;
    } else if (raid.called) {
      const inside = raid.at === raid.called;
      s.prompt = inside ? TEXT.holdOut(Math.ceil(raid.left)) : TEXT.goBack;
      s.doing = 1 - raid.left / RAID.exit.time;
    } else if (raid.at) s.prompt = TEXT.call;
    const cam = this.rig.camera, p = this.point;
    raid.exits.forEach((e, i) => {
      const m = s.exits[i];
      p.set(e.pos.x, e.pos.y + 1.8, e.pos.z);
      m.far = Math.round(p.distanceTo(player.pos));
      p.project(cam);
      m.shown = raid.at !== e && p.z < 1 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.9;
      m.x = Math.round((p.x * 0.5 + 0.5) * innerWidth);
      m.y = Math.round((0.5 - p.y * 0.5) * innerHeight);
    });
  }

  perf() {
    const { calls, triangles } = this.stage.renderer.info.render;
    return { calls, triangles, fps: Math.round(this.fps), renderMs: +this.frameMs.toFixed(2) };
  }
}
