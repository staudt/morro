/**
 * WebAudio playback. Buffers come from synth.ts, or from recordings made as loud as those, and already carry the mix,
 * so this file only deals with space (panning, distance, reverb), voice limits and variation.
 *
 * voice: source -> gain -> [distance lowpass -> panner] -> bus -> danger lowpass -> limiter -> volume -> out
 *                                                    send -> reverb -^
 * Hit feedback, UI and the heartbeat go straight to the limiter, so they stay clear when near death.
 */
import type { Vec3 } from '../core/math';
import { BED_LOOPS, SAMPLE_TRIM } from '../data/samples';
import type { SoundName } from '../data/sounds';
import { SOUNDS } from '../data/sounds';
import type { Bed } from './beds';
import { type Clips, fetchClips, fetchLoops, type LoopName, matchLoudness } from './samples';
import { renderHeartbeat, renderImpulse, renderSound, variantCount } from './synth';

export interface PlayOptions {
  /** World position. Without it the sound plays centred on the player. */
  pos?: Vec3;
  volume?: number;
  pitch?: number;
  /** Behind a wall: duller and quieter. */
  covered?: boolean;
}

const MAX_VOICES = 32;
/** Metres at which a positional sound plays at full level, and past which it stops fading. */
const REF_DIST = 4;
const MAX_DIST = 80;
/** Metres where air absorption starts, and the lowpass cutoff it reaches at MAX_DIST. */
const MUFFLE_FROM = 8;
const MUFFLE_HZ = 1800;
/** What a wall in between lets through: the highest frequency and the share of the level. */
const COVERED_HZ = 1100;
const COVERED_GAIN = 0.65;
/** Trim after the limiter: the browser's compressor adds makeup gain of its own. */
const OUTPUT_TRIM = 0.75;
/** Footsteps are baked quiet for the player's own; others' need to be heard to be useful. */
const POSITIONAL_STEP_BOOST = 1.8;
const STEPS = new Set<SoundName>(['footstep', 'sprint_step', 'step_earth', 'rustle', 'splash']);
/** Seconds into a recorded loop at which it starts and comes back to. */
const LOOP_FROM = 0.25;
const BED_GAIN: Record<Bed, number> = { city: 0.2, forest: 0.26, sea: 0.3 };

/** Below this the player counts as fine: no heartbeat. */
const DANGER_SILENT = 0.05;
/** World lowpass when open and at full danger. */
const OPEN_HZ = 20000;
const DYING_HZ = 900;
/** Heart rate rises linearly from the first pair to the second. */
const BEAT_LOW = { level: 0.2, bpm: 60 };
const BEAT_HIGH = { level: 1, bpm: 130 };

/** Reverb send per sound. Unlisted: a touch for positional sounds, none for the player's own. */
const SEND: Partial<Record<SoundName, number>> = {
  revolver_fire: 0.45, shotgun_fire: 0.5, smg_fire: 0.2, rifle_fire: 0.6, minigun_fire: 0.18, glass_break: 0.2,
  target_hit: 0.25, plate_break: 0.12, electric_release: 0.2, electric_impact: 0.2,
};
const DEFAULT_SEND = 0.08;

/** Minimum seconds between two starts of a sound; many events in one tick should not stack. */
const DEFAULT_GAP = 0.025;
const GAP: Partial<Record<SoundName, number>> = {
  footstep: 0.08, sprint_step: 0.08, step_earth: 0.08, rustle: 0.08, splash: 0.08, smg_fire: 0.04, minigun_fire: 0.03, impact_wall: 0.035, impact_flesh: 0.035,
  hitmarker: 0.035, glass_break: 0.06, enemy_groan: 0.4, brute_groan: 0.4, enemy_hurt: 0.08, human_mutter: 0.6, human_hurt: 0.08, mask_breath: 0.6, ui_click: 0.04,
};
/** Most simultaneous copies of one sound. */
const DEFAULT_COPIES = 6;
const COPIES: Partial<Record<SoundName, number>> = { enemy_groan: 3, brute_groan: 2, human_mutter: 2, mask_breath: 2, footstep: 8, sprint_step: 8, step_earth: 8, rustle: 8, splash: 6 };

const GUNS = new Set<SoundName>(['revolver_fire', 'shotgun_fire', 'smg_fire', 'rifle_fire', 'minigun_fire']);
/** Feedback the player must not miss. */
const VITAL = new Set<SoundName>(['hitmarker', 'headshot', 'kill', 'plate_hit', 'plate_break', 'player_hurt', 'player_death']);
/** Never muffled by danger. */
const CLEAR = new Set<SoundName>(['hitmarker', 'headshot', 'kill', 'ui_click']);
/** Played at exactly the requested pitch: tonal cues would sound out of tune. */
const FIXED_PITCH = new Set<SoundName>(['hitmarker', 'headshot', 'kill', 'pickup_health', 'pickup_armor', 'ui_click']);

