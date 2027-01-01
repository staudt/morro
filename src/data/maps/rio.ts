import type { MapDef } from '../../world/mapFormat';
import { bairroAir, bairroBlocks, bairroEntities } from './bairro';
import { gardenPalms, jardinsBlocks, jardinsEntities } from './jardins';
import { prefabs } from './kit';
import { palms, praiaBlocks, praiaDayFog, praiaEntities, praiaFog, sea } from './praia';

/** The large map, growing north from the beach. Its plan is in docs/MAP.md, and it replaces `sereno` once it holds as much. */
export const rio: MapDef = {
  version: 1,
  name: 'rio',
  sky: 'rio_night',
  ambient: { sky: '#7f8ba6', ground: '#463d36', intensity: 0.85 },
  // Where the panorama has its sun and moon: south-east, over the water.
  sun: { color: '#a9bbdc', intensity: 1.75, dir: [-0.6, -0.62, -0.38] },
  fog: praiaFog,
  dayFog: praiaDayFog,
  airs: [bairroAir],
  prefabs,
  sea,
  palms: [...palms, ...gardenPalms],
  blocks: [...praiaBlocks, ...jardinsBlocks, ...bairroBlocks],
  entities: [...praiaEntities, ...jardinsEntities, ...bairroEntities],
};
