/** Wading. Metres unless noted. How the water looks is in render/sea.ts. */
export const WADE = {
  /** Feet this far under count as fully wading. Slows down and quietens evenly up to there. */
  deep: 0.9,
  /** Share of the usual speed left at that depth, for everybody. */
  slow: 0.42,
  /** Share of the usual jump height left there. */
  jump: 0.5,
  /** From this share of `deep` on nobody starts a slide, and one that gets there ends. */
  noSlide: 0.3,
  /** From this depth on steps splash, and carry this many times as far. */
  splash: 0.04,
  loud: 1.5,
  /** The water reaches this far inland of the shore line, up the harbour's slipway. Farther in, cellars and the metro are dry however deep they lie. */
  inland: 9,
};
