import type { MapDef } from '../../world/mapFormat';
import { laje } from './laje';
import { sereno } from './sereno';

/** Every map that can be played, by its name. */
export const MAPS = { laje, sereno } satisfies Record<string, MapDef>;
export type MapName = keyof typeof MAPS;
