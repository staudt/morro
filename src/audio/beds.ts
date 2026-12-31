import { renderAmbience, renderForest, renderSea } from './synth';

/** Background sounds, by where they are heard. */
const BEDS = { city: renderAmbience, forest: renderForest, sea: renderSea };
export type Bed = keyof typeof BEDS;

// Runs as a worker: the forest takes a third of a second to make, which would freeze the game right at the first trees.
// `under`: only what goes under the recorded part.
addEventListener('message', ({ data: { bed, rate, under } }: MessageEvent<{ bed: Bed; rate: number; under: boolean }>) => {
  const sound = BEDS[bed](rate, under);
  postMessage({ bed, sound }, { transfer: [sound.buffer] });
});
