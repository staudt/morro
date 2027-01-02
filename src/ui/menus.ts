import './ui.css';
import './deploy.css';
import type { MapName } from '../data/maps';
import type { Graphics } from '../data/graphics';
import { onSettings, resetSettings, setSetting, type Settings } from '../core/settings';
import { type GearId, type Loadout, type Stash } from '../core/stash';
import { TEXT } from './hud';
import { DEPLOY, Prep } from './prep';

export interface MenuCallbacks {
  play(map: MapName): void;
  resume(): void;
  restart(): void;
  /** Back to the title. */
  quit(): void;
  deploy?(kit: Loadout): void;
  trade?(item: GearId | 'sell', pack?: Loadout['pack']): void;
}
/** What a screen says about how it went. */
export interface Report {
  note?: string;
  items?: [name: string, value: string][];
}
export type Screen = 'title' | 'deploy' | 'pause' | 'dead' | 'expired' | 'out' | null;

type KeysOf<V> = { [K in keyof Settings]: Settings[K] extends V ? K : never }[keyof Settings];
type Row =
  | { kind: 'range'; key: KeysOf<number>; min: number; max: number; step: number; format(v: number): string }
  | { kind: 'check'; key: KeysOf<boolean> }
  | { kind: 'select'; key: 'look' | 'quality' | keyof Graphics; options: Record<string, string> };

const percent = (v: number) => `${Math.round(v * 100)}%`;
const ROWS: Row[] = [
  { kind: 'range', key: 'sensitivity', min: 0.1, max: 3, step: 0.05, format: (v) => v.toFixed(2) },
  { kind: 'range', key: 'adsSensitivity', min: 0.1, max: 2, step: 0.05, format: (v) => v.toFixed(2) },
  { kind: 'check', key: 'invertY' },
  { kind: 'range', key: 'fov', min: 80, max: 120, step: 1, format: (v) => `${v}°` },
  { kind: 'range', key: 'volume', min: 0, max: 1, step: 0.05, format: percent },
  { kind: 'range', key: 'brightness', min: 0.6, max: 2, step: 0.05, format: percent },
  { kind: 'range', key: 'motion', min: 0, max: 1, step: 0.05, format: percent },
  { kind: 'check', key: 'toggleAds' },
  { kind: 'check', key: 'toggleSprint' },
  { kind: 'check', key: 'toggleCrouch' },
  { kind: 'select', key: 'look', options: TEXT.lookOptions },
  { kind: 'select', key: 'quality', options: TEXT.qualityOptions },
  { kind: 'select', key: 'resolution', options: TEXT.resolutionOptions },
  { kind: 'select', key: 'shadows', options: TEXT.shadowsOptions },
  { kind: 'select', key: 'lights', options: TEXT.lightsOptions },
  { kind: 'select', key: 'surface', options: TEXT.surfaceOptions },
  { kind: 'select', key: 'water', options: TEXT.waterOptions },
  { kind: 'select', key: 'view', options: TEXT.viewOptions },
  { kind: 'check', key: 'soundRing' },
  { kind: 'check', key: 'fpsCounter' },
];

/** Own stencil letterforms, so the wordmark looks the same without any installed font. */
const WORDMARK = (() => {
  const m = 'M0 0H15V100H0ZM46 0H61V100H46ZM18 0L30.5 27L43 0V30L30.5 57L18 30Z';
  const o = 'M28 0H14L0 14V86L14 100H28V84H16V16H28ZM33 0H47L61 14V86L47 100H33V84H45V16H33Z';
  const r = 'M0 0H16V100H0ZM21 0H47L61 14V44L47 58H21V42H45V16H21ZM27 63H45L61 100H43Z';
  const letters = [m, o, r, r, o].map((d, i) => `<path transform="translate(${i * 74})" d="${d}"/>`).join('');
  return `<svg class="m-wordmark" viewBox="0 0 357 100" role="img" aria-label="${TEXT.title}">${letters}</svg>`;
})();

const REPORT = '<p class="m-note"></p><dl class="m-loot"></dl>';
const button = (action: string, label: string, primary = false) =>
  `<button type="button" data-action="${action}"${primary ? ' class="primary"' : ''}>${label}</button>`;

const controls = `<section class="m-controls"><h3>${TEXT.controls}</h3><dl>${TEXT.controlList
  .map(([name, key]) => `<div><dt>${name}</dt><dd>${key}</dd></div>`)
  .join('')}</dl></section>`;

function row(r: Row): string {
  const label = `<span>${TEXT[r.key]}</span>`;
  if (r.kind === 'range') {
    return `<label>${label}<input type="range" name="${r.key}" min="${r.min}" max="${r.max}" step="${r.step}"><output></output></label>`;
  }
  if (r.kind === 'check') return `<label>${label}<input type="checkbox" name="${r.key}"></label>`;
  const options = Object.entries(r.options).map(([v, name]) => `<option value="${v}">${name}</option>`).join('');
  return `<label>${label}<select name="${r.key}">${options}</select></label>`;
}

