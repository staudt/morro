export const TACTICAL = {
  /** Width of the north-up minimap in metres. */
  span: 100,
  /** Limit map redraws per second independently of the 120 Hz simulation. */
  hz: 24,
  /** Maximum enlargement relative to the full district. */
  maxZoom: 8,
  /** Metres within which a second world ping removes the first. */
  clearRadius: 1.5,
  /** Aim tolerance around a loose pickup, in metres. */
  itemRadius: 0.26,
  /** Height limits for probing a roof or ground at the selected coordinates. */
  ceiling: 180, floor: -80,
  /** Grid spacing in metres. */
  grid: 50,
};
