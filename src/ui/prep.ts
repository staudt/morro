import { BONUS, KIT_LIMIT, PRICES, saleValue, type GearId, type Loadout, type Stash } from '../core/stash';
import { ITEM_IDS, isFind, isGun, priceOf, type ItemId } from '../data/items';
import { AMMO } from '../data/pickups';
import { WEAPONS } from '../data/weapons';
import { OWN_PANEL, facts, tierOf } from './bag';
import { nameOf, TEXT } from './hud';
import { icon } from './icons';
import { Packing } from './packing';

const tabs = { all: 'All', guns: 'Weapons', supplies: 'Supplies', finds: 'Finds', trader: 'Trader' };
type Tab = keyof typeof tabs;
const fixed = (id: ItemId) => id === 'revolver' || id === 'machete';
const key = (el: HTMLElement) => el.dataset.slot ?? 'stored-' + el.dataset.stored;
const tile = (el: EventTarget | null) => (el as Element | null)?.closest<HTMLElement>('[data-stored], [data-slot]');

export const DEPLOY = `
<header><div><small>PREPARE RAID</small><h2>Stash / Loadout</h2></div>
<div class="prep-wallet">TRADER CREDIT <b></b></div></header>
<div class="prep-grid">
  <section class="prep-store">
    <div class="prep-tabs">${Object.entries(tabs).map(([id, label]) => `<button data-tab="${id}">${label}</button>`).join('')}</div>
    <div data-stash></div>
  </section>
  <aside class="prep-info"></aside>
  <div class="prep-own">${OWN_PANEL}
    <label class="prep-contract"><input type="checkbox" name="contract"><span>Bank radio log <b>+${TEXT.money(BONUS)}</b>
    <small>Search a bank vault box after sunset and extract.</small></span></label>
  </div>
</div>
<footer><button data-action="quit">Back</button>
<div><p class="m-note" role="status" hidden></p><span>Click to transfer one · Drag to move a stack · Gear is at risk on deployment</span></div>
<button class="primary" data-action="deploy">Deploy →</button></footer>`;

export class Prep {
  private draft!: Packing;
  private tab: Tab = 'all';
  private drag?: { from: string; id: ItemId; x: number; y: number; ghost?: HTMLElement };
  private readonly store: HTMLElement;
  private readonly contract: HTMLInputElement;
  private readonly slots: HTMLElement[];
  get kit() { return this.draft.kit; }

