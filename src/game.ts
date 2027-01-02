import { Color, Group, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameAudio } from './audio/audio';
import type { GameEvent } from './core/events';
import { BrowserInput } from './core/input';
import { FixedLoop } from './core/loop';
import { onSettings, settings } from './core/settings';
import { smooth, type Vec3 } from './core/math';
import { BONUS, deploy, loadStash, saveStash, stashWorth, trade, type GearId, type Loadout } from './core/stash';
import type { Prepared } from './bake/bake';
import { prepared } from './bake/load';
import { GRAPHICS, type Graphics } from './data/graphics';
import { HEALTH } from './data/health';
import { INVENTORY, isGun, priceOf } from './data/items';
import { LOOT } from './data/loot';
import { daylight, MAPS, type MapName } from './data/maps';
import { EXIT_FX } from './data/fx';
import { RAID } from './data/raid';
import type { SoundName } from './data/sounds';
import { roundsFor } from './data/pickups';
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
import { carriedGear, equip } from './sim/kit';
import { Bag } from './ui/bag';
import { Hud, nameOf, TEXT } from './ui/hud';
import type { BagState, HudState } from './ui/hudState';
import { useIcons } from './ui/icons';
import { Menus, type Report } from './ui/menus';
import { Tactical } from './ui/tactical';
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
  private settle: ReturnType<typeof deploy> = null;
  private fx!: Effects;
  private readonly hud: Hud;
  private readonly menus: Menus;
  readonly tactical: Tactical;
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
  private setNight!: (mix: number) => void;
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
    this.input = new BrowserInput(canvas);
    this.stage = new Stage(canvas);
    this.hud = new Hud(ui);
    this.tactical = new Tactical(ui, () => this.showMap(false));
    this.bag = new Bag(ui, (o) => this.sim.inventory.order(o));
    this.bagState = { pack: [], arms: [], held: 0, box: null, cash: 0, plates: 0, platesMax: HEALTH.spareMax, ammo: (gun) => this.sim.weapons.reserveOf(gun) };
    this.menus = new Menus(ui, {
      play: (map) => void this.play(map),
      deploy: (kit) => this.deploy(kit),
      trade: (item, pack) => {
        if (!trade(this.stash, item, pack)) return;
        this.save();
        this.menus.deploy(this.stash, this.map === 'rio', item === 'sell' ? 'Goods sold' : nameOf(item) + ' added to stash');
      },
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
      if (this.playing && this.sim.raid.state === 'on' && !this.sim.raid.aboard && this.sim.health.alive && !this.sim.inventory.open) {
        if (e.code === 'KeyM' || e.code === 'CapsLock' || (this.input.mapping && e.code === 'Escape')) {
          e.preventDefault();
          if (!e.repeat) this.showMap(!this.input.mapping);
          return;
        }
        if (!this.input.mapping && e.code === 'KeyZ' && !e.repeat) this.tactical.aim(this.rig.camera);
      }
      if (this.bag.shown && e.code === 'Escape') this.sim.inventory.close();
      if (this.input.locked && !e.repeat) this.callEnemies(e.code);
    });
    // With the mouse captured this pauses by itself, over the backpack it doesn't.
    addEventListener('mousedown', (e) => {
      if (e.button !== 1 || !this.playing || this.input.mapping || this.sim.inventory.open || !this.sim.health.alive || this.sim.raid.state !== 'on') return;
      e.preventDefault();
      this.tactical.aim(this.rig.camera);
    });
    addEventListener('blur', () => { if ((this.bag.shown || this.input.mapping) && !this.driven) this.pause(); });
    addEventListener('resize', () => this.resize());
    document.addEventListener('pointerlockchange', () => { if (!this.input.locked && !this.driven && !this.sim.inventory.open && !this.input.mapping) this.pause(); });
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
    this.tactical.load(this.sim, map, name);
    // Recoil the player pulled down becomes part of their aim.
    this.sim.weapons.onFold = (yaw, pitch) => {
      this.input.frame.yaw += yaw;
      this.input.frame.pitch += pitch;
    };
    this.raid?.dispose();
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
    this.raid = new RaidViews(level, this.sim.raid, world, this.boom);
    if (this.fx) this.fx.setWorld(world);
    else this.fx = new Effects(scene, world);
    this.fx.setSea(map.sea);
    this.light();
    this.hudState.exits = this.sim.raid.exits.map((e) => ({ name: e.name, x: 0, y: 0, far: 0, shown: false }));
    this.faceStart();
  }

  /** Prepare both ends of dusk before play. The light pool and sky shader stay intact during the raid. */
  private light() {
    const night = MAPS[this.map], day = daylight(night);
    const fixed = this.time === 'day' ? 0 : this.time === 'night' || this.sim.raid.state === 'off' ? 1 : null;
    const def = fixed === 1 ? night : day;
    const lamps = this.compiled.entities.filter((e): e is LampDef => e.type === 'light');
    this.stage.setMap(def, this.world, [...lamps, ...(this.cars?.lamps ?? [])], this.level);
    this.sky = buildSky(def.sky, this.loadTexture, fixed === null ? night.sky : undefined);
    this.level.add(this.sky);
    this.airs = new Airs(day, night);
    this.forest?.setAir(day, night);
    const white = new Color(1, 1, 1);
    const blend = this.stage.dayCycle(day, night, this.sky.material.uniforms.sunDir.value);
    let last = -1;
    this.setNight = (mix) => {
      const k = fixed ?? mix;
      const elapsed = fixed === null ? Math.min(this.sim.raid.time, RAID.clock.night) : fixed * RAID.clock.night;
      if (elapsed === last) return;
      last = elapsed;
      blend(k, elapsed);
      this.airs.setNight(k);
      this.forest?.setNight(k);
      this.sky.material.uniforms.nightMix.value = k;
      this.fx.ambient.copy(this.stage.hemi.color).lerp(white, 0.35).multiplyScalar(this.stage.hemi.intensity);
    };
    this.setNight(0);
  }

  private applySurface() {
    this.seaView?.setWater(settings.water);
    if (settings.surface === this.surface) return;
    this.surface = settings.surface;
    setSurface(this.level, GRAPHICS.surface[this.surface]);
  }

  private reset() {
    this.tactical.reset();
    this.settle = null;
    this.sim.restart();
    this.sim.drain(() => {});
    this.fx.clear();
    this.faceStart();
  }

  private begin() {
    if (this.sim.raid.state === 'on') return this.menus.deploy(this.stash, this.map === 'rio');
    this.start();
  }

  private deploy(kit: Loadout) {
    if (this.settle || this.playing || this.sim.raid.state !== 'on') return;
    const rio = this.map === 'rio';
    const selected = { ...kit, contract: rio && kit.contract };
    this.settle = deploy(this.stash, selected);
    if (!this.settle) return this.menus.deploy(this.stash, rio, 'Check the equipment available in your stash');
    equip(this.sim, selected);
    this.save();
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
    const gear = carriedGear(this.sim);
    for (const id of Object.keys(gear) as GearId[]) {
      items.push([nameOf(id) + ' ×' + gear[id], raid.state === 'out' ? 'Stored' : 'Lost']);
    }
    if (raid.contract) items.push(['Bank radio log', !raid.logRecovered ? 'Not recovered' : raid.state === 'out' ? '+' + TEXT.money(BONUS) : 'Lost']);
    const { worth } = inventory;
    const note = `${TEXT.raidStats(raid.time, kills)} ${raid.state === 'out' ? TEXT.brought(worth + (raid.logRecovered ? BONUS : 0)) : worth ? TEXT.lost(worth) : items.length ? 'Raid lost.' : TEXT.lostNothing}`;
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
    if (this.input.mapping) this.showMap(false);
    this.sim.inventory.close();
    this.input.clear();
    const { health, raid } = this.sim;
    if (raid.state === 'out') this.menus.show('out', this.report());
    else if (raid.state === 'expired') this.menus.show('expired', this.report());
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

  private showMap(open: boolean) {
    this.input.clear();
    this.input.mapping = open;
    this.tactical.show(open);
    if (this.driven) return;
    if (open) document.exitPointerLock();
    else if (this.playing) void this.input.lock().then((ok) => {
      if (!ok && !this.input.mapping && this.playing) this.pause();
    });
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
    if (e.type === 'raid' && (e.state === 'out' || e.state === 'expired')) {
      if (e.state === 'out' && this.settle && !this.driven) {
        this.settle(this.sim.inventory.haul(), carriedGear(this.sim), this.sim.raid.logRecovered);
        this.save();
      }
      this.settle = null;
      if (!this.driven) document.exitPointerLock();
      this.pause();
    }
    if (e.type === 'pickup' && e.pickup !== undefined) this.pickups.take(e.pickup);
    this.rig.handle(e);
    this.bag.handle(e);
    this.hud.handle(e, p.pos, p.yaw);
    this.fx.handle(e, this.view);
  };

  /** Fireworks are heard from where they are, but as if they were much closer. */
  private readonly boom = (name: SoundName, { x, y, z }: Vec3) => {
    const { position: ear } = this.rig.camera, k = EXIT_FX.fireworks.near;
    this.audio.play(name, { pos: { x: ear.x + (x - ear.x) * k, y: ear.y + (y - ear.y) * k, z: ear.z + (z - ear.z) * k } });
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
    this.raid.transport(cam, sim.time);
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
    this.setNight(smooth((sim.raid.time - RAID.clock.dusk) / (RAID.clock.night - RAID.clock.dusk)));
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
    this.tactical.update(this.playing && sim.health.alive && !sim.inventory.open && !sim.raid.aboard, cam, yaw);
    const t = performance.now();
    this.stage.render(cam, sim.playerAlive ? this.viewmodels : undefined);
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
    s.inserting = w.plating;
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
      if (isGun(id) && inv.owns(id)) {
        const rounds = nameOf(roundsFor(id));
        s.prompt = inv.fits ? TEXT.take(`${inv.spareIn(inv.target.item)} ${rounds}`, '', 0) : TEXT.enough(rounds);
      } else s.prompt = inv.fits ? TEXT.take(name, swap ? nameOf(swap.id) : '', price) : TEXT.noRoom(name, price);
    }
  }

  private raidHud(s: HudState) {
    const { raid, player, inventory } = this.sim;
    s.raid = raid.state === 'on';
    s.raidTime = raid.time;
    s.raidPhase = raid.phase;
    s.objective = !raid.contract ? '' : raid.logRecovered ? 'RADIO LOG · EXTRACT' :
      raid.phase === 'day' ? 'BANK VAULT · AFTER SUNSET' : 'SEARCH THE BANK VAULT';
    if (!s.raid) return;
    s.bag = inventory.used;
    s.bagSize = INVENTORY.pack;
    s.worth = inventory.worth;
    s.alarm = raid.alarm;
    if (raid.aboard) {
      s.prompt = TEXT.extracting;
      s.doing = 0;
    } else if (raid.on) {
      const { countdown } = RAID.transport;
      s.prompt = TEXT.stay(Math.ceil(countdown - raid.held));
      s.doing = raid.held / countdown;
    } else if (s.prompt || s.looting) {
      // That comes first.
    } else if (raid.near) {
      s.prompt = raid.near.opened ? (raid.hasLog(raid.near) ? 'F: RECOVER RADIO LOG' : TEXT.open[raid.near.kind]) : TEXT.search[raid.near.kind];
      s.doing = raid.searching;
    } else if (raid.finalRescue || raid.called) {
      const here = raid.at && raid.isCalled(raid.at) ? raid.at : null;
      const stop = raid.finalRescue ? here ?? raid.called : raid.called;
      if (!stop) s.prompt = raid.time >= RAID.clock.departure - RAID.exit.board ? TEXT.finalBoard : TEXT.final;
      else if (raid.isBoarding(stop)) {
        const left = raid.finalRescue ? RAID.clock.departure - raid.time : raid.left;
        s.prompt = TEXT.board(stop.boat ? 'THE BOAT' : stop.train ? 'THE TRAIN' : stop.name, Math.ceil(left));
        // Arrival fills the bar. Once the ride is here the bar shows time left to act.
        const wait = (stop.train || stop.boat) && !raid.finalRescue ? RAID.transport.wait : RAID.exit.board;
        s.doing = Math.min(1, left / wait);
      } else {
        const left = raid.arrivalIn(stop), { signal, travel } = RAID.exit, answered = left <= travel;
        s.prompt = answered ? TEXT.arrival(stop.name, Math.ceil(left)) : TEXT.signalling(Math.ceil(left - travel));
        s.doing = 1 - (answered ? left / travel : (left - travel) / signal);
      }
    } else if (raid.at) {
      const wait = Math.ceil(raid.at.readyAt - raid.time);
      s.prompt = wait > 0 ? TEXT.cooldown(wait) : raid.at.train ? TEXT.callTrain : raid.at.boat ? TEXT.callBoat : TEXT.call;
    }
    const cam = this.rig.camera, p = this.point;
    raid.exits.forEach((e, i) => {
      const m = s.exits[i];
      m.name = e.name;
      const target = raid.isBoarding(e) ? e.boat ?? e.train ?? e.pos : e.pos;
      p.set(target.x, target.y + 1.8, target.z);
      m.far = Math.round(p.distanceTo(player.pos));
      p.project(cam);
      const above = e.signal === 'platform' && player.pos.y >= e.pos.y + e.size[1];
      m.shown = !raid.aboard && !above && (raid.at !== e || (raid.isBoarding(e) && !!e.dock)) && raid.on !== e &&
        p.z < 1 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.9;
      m.x = Math.round((p.x * 0.5 + 0.5) * innerWidth);
      m.y = Math.round((0.5 - p.y * 0.5) * innerHeight);
    });
  }

  perf() {
    const { calls, triangles } = this.stage.renderer.info.render;
    return { calls, triangles, fps: Math.round(this.fps), renderMs: +this.frameMs.toFixed(2) };
  }
}
