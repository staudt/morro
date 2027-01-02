import type { GameEvent, WeaponId } from '../core/events';
import { INVENTORY, isAuto, isFind, priceOf, stackOf, typeOf, type ItemId } from '../data/items';
import { LOOT } from '../data/loot';
import { AMMO, AMMO_KINDS, PICKUPS } from '../data/pickups';
import { WEAPONS } from '../data/weapons';
import type { Item, Order, Place } from '../sim/inventory';
import { nameOf, TEXT } from './hud';
import type { BagState } from './hudState';
import { icon } from './icons';

/** Pixels the mouse has to move with the button down before a click becomes a drag. */
const DRAG = 6;
/** Milliseconds of the flight from a container to its counter. */
const FLIGHT = 420;
/** From this worth on a find gets the next colour. */
const TIERS = [0, 100, 250, 450];

/** What the counters beside the backpack count. */
const COUNTERS: readonly ItemId[] = ['cash', ...AMMO_KINDS, 'plate'];

const cells = (at: Place['at'], n: number, first = 0) =>
  Array.from({ length: n }, (_, i) => `<div class="m-cell ${at}" data-at="${at}" data-i="${first + i}"></div>`).join('');

export const OWN_PANEL = `<section class="m-inv-own">
    <h3>${TEXT.inventory.loadout}</h3>
    <div class="m-arms">${cells('gun', INVENTORY.start.guns.length)}${cells('melee', 1, INVENTORY.start.guns.length)}</div>
    <h3><span>${TEXT.bag}</span><b></b></h3>
    <div class="m-inv-pack"><div class="m-cells">${cells('pack', INVENTORY.pack)}</div>
      <div class="m-counters">${COUNTERS.map((id) => `<div data-item="${id}">${icon(id)}<b></b><span></span></div>`).join('')}</div></div>
  </section>`;

const HTML = `
<div class="m-inv-panels">
  <section class="m-inv-box"><h3></h3><div class="m-cells">${cells('box', INVENTORY.box)}</div></section>
  ${OWN_PANEL}
  <p class="m-inv-keys"></p>
</div>
<aside class="m-card" hidden></aside>`;

/** The backpack, and beside it the container being searched. It shows the sim's state and sends orders, nothing else. */
export class Bag {
  private readonly el = document.createElement('div');
  private readonly slots: { el: HTMLElement; place: Place; shown: string; coming: number }[];
  private readonly counters = new Map<ItemId, { el: HTMLElement; shown: string; coming: number }>();
  private readonly card: HTMLElement;
  private state: BagState | null = null;
  private hovered: Place | null = null;
  private cardShown = '';
  private keysShown = '';
  private boxShown = '';
  private drag: { from: Place; x: number; y: number; ghost: HTMLElement | null } | null = null;

  constructor(root: HTMLElement, private readonly order: (o: Order) => void) {
    this.el.className = 'm-inv';
    this.el.hidden = true;
    this.el.innerHTML = HTML;
    root.appendChild(this.el);
    this.card = this.el.querySelector('.m-card')!;
    this.slots = [...this.el.querySelectorAll<HTMLElement>('.m-cell')].map((el) => ({ el, place: placeOf(el)!, shown: '', coming: 0 }));
    for (const el of this.el.querySelectorAll<HTMLElement>('.m-counters > div')) this.counters.set(el.dataset.item as ItemId, { el, shown: '', coming: 0 });

    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('pointerdown', (e) => this.press(e));
    this.el.addEventListener('pointermove', (e) => this.move(e));
    this.el.addEventListener('pointerup', (e) => this.release(e));
    this.el.addEventListener('pointercancel', () => this.endDrag());
  }

  get shown() { return !this.el.hidden; }

  show(on: boolean) {
    this.el.hidden = !on;
    this.hovered = null;
    this.endDrag();
    if (!on) for (const c of [...this.counters.values(), ...this.slots]) c.coming = 0;
  }

