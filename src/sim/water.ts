import { clamp, lerp } from '../core/math';
import { WADE } from '../data/sea';
import type { SeaDef } from '../world/mapFormat';

/** How deep somebody whose feet are at this height stands in the sea: 0 dry, 1 as deep as anybody gets. */
export const wading = (sea: SeaDef | undefined, y: number) => (sea ? clamp((sea.y - y) / WADE.deep, 0, 1) : 0);
/** What is left of their speed. */
export const wadePace = (wet: number) => lerp(1, WADE.slow, wet);
export const splashes = (wet: number) => wet * WADE.deep > WADE.splash;
