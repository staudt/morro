/**
 * What the game may cost on the owner's PC (RTX 2070 Super). A mid-range one is taken to be about half as fast, so these leave it room
 * for 60 frames a second. `npm run bench` and `__morro.bench()` compare against them. Change them on purpose, not to get a
 * new feature through.
 */
export const BUDGETS = {
  /** Milliseconds one sim step may take with as many enemies as the final map will hold. There are two steps in a frame at 60 fps. */
  step: { enemies: 340, avg: 2, p99: 4 },
  /** Milliseconds to open the map without drawing it. Now over budget: see "Left alone for now" in docs/ARCHITECTURE.md. */
  open: 1000,
  /** A frame at 1600 x 900 on high, waiting for the graphics card included. */
  frame: { ms: 8, calls: 700 },
  /** Frames longer than this many milliseconds are felt as a hitch. */
  hitch: 25,
};
