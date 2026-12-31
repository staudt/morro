import { renderAmbience, renderForest, renderSea } from './synth';

/** Background sounds, by where they are heard. */
const BEDS = { city: renderAmbience, forest: renderForest, sea: renderSea };
export type Bed = keyof typeof BEDS;

// Runs as a worker: the forest takes a third of a second to make, which would freeze the game right at the first trees.
addEventListener('message', ({ data: { bed, rate } }: MessageEvent<{ bed: Bed; rate: number }>) => {
  const sound = BEDS[bed](rate);
  postMessage({ bed, sound }, { transfer: [sound.buffer] });
});
