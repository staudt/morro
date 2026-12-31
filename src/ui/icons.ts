import { ICONS, ITEM_IDS, typeOf, type ItemId } from '../data/items';

const rows = Math.ceil(ITEM_IDS.length / ICONS.columns);

/** `sheet`: address of the picture that holds them all, in the order of ITEM_IDS. */
export function useIcons(sheet: string) {
  const { style } = document.documentElement;
  style.setProperty('--icons', `url(${sheet})`);
  style.setProperty('--icons-size', `${ICONS.columns * 100}% ${rows * 100}%`);
}

/** Weapons are wide, everything else fits a square in the middle of its picture. */
export function icon(id: ItemId): string {
  const i = ITEM_IDS.indexOf(id), x = i % ICONS.columns, y = Math.floor(i / ICONS.columns);
  const wide = typeOf(id) === 'gun' || typeOf(id) === 'melee';
  return `<i class="m-icon${wide ? ' wide' : ''}" style="background-position:${(x / (ICONS.columns - 1)) * 100}% ${(y / (rows - 1)) * 100}%"></i>`;
}
