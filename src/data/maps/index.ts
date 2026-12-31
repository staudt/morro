import type { MapDef } from '../../world/mapFormat';
import { laje } from './laje';
import { rio } from './rio';
import { sereno } from './sereno';

/** Every map that can be played, by its name. */
export const MAPS = { laje, rio, sereno } satisfies Record<string, MapDef>;
export type MapName = keyof typeof MAPS;

/** Keep each district's sight distances and canopy shade under brighter daylight. */
export function daylight(def: MapDef): MapDef {
  const haze = def.dayFog ?? { ...def.fog, color: '#91acba' };
  const forest = def.forest;
  return {
    ...def,
    sky: 'rio_day',
    ambient: { sky: '#c5e2ff', ground: '#ad9079', intensity: 1.45 },
    sun: { ...def.sun, color: '#fff1ce', intensity: 3.2 },
    fog: haze,
    airs: def.airs?.map(part => ({ ...part, fog: { ...part.fog, color: '#aea99c' } })),
    forest: forest && {
      ...forest,
      air: {
        open: { ...forest.air.open, fog: { ...forest.air.open.fog, color: '#829c90' } },
        deep: { ...forest.air.deep, fog: { ...forest.air.deep.fog, color: '#475f56' } },
      },
    },
  };
}
