import { BLADE, CLAW, CROWD, ENEMIES, REACTION, SENSES } from '../data/enemies';
import { FOES, HUMAN_GUNS, HUMANS, PROWL, SQUAD } from '../data/humans';
import { HEALTH } from '../data/health';
import { INVENTORY } from '../data/items';
import { MOVEMENT } from '../data/movement';
import { DROPS, PICKUPS } from '../data/pickups';
import { RAID } from '../data/raid';
import { TURRET } from '../data/targets';
import { WEAPONS } from '../data/weapons';

type Tree = Record<string, unknown>;
const ROOTS = {
  movement: MOVEMENT, weapons: WEAPONS, health: HEALTH, enemies: ENEMIES, 'possessed attack': CLAW, 'sprinter attack': BLADE,
  'enemy crowd': CROWD, 'enemy reactions': REACTION, 'enemy senses': SENSES,
  'human guns': HUMAN_GUNS, humans: HUMANS, factions: FOES, scavenger: PROWL, militia: SQUAD, drops: DROPS, pickups: PICKUPS, inventory: INVENTORY, turret: TURRET,
} as unknown as Record<string, Tree>;

/** F2 panel that edits the gameplay numbers live. Copy gives a list of the changes to paste into a message. */
export function installTuning(release: () => void) {
  let panel: HTMLElement | null = null;
  const changed = new Map<string, [number, number]>();

  const build = () => {
    const box = document.createElement('div');
    box.style.cssText = `position:fixed;z-index:50;top:0;right:0;bottom:0;width:340px;overflow:auto;box-sizing:border-box;padding:12px;
      background:#0b0c12f2;color:#d8d2c4;font:12px/1.5 Consolas,monospace;border-left:2px solid #ffb347`;
    const button = (label: string, act: (b: HTMLButtonElement) => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'font:inherit;margin:0 6px 8px 0;padding:3px 10px;background:#ffb347;border:0;cursor:pointer';
      b.onclick = () => act(b);
      box.append(b);
    };
    button('Copy changes', async (b) => {
      const text = [...changed].map(([path, [was, now]]) => `${path}: ${was} -> ${now}`).join('\n') || 'No changes';
      await navigator.clipboard.writeText(text);
      b.textContent = 'Copied';
    });
    button('Close (F2)', toggle);
    const note = document.createElement('div');
    note.textContent = 'Changes apply at once and are lost on reload.';
    box.append(note);
    const clock = document.createElement('label');
    clock.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-top:12px;color:#ffb347';
    const speed = document.createElement('select');
    speed.style.cssText = 'font:inherit;background:#1b1d27;color:#fff;border:1px solid #444;padding:3px';
    for (const n of [1, 5, 15, 30, 60]) {
      const option = document.createElement('option');
      option.value = String(n);
      option.textContent = n === 1 ? '1× normal' : `${n}×`;
      speed.append(option);
    }
    // The clock returns to normal at last call, even while this panel is closed.
    speed.value = String(RAID.debug.speed);
    speed.onchange = () => { RAID.debug.speed = Number(speed.value); };
    clock.append('Raid clock speed', speed);
    box.append(clock);
    const hint = document.createElement('div');
    hint.textContent = 'Changes the raid clock, not combat speed. Returns to 1× at last call.';
    box.append(hint);
    button('Reset clock speed', () => { RAID.debug.speed = 1; speed.value = '1'; });
    for (const [name, tree] of Object.entries(ROOTS)) walk(box, name, tree, name);
    return box;
  };

  const walk = (into: HTMLElement, label: string, tree: Tree, path: string) => {
    const group = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = label;
    title.style.cssText = 'cursor:pointer;color:#ffb347;margin-top:4px';
    group.style.paddingLeft = '8px';
    group.append(title);
    for (const [key, value] of Object.entries(tree)) {
      const at = `${path}.${key}`;
      if (typeof value === 'number' && Number.isFinite(value)) {
        const row = document.createElement('label');
        row.style.cssText = 'display:flex;justify-content:space-between;gap:8px;padding-left:12px';
        const input = document.createElement('input');
        input.type = 'number';
        input.step = 'any';
        input.value = String(value);
        input.style.cssText = 'width:90px;font:inherit;background:#1b1d27;color:#fff;border:1px solid #444';
        const was = changed.get(at)?.[0] ?? value;
        input.oninput = () => {
          const now = input.valueAsNumber;
          if (!Number.isFinite(now)) return;
          tree[key] = now;
          if (now === was) changed.delete(at);
          else changed.set(at, [was, now]);
        };
        row.append(key, input);
        group.append(row);
      } else if (value && typeof value === 'object') walk(group, key, value as Tree, at);
    }
    into.append(group);
  };

  const toggle = () => {
    if (panel) {
      panel.remove();
      panel = null;
      return;
    }
    release();
    panel = build();
    document.body.append(panel);
  };
  addEventListener('keydown', (e) => {
    if (e.code !== 'F2') return;
    e.preventDefault();
    toggle();
  });
}