interface Voice {
  key: string;
  priority: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
  nodes: AudioNode[];
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class GameAudio {
  private ctx: AudioContext | null = null;
  private bus!: GainNode;
  private master!: GainNode;
  private reverb!: ConvolverNode;
  private muffler!: BiquadFilterNode;
  private clear!: GainNode;
  private danger = 0;
  private nextBeat = 0;
  private beat: AudioBufferSourceNode | null = null;
  private beatBuffer: AudioBuffer | null = null;
  private voices: Voice[] = [];
  private readonly buffers = new Map<SoundName, AudioBuffer[]>();
  /** Sounds whose buffers are recordings. */
  private readonly recorded = new Set<SoundName>();
  /** On their way from the moment the page opens, so they are mostly here by the first shot. */
  private readonly clips: Clips;
  private readonly loops: Partial<ReturnType<typeof fetchLoops>>;
  private readonly lastStart = new Map<string, number>();
  private readonly lastVariant = new Map<SoundName, number>();
  private volume = 0.8;
  private hidden = false;
  private readonly beds: Partial<Record<Bed, { gain: GainNode; level: number }>> = {};
  private readonly ear = { pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };

  /** `recordings` off: only generated sounds, to compare. */
  constructor(recordings = true) {
    this.clips = recordings ? fetchClips(import.meta.env.BASE_URL) : new Map();
    this.loops = recordings ? fetchLoops(import.meta.env.BASE_URL) : {};
  }

  /** Call from a user gesture. Safe to call on every click. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume * OUTPUT_TRIM;
    this.bus = ctx.createGain();
    this.muffler = ctx.createBiquadFilter();
    this.muffler.type = 'lowpass';
    this.muffler.Q.value = -3; // dB for lowpass: no resonant bump
    this.muffler.frequency.value = OPEN_HZ * (DYING_HZ / OPEN_HZ) ** this.danger;
    this.clear = ctx.createGain();
    this.bus.connect(this.muffler).connect(limiter).connect(this.master).connect(ctx.destination);
    this.clear.connect(limiter);

    this.reverb = ctx.createConvolver();
    const [left, right] = renderImpulse(ctx.sampleRate);
    const impulse = ctx.createBuffer(2, left.length, ctx.sampleRate);
    impulse.getChannelData(0).set(left);
    impulse.getChannelData(1).set(right);
    this.reverb.buffer = impulse;
    this.reverb.connect(this.bus);

    this.applyListener();
    if (this.hidden) void ctx.suspend();
    else void ctx.resume();
    this.renderInBackground();
    void this.decodeClips(ctx);
    this.makeBeds(ctx);
  }

  /** One sound at a time, each replaced only once all its clips are ready. */
  private async decodeClips(ctx: AudioContext): Promise<void> {
    for (const [name, loading] of this.clips) {
      const files = await loading;
      if (!files) continue;
      try {
        const list = await Promise.all(files.map((f) => ctx.decodeAudioData(f)));
        const model = this.renderVariant(name, 0).getChannelData(0);
        for (const b of list) matchLoudness(b.getChannelData(0), model, ctx.sampleRate, SAMPLE_TRIM[name]);
        this.buffers.set(name, list);
        this.recorded.add(name);
      } catch (e) {
        console.warn(`Can't play the recording of ${name}, using the generated sound:`, e);
      }
    }
    this.clips.clear();
  }

  /** They are silent until `setAmbience` wants them. */
  private makeBeds(ctx: AudioContext): void {
    const worker = new Worker(new URL('./beds.ts', import.meta.url), { type: 'module' });
    const names = Object.keys(BED_GAIN) as Bed[];
    const recorded: Partial<Record<Bed, AudioBuffer>> = {};
    worker.onmessage = ({ data: { bed, sound } }: MessageEvent<{ bed: Bed; sound: Float32Array }>) => {
      const gain = ctx.createGain(), source = ctx.createBufferSource();
      gain.gain.value = 0;
      source.buffer = this.buffer(sound);
      source.loop = true;
      source.connect(gain).connect(this.bus);
      source.start();
      const loop = recorded[bed];
      if (loop) {
        const over = ctx.createBufferSource();
        over.buffer = loop;
        over.loop = true;
        // The file goes on for a while after it repeats, so the loop can stay clear of the gaps an encoder leaves at the ends.
        over.loopStart = LOOP_FROM;
        over.loopEnd = LOOP_FROM + BED_LOOPS[bed as LoopName];
        over.connect(gain);
        over.start(0, LOOP_FROM);
      }
      this.beds[bed] = { gain, level: 0 };
      if (names.every((n) => this.beds[n])) worker.terminate();
    };
    for (const bed of names) {
      void (async () => {
        const file = await this.loops[bed as LoopName];
        if (file) recorded[bed] = await ctx.decodeAudioData(file).catch(() => undefined);
        worker.postMessage({ bed, rate: ctx.sampleRate, under: !!recorded[bed] });
      })();
    }
  }

  setVolume(v: number): void {
    this.volume = clamp01(v);
    if (this.ctx) this.master.gain.setTargetAtTime(this.volume * OUTPUT_TRIM, this.ctx.currentTime, 0.02);
  }

  setListener(pos: Vec3, forward: Vec3, up: Vec3): void {
    Object.assign(this.ear.pos, pos);
    Object.assign(this.ear.forward, forward);
    Object.assign(this.ear.up, up);
    this.applyListener();
  }

  play(name: SoundName, opts: PlayOptions = {}): void {
    const ctx = this.ctx;
    // A suspended context would queue everything and fire it at once on resume.
    if (!ctx || this.hidden || ctx.state !== 'running') return;
    const { pos } = opts;
    let volume = opts.volume ?? 1;
    if (volume <= 0) return;

    let dist = 0;
    if (pos) {
      const e = this.ear.pos;
      dist = Math.hypot(pos.x - e.x, pos.y - e.y, pos.z - e.z);
      if (dist > MAX_DIST && !GUNS.has(name)) return;
      if (STEPS.has(name)) volume *= POSITIONAL_STEP_BOOST;
    }

    const now = ctx.currentTime;
    // The player's own sounds and the world's are throttled apart, so enemy steps never swallow yours.
    const key = pos ? `${name}@` : name;
    if (now - (this.lastStart.get(key) ?? -1) < (GAP[name] ?? DEFAULT_GAP)) return;

    const priority = !pos ? (GUNS.has(name) || VITAL.has(name) ? 4 : 3) : (GUNS.has(name) ? 2 : 1) - dist / (MAX_DIST * 2);
    let copies = 0;
    let oldest: Voice | undefined;
    for (const v of this.voices) {
      if (v.key !== key) continue;
      copies++;
      oldest ??= v;
    }
    if (copies >= (COPIES[name] ?? DEFAULT_COPIES)) this.stop(oldest!);
    if (this.voices.length >= MAX_VOICES) {
      // Lowest priority goes first; ties go to the oldest.
      let victim = this.voices[0];
      for (const v of this.voices) if (v.priority < victim.priority) victim = v;
      if (victim.priority > priority) return;
      this.stop(victim);
    }
    this.lastStart.set(key, now);

    const source = ctx.createBufferSource();
    source.buffer = this.pick(name);
    const spread = FIXED_PITCH.has(name) ? 0 : GUNS.has(name) ? 0.025 : 0.06;
    source.playbackRate.value = (opts.pitch ?? 1) * (1 + spread * (Math.random() * 2 - 1));
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    const nodes: AudioNode[] = [source, gain];

    let out: AudioNode = gain;
    if (pos) {
      const muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.Q.value = 0.5;
      const far = clamp01((dist - MUFFLE_FROM) / (MAX_DIST - MUFFLE_FROM));
      const open = 20000 * (MUFFLE_HZ / 20000) ** far;
      muffle.frequency.value = opts.covered ? Math.min(open, COVERED_HZ) : open;
      if (opts.covered) gain.gain.value *= COVERED_GAIN;
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = REF_DIST;
      panner.maxDistance = MAX_DIST;
      panner.rolloffFactor = 1;
      if (panner.positionX) {
        panner.positionX.value = pos.x;
        panner.positionY.value = pos.y;
        panner.positionZ.value = pos.z;
      } else {
        panner.setPosition(pos.x, pos.y, pos.z);
      }
      out = gain.connect(muffle).connect(panner);
      nodes.push(muffle, panner);
    }
    out.connect(CLEAR.has(name) ? this.clear : this.bus);

    const amount = SEND[name] ?? (pos ? DEFAULT_SEND : 0);
    if (amount > 0) {
      const send = ctx.createGain();
      // The send bypasses the panner. It falls off slower than the direct sound, so far shots sound far.
      const att = REF_DIST / Math.max(REF_DIST, Math.min(dist, MAX_DIST));
      send.gain.value = amount * Math.sqrt(att);
      gain.connect(send).connect(this.reverb);
      nodes.push(send);
    }

    const voice: Voice = { key, priority, source, gain, nodes };
    this.voices.push(voice);
    source.onended = () => this.release(voice);
    source.start();
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) this.stopBeat();
    if (hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /** How close to death, 0 fine to 1 nearly dead. Call every frame: it drives the heartbeat and muffles the world. */
  setDanger(level: number): void {
    const next = clamp01(level);
    const ctx = this.ctx;
    // Ignore tiny steps from regeneration, but always land exactly on the ends.
    const changed = next !== this.danger && (Math.abs(next - this.danger) > 0.005 || next === 0 || next === 1);
    if (changed) {
      // Muffle quickly when hurt, clear slowly on recovery.
      const ease = next > this.danger ? 0.1 : 0.4;
      this.danger = next;
      if (ctx) this.muffler.frequency.setTargetAtTime(OPEN_HZ * (DYING_HZ / OPEN_HZ) ** next, ctx.currentTime, ease);
    }
    if (!ctx || this.hidden || ctx.state !== 'running') return;
    if (this.danger < DANGER_SILENT) {
      if (this.nextBeat) this.stopBeat();
      return;
    }
    const now = ctx.currentTime;
    if (now < this.nextBeat) return;
    const t = clamp01((this.danger - BEAT_LOW.level) / (BEAT_HIGH.level - BEAT_LOW.level));
    this.nextBeat = now + 60 / (BEAT_LOW.bpm + (BEAT_HIGH.bpm - BEAT_LOW.bpm) * t);
    this.beatBuffer ??= this.buffer(renderHeartbeat(ctx.sampleRate));
    const source = ctx.createBufferSource();
    source.buffer = this.beatBuffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.25 + 0.75 * this.danger;
    source.connect(gain).connect(this.clear);
    source.onended = () => gain.disconnect();
    source.start();
    this.beat = source;
  }

  private stopBeat(): void {
    this.beat?.stop();
    this.beat = null;
    this.nextBeat = 0;
  }

  /** Background sounds, 0..1 each. Call as often as you like. */
  setAmbience(levels: Record<Bed, number>): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const name of Object.keys(this.beds) as Bed[]) {
      const level = clamp01(levels[name]), bed = this.beds[name]!;
      // Skips steps nobody hears, but always arrives exactly at silence and full level.
      if (level === bed.level || (Math.abs(level - bed.level) < 0.02 && level > 0 && level < 1)) continue;
      bed.level = level;
      bed.gain.gain.setTargetAtTime(level * BED_GAIN[name], ctx.currentTime, 0.4);
    }
  }