  /** Call every frame while it is shown. Only what changed is written. */
  update(s: BagState) {
    this.state = s;
    for (const slot of this.slots) {
      const it = this.itemAt(slot.place);
      // What is still on its way isn't counted yet.
      const n = it ? Math.max(1, it.n - slot.coming) : 0, key = it ? `${it.id} ${n} ${it.mag}` : '';
      const held = slot.place.at === 'gun' || slot.place.at === 'melee' ? slot.place.i === s.held : false;
      if (key === slot.shown && slot.el.classList.contains('held') === held) continue;
      const same = !!it && slot.shown.split(' ')[0] === it.id;
      slot.shown = key;
      slot.el.classList.toggle('held', held);
      slot.el.classList.toggle('full', !!it);
      slot.el.dataset.tier = it ? tierOf(it.id) : '';
      const price = it ? priceOf(it.id) * n : 0;
      slot.el.innerHTML = it ? `${icon(it.id)}${price ? `<span class="m-price">${TEXT.money(price)}</span>` : ''}${n > 1 ? `<b>${n}</b>` : ''}${typeOf(it.id) === 'gun' ? `<b>${it.mag}</b>` : ''}` : '';
      if (it && !same) slot.el.firstElementChild!.animate([{ scale: 1.35, opacity: 0.2 }, { scale: 1, opacity: 1 }], { duration: 160, easing: 'ease-out' });
    }

    for (const [id, c] of this.counters) {
      const [n, max] = this.count(id), now = n - c.coming * (id === 'cash' ? LOOT.cash.value : 1), key = `${now} ${max} ${this.useful(id)}`;
      if (key === c.shown) continue;
      c.shown = key;
      c.el.querySelector('b')!.textContent = id === 'cash' ? TEXT.money(now) : String(now);
      c.el.querySelector('span')!.textContent = max ? `/${max}` : '';
      c.el.classList.toggle('idle', !this.useful(id));
    }

    const title = s.box ? `${s.box.name} ${s.box.items.some((it) => it) ? '' : TEXT.inventory.empty}` : '';
    const head = `${title}|${s.pack.filter((it) => it).length}`;
    if (head !== this.boxShown) {
      this.boxShown = head;
      this.el.querySelector<HTMLElement>('.m-inv-box')!.hidden = !s.box;
      this.el.querySelector('.m-inv-box h3')!.textContent = title;
      this.el.querySelector('.m-inv-own h3 b')!.textContent = `${head.split('|')[1]}/${s.pack.length}`;
    }
    this.describe();
  }

