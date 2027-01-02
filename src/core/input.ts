import { clamp } from './math';
import { MOVEMENT } from '../data/movement';
import { settings } from './settings';
import { SprintToggle } from './sprintToggle';

export const BUTTONS = [
  'jump', 'sprint', 'crouch', 'fire', 'ads', 'reload', 'melee', 'kick', 'plate', 'use', 'inspect', 'bag',
  'slot1', 'slot2', 'slot3', 'slot4', 'next', 'prev',
] as const;
export type Button = (typeof BUTTONS)[number];

/** One sim step of player intent. The sim reads only this, never the DOM. Buttons are "held". */
export interface InputFrame extends Record<Button, boolean> {
  /** Strafe -1..1, right positive. */
  moveX: number;
  /** Forward -1..1, forward positive. */
  moveY: number;
  /** Absolute mouse aim in radians, before recoil. See aimDir() for the convention. */
  yaw: number;
  pitch: number;
}

export function emptyInput(): InputFrame {
  const f = { moveX: 0, moveY: 0, yaw: 0, pitch: 0 } as InputFrame;
  for (const b of BUTTONS) f[b] = false;
  return f;
}

export const PITCH_LIMIT = 1.54;

const KEYS: Record<string, Button> = {
  Space: 'jump', ShiftLeft: 'sprint', ControlLeft: 'crouch', KeyC: 'crouch', KeyR: 'reload', KeyV: 'melee',
  KeyE: 'kick', KeyG: 'plate', KeyF: 'use', KeyI: 'inspect', Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Tab: 'bag',
};

/** Collects keyboard and mouse. Taps shorter than a sim step still reach the sim for one step. */
export class BrowserInput {
  readonly frame = emptyInput();
  private readonly down = new Set<string>();
  private readonly held = new Set<Button>();
  private readonly tapped = new Set<Button>();
  private readonly toggled = new Set<Button>();
  private readonly sprint = new SprintToggle(() => MOVEMENT.tac.doubleTap);
  /** Multiplies mouse movement, set by the game while aiming down sights. */
  aimScale = 1;
  /** The player is sprinting, set by the game: only then does a press stop the latched sprint. */
  running = false;
  /** The mouse is a cursor over the inventory: keys still reach the player, the mouse doesn't. */
  cursor = false;
  /** The tactical map owns the keyboard and pointer. */
  mapping = false;

  constructor(private readonly el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (this.mapping || (!this.locked && !this.cursor)) return;
      if (e.code !== 'Escape' && !/^F\d/.test(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      if (KEYS[e.code]) this.press(KEYS[e.code]);
    });
    addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      if (KEYS[e.code]) this.held.delete(KEYS[e.code]);
    });
    addEventListener('blur', () => this.clear());
    addEventListener('mousedown', (e) => {
      if (!this.locked || this.mapping) return;
      if (e.button === 0) this.press('fire');
      if (e.button === 2) this.press('ads');
      if (e.button === 4) this.press('melee');
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.held.delete('fire');
      if (e.button === 2) this.held.delete('ads');
      if (e.button === 4) this.held.delete('melee');
    });
    addEventListener('contextmenu', (e) => this.locked && e.preventDefault());
    addEventListener('wheel', (e) => {
      if (this.locked && !this.mapping && e.deltaY) this.tapped.add(e.deltaY > 0 ? 'next' : 'prev');
    }, { passive: true });
    addEventListener('mousemove', (e) => {
      if (!this.locked || this.mapping) return;
      const k = 0.0022 * settings.sensitivity * this.aimScale;
      this.frame.yaw -= e.movementX * k;
      this.frame.pitch = clamp(this.frame.pitch - e.movementY * k * (settings.invertY ? -1 : 1), -PITCH_LIMIT, PITCH_LIMIT);
    });
  }

  private press(b: Button) {
    // Toggles: a second press releases. Jumping or sprinting stands you up.
    if ((b === 'ads' && settings.toggleAds) || (b === 'crouch' && settings.toggleCrouch)) {
      if (this.toggled.delete(b)) return;
      this.toggled.add(b);
    }
    if (b === 'jump' || b === 'sprint') this.toggled.delete('crouch');
    this.held.add(b);
    if (b === 'sprint' && settings.toggleSprint) this.sprint.press(this.running);
    else this.tapped.add(b);
  }

  /** Lets go of the mouse buttons, a latched aim included. */
  releaseMouse() {
    for (const b of ['fire', 'ads', 'melee'] as const) {
      this.held.delete(b);
      this.toggled.delete(b);
    }
  }

  clear() {
    this.down.clear();
    this.held.clear();
    this.tapped.clear();
    this.toggled.clear();
    this.sprint.clear();
  }

  get locked() {
    return document.pointerLockElement === this.el;
  }

  /** Raw mouse input where the browser supports it, so OS acceleration doesn't affect aim. Returns whether it worked. */
  async lock(): Promise<boolean> {
    try {
      await (this.el.requestPointerLock as (o?: object) => Promise<void> | undefined).call(this.el, { unadjustedMovement: true });
    } catch {
      // The browser refuses for a moment after Escape.
      try { await this.el.requestPointerLock(); } catch { return false; }
    }
    return true;
  }

  /** Call once per sim step. */
  poll(dt: number): InputFrame {
    const d = this.down;
    const f = this.frame;
    f.moveY = (d.has('KeyW') || d.has('ArrowUp') ? 1 : 0) - (d.has('KeyS') || d.has('ArrowDown') ? 1 : 0);
    f.moveX = (d.has('KeyD') || d.has('ArrowRight') ? 1 : 0) - (d.has('KeyA') || d.has('ArrowLeft') ? 1 : 0);
    for (const b of BUTTONS) f[b] = this.held.has(b) || this.tapped.has(b) || this.toggled.has(b);
    if (settings.toggleSprint) f.sprint = this.sprint.update(dt, f.moveY > 0, this.held.has('sprint'));
    this.tapped.clear();
    return f;
  }
}