  constructor(private readonly root: HTMLElement, deploy: (kit: Loadout) => void) {
    this.store = root.querySelector('[data-stash]')!;
    this.contract = root.querySelector('input')!;
    this.slots = [...root.querySelectorAll<HTMLElement>('.m-cell, [data-item=plate]')];
    for (const el of this.slots) {
      el.dataset.slot = el.dataset.item ?? (el.dataset.at === 'pack' ? 'pack-' + el.dataset.i :
        ['primary', 'secondary', 'melee'][Number(el.dataset.i)]);
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
    }
    root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      if (b?.dataset.tab) {
        this.tab = b.dataset.tab as Tab;
        this.store.scrollTop = 0;
        this.render();
      }
      if (b?.dataset.action === 'deploy') deploy({ ...this.kit, contract: this.contract.checked });
    });
    root.addEventListener('keydown', (e) => {
      const el = tile(e.target);
      if (el && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        if (!e.repeat) this.move(key(el));
      }
    });
    for (const event of ['pointerover', 'focusin']) root.addEventListener(event, (e) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-id]');
      if (el?.dataset.id && !this.drag) this.describe(el.dataset.id as ItemId);
    });
    const leave = (e: PointerEvent | FocusEvent) => {
      const el = (e.target as Element).closest('[data-id]');
      if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) this.describe();
    };
    root.addEventListener('pointerout', leave);
    root.addEventListener('focusout', leave);
    root.addEventListener('pointerdown', (e) => {
      const el = tile(e.target);
      if (!el?.dataset.id || e.button !== 0) return;
      const id = el.dataset.id as ItemId;
      if (id === 'machete' || id === 'cash') return;
      root.setPointerCapture(e.pointerId);
      this.drag = { from: key(el), id, x: e.clientX, y: e.clientY };
    });
    root.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d) return;
      if (!d.ghost) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.ghost = root.appendChild(document.createElement('div'));
        d.ghost.className = 'm-ghost';
        d.ghost.innerHTML = icon(d.id);
      }
      d.ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px) translate(-50%,-50%)`;
      const over = document.elementFromPoint(e.clientX, e.clientY);
      root.querySelector('.over')?.classList.remove('over');
      (over?.closest('[data-slot]') ?? over?.closest('[data-stash]'))?.classList.add('over');
    });
    root.addEventListener('pointerup', (e) => {
      const d = this.drag;
      if (!d) return;
      const over = document.elementFromPoint(e.clientX, e.clientY);
      const to = tile(over)?.dataset.slot ?? (over?.closest('[data-stash]') ? 'stash' : undefined);
      this.cancel();
      if (!d.ghost || to) this.move(d.from, d.ghost ? to : undefined);
    });
    root.addEventListener('lostpointercapture', () => this.cancel());
  }

  private cancel() {
    this.drag?.ghost?.remove();
    this.root.querySelector('.over')?.classList.remove('over');
    this.drag = undefined;
  }

  show(stash: Stash, rio: boolean, refresh: boolean) {
    this.cancel();
    if (!refresh) {
      this.draft = new Packing(stash);
      this.tab = 'all';
      this.contract.checked = false;
      this.store.scrollTop = 0;
    }
    this.contract.closest('label')!.hidden = !rio;
    this.render();
  }

  private move(from: string, to?: string) {
    const id = this.draft.item(from)?.id;
    if (!id) return;
    const moved = this.draft.move(from, to);
    const note = this.root.querySelector<HTMLElement>('.m-note')!;
    note.hidden = moved;
    if (moved) this.render();
    else note.textContent = fixed(id) ? 'Issued gear stays with you' : 'Choose a compatible slot with room';
  }

  private describe(id?: ItemId) {
    const panel = this.root.querySelector('.prep-info')!;
    if (!id) return panel.replaceChildren();
    const mag = isGun(id) ? WEAPONS[id].magSize : 0;
    const hint = fixed(id) ? 'Issued every raid' : id === 'cash' ? 'Sell at the trader for credit' :
      id === 'plate' ? 'Goes to spare armour' : isGun(id) ? 'Equip or carry in your pack' : 'Carried in your backpack';
    panel.innerHTML = `
      <small>${fixed(id) ? 'ISSUED' : this.draft.available(id) + ' IN STASH'}</small>
      <h3>${nameOf(id)}</h3>${icon(id)}
      <dl>${facts({ id, n: 1, mag }).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <p>${hint}</p>`;
  }

  private render() {
    const { root, draft, tab, store, kit } = this, { stash } = draft;
    root.querySelector('.prep-wallet b')!.textContent = TEXT.money(stash.credit);
    for (const b of root.querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    const available = ITEM_IDS.filter((id) => (id in PRICES || isFind(id)) && draft.available(id) > 0 &&
      (tab === 'all' || (tab === 'guns' && isGun(id)) || (tab === 'finds' && isFind(id)) ||
        (tab === 'supplies' && (id === 'plate' || id === 'medkit'))));
    if (tab === 'trader') {
      const sale = saleValue(stash, kit.pack);
      store.innerHTML = (Object.keys(PRICES) as GearId[]).map((id) => `
        <button class="prep-buy" data-action="trade:${id}" data-id="${id}" ${stash.credit < PRICES[id] ? 'disabled' : ''}>
        ${icon(id)}${nameOf(id)} <b>${TEXT.money(PRICES[id])}</b></button>`).join('') +
        `<button class="prep-buy" data-action="trade:sell" ${sale ? '' : 'disabled'}>Sell unpacked common finds <b>+${TEXT.money(sale)}</b></button>`;
    } else {
      store.innerHTML = available.length ? available.map((id) => `
        <div role="button" tabindex="0" class="m-cell full ${isGun(id) ? 'gun' : ''}" data-stored="${id}" data-id="${id}"
        aria-label="${nameOf(id)} ×${draft.available(id)}" data-tier="${tierOf(id)}">
        ${icon(id)}<span class="m-price">${nameOf(id)}</span><b>${draft.available(id)}</b></div>`).join('') :
        `<div class="prep-empty">${icon('revolver')}<h3>${tab === 'all' ? 'Your stash is empty' : 'Nothing in this category'}</h3>
        <p>Bring gear home by extracting alive. Your revolver, machete and worn armour are free every raid.</p><button data-tab="trader">Visit trader</button></div>`;
    }
    for (const el of this.slots) {
      const slot = el.dataset.slot!, it = draft.item(slot);
      el.dataset.id = it?.id ?? '';
      el.setAttribute('aria-label', it ? nameOf(it.id) + ' ×' + it.n : 'Empty ' + slot);
      if (slot === 'plate') continue;
      el.classList.toggle('full', !!it);
      el.classList.toggle('held', slot === 'primary');
      el.dataset.tier = it ? tierOf(it.id) : '';
      const price = it && !fixed(it.id) ? priceOf(it.id) * it.n : 0;
      const count = it && isGun(it.id) ? WEAPONS[it.id].magSize : it && it.n > 1 ? it.n : '';
      el.innerHTML = it ? `${icon(it.id)}<span class="m-price">${price ? TEXT.money(price) : 'ISSUED'}</span><b>${count}</b>` :
        slot === 'secondary' ? '<small>+ WEAPON</small>' : '';
    }
    root.querySelector('.m-inv-own h3 b')!.textContent = kit.pack.filter(Boolean).length + '/' + kit.pack.length;
    for (const el of root.querySelectorAll<HTMLElement>('[data-item]')) {
      const id = el.dataset.item!, gun = AMMO[id as keyof typeof AMMO];
      const armed = gun && (gun === kit.gun || gun === 'revolver');
      el.classList.toggle('idle', !!gun && !armed);
      el.querySelector('b')!.textContent = id === 'plate' ? String(kit.plates) : armed ? String(WEAPONS[gun].reserveStart) : '0';
      el.querySelector('span')!.textContent = id === 'plate' ? '/' + KIT_LIMIT.plates : gun ? '/' + WEAPONS[gun].reserveMax : '';
    }
    this.describe();
  }
}
