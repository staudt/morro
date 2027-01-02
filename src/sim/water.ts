import { clamp, lerp } from '../core/math';
import { WADE } from '../data/sea';
import type { SeaDef } from '../world/mapFormat';

/** Is there water at this z, as opposed to ground that merely lies lower than the sea? */
export const atSea = (sea: SeaDef, z: number) => z > sea.shore - WADE.inland;
/** How deep somebody whose feet are here stands in the sea: 0 dry, 1 as deep as anybody gets. */
export const wading = (sea: SeaDef | undefined, { y, z }: { y: number; z: number }) => (sea && atSea(sea, z) ? clamp((sea.y - y) / WADE.deep, 0, 1) : 0);
/** What is left of their speed. */
export const wadePace = (wet: number) => lerp(1, WADE.slow, wet);
export const splashes = (wet: number) => wet * WADE.deep > WADE.splash;