  private applyListener(): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const { pos, forward, up } = this.ear;
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
      l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
    } else {
      // Firefox still has only the old setters.
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  private buffer(data: Float32Array): AudioBuffer {
    const buf = this.ctx!.createBuffer(1, data.length, this.ctx!.sampleRate);
    buf.getChannelData(0).set(data);
    return buf;
  }

  private renderVariant(name: SoundName, v: number): AudioBuffer {
    let list = this.buffers.get(name);
    if (!list) this.buffers.set(name, (list = []));
    return (list[v] ??= this.buffer(renderSound(name, v, this.ctx!.sampleRate)));
  }

  /** A random variation, never the same one twice running. */
  private pick(name: SoundName): AudioBuffer {
    const list = this.buffers.get(name);
    const n = this.recorded.has(name) ? list!.length : variantCount(name);
    const last = this.lastVariant.get(name) ?? -1;
    let v = Math.floor(Math.random() * n);
    if (n > 1 && v === last) v = (v + 1) % n;
    // Making one takes up to several milliseconds, too long in the middle of a fight. Any finished one will do.
    if (list && !list[v]) v = list.findIndex((b) => b);
    this.lastVariant.set(name, v);
    return this.renderVariant(name, v);
  }

  /** Render everything in short slices so start-up never stalls. Anything played sooner renders on demand. */
  private renderInBackground(): void {
    const names = [...SOUNDS].sort((a, b) => Number(GUNS.has(b)) - Number(GUNS.has(a)));
    // One of every sound first, then the variations.
    const jobs = names.flatMap((name) => Array.from({ length: variantCount(name) }, (_, v) => [name, v] as const)).sort((a, b) => a[1] - b[1]);
    let next = 0;
    const slice = () => {
      const until = performance.now() + 6;
      while (next < jobs.length && performance.now() < until) {
        const job = jobs[next++];
        if (!this.recorded.has(job[0])) this.renderVariant(...job);
      }
      if (next < jobs.length) setTimeout(slice, 16);
    };
    setTimeout(slice, 0);
  }

  private stop(voice: Voice): void {
    const now = this.ctx!.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, 0.004);
    voice.source.stop(now + 0.02);
    // Free the slot now; the nodes disconnect when the source ends.
    const i = this.voices.indexOf(voice);
    if (i >= 0) this.voices.splice(i, 1);
  }

  private release(voice: Voice): void {
    for (const n of voice.nodes) n.disconnect();
    const i = this.voices.indexOf(voice);
    if (i >= 0) this.voices.splice(i, 1);
  }
}
