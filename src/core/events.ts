import type { Vec3 } from './math';
import type { ItemId } from '../data/items';
import type { SoundName } from '../data/sounds';

/** What a surface is made of: chooses impact effects and sounds. */
export type Surface = 'concrete' | 'brick' | 'metal' | 'wood' | 'tile' | 'dirt' | 'glass';
export type HitZone = 'head' | 'body' | 'leg';
export type WeaponId = 'machete' | 'revolver' | 'shotgun' | 'smg' | 'rifle';
export type DamageSource = WeaponId | 'kick' | 'enemy' | 'fall';

/**
 * Everything the sim tells the outside world. Rendering, audio and UI only react to these and read state.
 * Positions are plain copies in world space, never live vectors.
 */
export type GameEvent =
  /**
   * Any one-shot sound. Without pos it plays on the player, centred. `cue`: somebody other than the player made it, so the HUD
   * points to it on the awareness ring. The value is how far it carries, in metres.
   */
  | { type: 'sound'; name: SoundName; pos?: Vec3; volume?: number; pitch?: number; cue?: number }
  /** The player's gun went off: muzzle flash, light, camera kick. */
  | { type: 'shot'; weapon: WeaponId; dir: Vec3 }
  /** Bullet path. Player tracers start at the viewmodel muzzle, so `from` is only the eye for them. */
  | { type: 'tracer'; from: Vec3; to: Vec3; owner: 'player' | 'enemy' }
  /** Lightning lets go. power: 0.4 for a jolt of the Electrician's touch, 1 for a ball bursting, 2 for one going off in his hand. */
  | { type: 'spark'; pos: Vec3; power: number }
  /** `moving`: on something that won't stay where it is, so a mark would be left hanging in the air. */
  | { type: 'impact'; pos: Vec3; normal: Vec3; surface: Surface; kind: 'bullet' | 'pellet' | 'blade' | 'boot'; moving?: boolean }
  /** Eject a casing or shell from the viewmodel. */
  | { type: 'casing'; weapon: WeaponId }
  /** dir: the way the hit was travelling. */
  | { type: 'blood'; pos: Vec3; dir: Vec3; zone: HitZone; amount: number; lethal: boolean }
  /** The player damaged something: hitmarker and kill feedback. */
  | { type: 'hit'; actorId: number; zone: HitZone; damage: number; killed: boolean; source: DamageSource }
  | { type: 'hurt'; damage: number; from: Vec3 | null; plate: boolean; plateBroke: boolean; health: number }
  | { type: 'died' }
  /**
   * The player got something. amount: how much of it they could use. pickup: which one on the ground it was.
   * cell: the slot of the open container it came out of by itself. to: the slot of the backpack it went to, if it has no counter.
   */
  | { type: 'pickup'; item: ItemId; amount: number; pickup?: number; cell?: number; to?: number }
  /** A medkit was used. amount: health points. */
  | { type: 'healed'; amount: number }
  /** There was no slot left for something. */
  | { type: 'full' }
  /** The plate key was pressed without a spare plate left. */
  | { type: 'noPlates' }
  /** The way out was called, answered, is here, or left without the player. The alarm brought a group. The player got away. */
  | { type: 'raid'; state: 'called' | 'coming' | 'arrived' | 'missed' | 'alarm' | 'out' | 'dusk' | 'final' | 'expired' | 'reported' | 'missing' | 'dispatch' | 'recovered' }
  /** An enemy who didn't know about the player heard them. */
  | { type: 'heard' }
  | { type: 'jump' }
  | { type: 'land'; speed: number }
  | { type: 'footstep'; speed: number; pos: Vec3 }
  | { type: 'slide'; on: boolean }
  | { type: 'mantle'; height: number }
  /** Freeze the sim for a few frames (seconds). */
  | { type: 'hitstop'; time: number }
  /** Camera shake, 0..1. */
  | { type: 'shake'; amount: number }
  /** A wave is announced, starts, or has been beaten. */
  | { type: 'wave'; number: number; state: 'coming' | 'start' | 'cleared' }
  | { type: 'message'; text: string };
