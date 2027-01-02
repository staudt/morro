import type { WeaponId } from '../core/events';
import type { Item } from '../sim/inventory';

/** What the open backpack shows. Lists are the sim's own: read only. */
export interface BagState {
  pack: readonly (Item | null)[];
  /** Two guns and the blade, and which of them is in hand. */
  arms: readonly (Item | null)[];
  held: number;
  /** The container being searched. */
  box: { name: string; items: readonly (Item | null)[] } | null;
  /** Rolls of notes. */
  cash: number;
  plates: number;
  platesMax: number;
  /** Spare rounds for a gun. */
  ammo(gun: WeaponId): number;
}

/** Everything the HUD draws. The game fills one of these per frame; the HUD never touches the sim. */
export interface HudState {
  health: number;
  healthMax: number;
  regenCap: number;
  plates: readonly number[];
  platePoints: number;
  spare: number;
  /** 0 when idle. */
  inserting: number;
  weapon: WeaponId;
  weaponName: string;
  mag: number;
  magSize: number;
  /** -1 is unlimited. */
  reserve: number;
  /** 0..1 while reloading, else 0. */
  reloading: number;
  /** Cone radius in CSS pixels at the current FOV. */
  spreadPx: number;
  /** 0 hip, 1 fully aimed (crosshair fades out). */
  aim: number;
  /** 0..1 machete charge. */
  charge: number;
  tacCharge: number;
  speed: number;
  yaw: number;
  /** Player position on the ground plane, to keep direction arcs on their world source. */
  x: number;
  z: number;
  /** How far enemies hear the player right now, metres. */
  loudness: number;
  kills: number;
  /** The current wave, 0 without waves, how many of it are left, and seconds until it starts while they rest. */
  wave: number;
  foes: number;
  rest: number;
  fps: number;
  /** In a raid. The rest means nothing outside one. */
  raid: boolean;
  /** Elapsed simulation seconds and the current stage of the raid. */
  raidTime: number;
  objective: string;
  raidPhase: 'day' | 'dusk' | 'night' | 'final';
  /** Things in the backpack, how many fit, and what they are worth. */
  bag: number;
  bagSize: number;
  worth: number;
  /** 0..1. Full brings a group. */
  alarm: number;
  /** The backpack is open, which hides what is for aiming. */
  looting: boolean;
  /** What the use key does here, and how far that is, 0..1. Also outside raids. */
  prompt: string;
  doing: number;
  /** Ways out: place on screen in CSS pixels, distance in metres. */
  exits: { name: string; x: number; y: number; far: number; shown: boolean }[];
}
