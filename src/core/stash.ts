import { LOOT, type LootId } from '../data/loot';

/** What the player has brought home, kept between visits. */
export interface Stash {
  version: 1;
  items: Partial<Record<LootId, number>>;
  /** Raids begun and raids survived. */
  raids: number;
  out: number;
  /** Most brought home from one raid. */
  best: number;
}

const KEY = 'morro.stash';
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Reads a save, dropping whatever this version doesn't know. A later format gets its own case here. */
export function parseStash(text: string | null): Stash {
  const stash: Stash = { version: 1, items: {}, raids: 0, out: 0, best: 0 };
  let raw: Partial<Stash> | null = null;
  try { raw = JSON.parse(text ?? 'null'); } catch { /* damaged: start over */ }
  if (raw?.version !== 1) return stash;
  for (const id of Object.keys(LOOT) as LootId[]) {
    const n = count(raw.items?.[id]);
    if (n) stash.items[id] = n;
  }
  stash.raids = count(raw.raids);
  stash.out = count(raw.out);
  stash.best = count(raw.best);
  return stash;
}

export function stashWorth(stash: Stash) {
  return (Object.entries(stash.items) as [LootId, number][]).reduce((sum, [id, n]) => sum + LOOT[id].value * n, 0);
}

export function bringHome(stash: Stash, items: readonly LootId[]) {
  for (const id of items) stash.items[id] = (stash.items[id] ?? 0) + 1;
  stash.out++;
  stash.best = Math.max(stash.best, items.reduce((sum, id) => sum + LOOT[id].value, 0));
}

export function loadStash(): Stash {
  try { return parseStash(localStorage.getItem(KEY)); } catch { return parseStash(null); }
}
export function saveStash(stash: Stash) {
  try { localStorage.setItem(KEY, JSON.stringify(stash)); } catch { /* private mode */ }
}