  /** Something left the open container by itself: show it on its way to the counter or the slot, which only then goes up. */
  handle(e: GameEvent) {
    if (e.type !== 'pickup' || e.cell === undefined || !this.shown) return;
    const counter = e.to === undefined ? this.counters.get(e.item) : this.slots.find((o) => o.place.at === 'pack' && o.place.i === e.to), slot = this.slots.find((o) => o.place.at === 'box' && o.place.i === e.cell);
    if (!counter || !slot) return;
    counter.coming += e.amount;
    const from = slot.el.getBoundingClientRect(), to = (e.to === undefined ? counter.el.firstElementChild! : counter.el).getBoundingClientRect();
    const ghost = this.ghost(e.item, from.width);
    const x0 = from.left + from.width / 2, y0 = from.top + from.height / 2, x1 = to.left + to.width / 2, y1 = to.top + to.height / 2;
    const at = (x: number, y: number, scale: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
    const flight = ghost.animate([
      { transform: at(x0, y0, 1), easing: 'ease-out' },
      { transform: at(x0 + (x1 - x0) * 0.25, Math.min(y0, y1) - from.height * 0.35, 1.25), offset: 0.35, easing: 'ease-in' },
      { transform: at(x1, y1, e.to === undefined ? 0.45 : 0.8) },
    ], FLIGHT);
    flight.onfinish = flight.oncancel = () => {
      ghost.remove();
      counter.coming = Math.max(0, counter.coming - e.amount);
      counter.el.animate([{ background: '#ffb347', scale: 1.12 }, { background: 'transparent', scale: 1 }], { duration: 420, easing: 'ease-out' });
    };
  }

  private itemAt({ at, i }: Place): Item | null {
    const s = this.state!;
    return (at === 'pack' ? s.pack : at === 'box' ? s.box?.items : s.arms)?.[i] ?? null;
  }

  /** How many there are, and how many fit. */
  private count(id: ItemId): [n: number, max: number] {
    const s = this.state!;
    if (id === 'cash') return [s.cash * LOOT.cash.value, 0];
    if (id === 'plate') return [s.plates, s.platesMax];
    const gun = AMMO[id as keyof typeof AMMO];
    return [s.ammo(gun), WEAPONS[gun].reserveMax];
  }

  /** Rounds nobody has a gun for are shown faintly. */
  private useful(id: ItemId) {
    const s = this.state!;
    return !(id in AMMO) || [...s.arms, ...s.pack].some((it) => it?.id === AMMO[id as keyof typeof AMMO]);
  }

  private describe() {
    const place = this.drag?.ghost ? null : this.hovered, it = place && this.itemAt(place);
    const key = it ? `${place.at} ${it.id} ${it.mag} ${it.n} ${!!this.state!.box}` : '';
    if (key !== this.cardShown) {
      this.cardShown = key;
      this.card.hidden = !it;
      if (it) {
        // Beside the panels, level with the slot, so it never covers what the mouse is after.
        const panel = this.el.querySelector('.m-inv-own')!.getBoundingClientRect(), cell = this.cell(place)!.getBoundingClientRect();
        this.card.style.translate = `${panel.right + 12}px ${cell.top}px`;
        this.card.innerHTML = `<h4 data-tier="${tierOf(it.id)}">${nameOf(it.id)}</h4>${icon(it.id)}<dl>${facts(it).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
      }
    }
    const keys = it ? this.hints(place!, it) : TEXT.inventory.close;
    if (keys !== this.keysShown) this.el.querySelector('.m-inv-keys')!.textContent = this.keysShown = keys;
  }

  /** What the mouse buttons would do here. */
  private hints({ at }: Place, { id }: Item): string {
    const T = TEXT.inventory, open = !!this.state!.box;
    if (isAuto(id)) return T.enough;
    if (at === 'melee') return T.stays;
    const { arms, pack } = this.state!;
    if (at === 'box' && typeOf(id) === 'gun' && [...arms, ...pack].some((it) => it?.id === id)) return T.unload;
    const click = at === 'box' ? T.take : open ? T.store : at === 'gun' ? T.stow : typeOf(id) === 'medical' ? T.use : typeOf(id) === 'gun' ? T.equip : '';
    return [click, T.move, at === 'box' ? '' : T.drop].filter(Boolean).join('   ');
  }

  // ------------------------------------------------------------------ mouse

  private press(e: PointerEvent) {
    e.preventDefault();
    const from = placeOf(e.target);
    if (!from || !this.state || !this.itemAt(from)) return;
    if (e.button === 2 && !this.drag) this.order({ do: 'drop', from });
    if (e.button === 0) {
      this.drag = { from, x: e.clientX, y: e.clientY, ghost: null };
      this.el.setPointerCapture(e.pointerId);
    }
  }

  private move(e: PointerEvent) {
    this.hovered = placeOf(document.elementFromPoint(e.clientX, e.clientY));
    const d = this.drag;
    if (!d) return;
    const it = this.itemAt(d.from);
    if (!it) return this.endDrag();
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG || isAuto(it.id) || d.from.at === 'melee') return;
      const cell = this.cell(d.from)!;
      d.ghost = this.ghost(it.id, cell.offsetWidth);
      cell.classList.add('lifted');
    }
    d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
    for (const s of this.slots) s.el.classList.toggle('over', !!this.hovered && s.place.at === this.hovered.at && s.place.i === this.hovered.i);
  }

  private release(e: PointerEvent) {
    const d = this.drag;
    if (e.button !== 0 || !d) return;
    this.endDrag();
    if (!d.ghost) return this.order({ do: 'quick', from: d.from });
    const under = document.elementFromPoint(e.clientX, e.clientY), to = placeOf(under);
    if (to) this.order({ do: 'move', from: d.from, to });
    // Let go outside of the panels: throw it away.
    else if (!under?.closest('.m-inv-panels')) this.order({ do: 'drop', from: d.from });
  }

  private endDrag() {
    this.drag?.ghost?.remove();
    this.drag = null;
    for (const s of this.slots) s.el.classList.remove('lifted', 'over');
  }

  private cell(p: Place) { return this.slots.find((s) => s.place.at === p.at && s.place.i === p.i)?.el; }

  private ghost(id: ItemId, width: number) {
    const el = this.el.appendChild(document.createElement('div'));
    el.className = 'm-ghost';
    el.style.width = `${width}px`;
    el.innerHTML = icon(id);
    return el;
  }
}

function placeOf(target: EventTarget | null): Place | null {
  const el = (target as HTMLElement | null)?.closest?.<HTMLElement>('.m-cell');
  return el ? { at: el.dataset.at as Place['at'], i: Number(el.dataset.i) } : null;
}

export const tierOf = (id: ItemId) => (isFind(id) && id !== 'cash' ? String(TIERS.filter((t) => LOOT[id].value >= t).length - 1) : typeOf(id));

export function facts({ id, mag, n }: Pick<Item, 'id' | 'mag' | 'n'>): [string, string][] {
  const T = TEXT.inventory, price = priceOf(id), most = stackOf(id);
  const worth: [string, string][] = price ? [[T.worth, TEXT.money(price * n)], ...(n > 1 ? [[T.each, TEXT.money(price)] as [string, string]] : [])] : [];
  if (id in WEAPONS) {
    const w = WEAPONS[id as WeaponId];
    return [...worth, [T.damage, w.pellets > 1 ? `${w.damage} x ${w.pellets}` : String(w.damage)], ...(w.magSize ? [[T.loaded, `${mag}/${w.magSize}`] as [string, string]] : [])];
  }
  const amount: [string, string][] = isAuto(id) ? [[T.amount, String(n)]] : most > 1 ? [[T.amount, `${n}/${most}`]] : [];
  return [...worth, ...(id === 'medkit' ? [[T.heals, String(PICKUPS.amount.medkit)] as [string, string]] : []), ...amount];
}
