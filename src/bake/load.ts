import files from 'virtual:prepared-maps';
import { unpack } from '../core/pack';
import type { MapName } from '../data/maps';
import type { Prepared } from './bake';

/** What was worked out for a map at build time, or null when there is none: the game then does it itself, which only takes longer. */
export async function prepared(name: MapName): Promise<Prepared | null> {
  try {
    const answer = await fetch(import.meta.env.BASE_URL + files[name]);
    if (!answer.ok || !answer.body) throw new Error(`${answer.status}`);
    // Packed by hand, since not every host compresses files of this kind.
    return unpack<Prepared>(await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (e) {
    console.warn(`No prepared data for map ${name}, working it out here:`, e);
    return null;
  }
}