const HTML: Record<Exclude<Screen, null> | 'settings', string> = {
  title: `<header>${WORDMARK}<p>${TEXT.subtitle}</p></header>
    <div><p class="m-note"></p><p>${TEXT.briefing}</p></div>
    <nav>${button('play:rio', TEXT.raid, true)}${button('play:sereno', TEXT.oldRaid)}${button('play:laje', TEXT.practice)}${button('settings', TEXT.settings)}</nav>${controls}`,
  deploy: DEPLOY,
  pause: `<header><h2>${TEXT.paused}</h2><p class="m-note"></p></header>
    <nav>${button('resume', TEXT.resume, true)}${button('restart', TEXT.restart)}${button('settings', TEXT.settings)}${button('quit', TEXT.toTitle)}</nav>${controls}`,
  dead: `<header><h2>${TEXT.dead}</h2></header><div>${REPORT}</div><nav>${button('restart', TEXT.again, true)}${button('quit', TEXT.toTitle)}</nav>`,
  expired: `<header><h2>${TEXT.expired}</h2></header><div>${REPORT}</div><nav>${button('restart', TEXT.again, true)}${button('quit', TEXT.toTitle)}</nav>`,
  out: `<header><h2>${TEXT.out}</h2></header><div>${REPORT}</div><nav>${button('restart', TEXT.again, true)}${button('quit', TEXT.toTitle)}</nav>`,
  settings: `<header><h2>${TEXT.settings}</h2></header><form class="m-settings">${ROWS.map(row).join('')}</form>
    <nav>${button('back', TEXT.back, true)}${button('reset', TEXT.reset)}</nav>`,
};

export class Menus {
  private readonly el = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly views = {} as Record<keyof typeof HTML, HTMLElement>;
  private readonly prep: Prep;
  private screen: Screen = null;
  private inSettings = false;

  constructor(root: HTMLElement, private readonly callbacks: MenuCallbacks) {
    this.el.className = 'm-menus';
    this.el.hidden = true;
    this.panel.className = 'm-panel';
    this.panel.setAttribute('role', 'dialog');
    for (const name of Object.keys(HTML) as (keyof typeof HTML)[]) {
      const view = this.panel.appendChild(document.createElement('div'));
      view.className = 'm-view';
      if (name === 'deploy') view.classList.add('m-deploy');
      view.innerHTML = HTML[name];
      this.views[name] = view;
    }
    this.el.appendChild(this.panel);
    root.appendChild(this.el);

    this.el.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest('button')?.dataset.action;
      if (action?.startsWith('play:')) this.callbacks.play(action.slice(5) as MapName);
      else if (action?.startsWith('trade:')) this.callbacks.trade?.(action.slice(6) as GearId | 'sell', this.prep.kit.pack);
      else if (action === 'resume' || action === 'restart' || action === 'quit') this.callbacks[action]();
      else if (action === 'settings') this.openSettings(true);
      else if (action === 'back') this.openSettings(false);
      else if (action === 'reset') resetSettings();
    });
    this.el.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.inSettings) {
        e.stopPropagation();
        this.openSettings(false);
      } else if (e.code === 'Escape' && this.screen === 'deploy') {
        e.stopPropagation();
        this.callbacks.quit();
      }
    });

    this.prep = new Prep(this.views.deploy, (kit) => this.callbacks.deploy?.(kit));

    const form = this.views.settings.querySelector('form')!;
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      const key = input.name as keyof Settings;
      const value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? input.valueAsNumber : input.value;
      setSetting(key, value as never);
    });
    onSettings((s) => {
      for (const r of ROWS) {
        const input = form.elements.namedItem(r.key) as HTMLInputElement;
        if (r.kind === 'check') input.checked = s[r.key];
        else input.value = String(s[r.key]);
        if (r.kind === 'range') input.nextElementSibling!.textContent = r.format(s[r.key]);
      }
    });
  }

  deploy(stash: Stash, rio: boolean, note = '') {
    const open = this.screen === 'deploy';
    this.prep.show(stash, rio, open);
    if (!open) this.show('deploy', { note });
    else this.note(this.views.deploy, note);
  }

  show(screen: Screen, { note = '', items = [] }: Report = {}) {
    this.screen = screen;
    this.inSettings = false;
    this.el.hidden = screen === null;
    if (screen === null) {
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    this.el.dataset.screen = screen;
    this.view(screen);
    this.note(this.views[screen], note);
    this.views[screen].querySelector('.m-loot')?.replaceChildren(...items.map(([name, value]) => {
      const row = document.createElement('div');
      row.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: value }));
      return row;
    }));
  }

  private note(view: HTMLElement, note: string) {
    const line = view.querySelector<HTMLElement>('.m-note')!;
    line.textContent = note;
    line.hidden = !note;
  }

  private openSettings(open: boolean) {
    this.inSettings = open;
    this.view(open ? 'settings' : this.screen!);
    // Coming back, focus returns to the button that opened settings.
    if (!open) this.views[this.screen!].querySelector<HTMLElement>('[data-action="settings"]')?.focus();
  }

  private view(name: keyof typeof HTML) {
    for (const [key, view] of Object.entries(this.views)) view.hidden = key !== name;
    this.panel.setAttribute('aria-label', name === 'title' ? TEXT.title : name === 'pause' ? TEXT.paused : TEXT[name]);
    this.panel.scrollTop = 0;
    this.views[name].querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
  }
}
