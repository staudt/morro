/** Navigation tuning: what an enemy body can walk, drop and climb, and how much work path fields do per step. Metres. */
export const NAV = {
  /** Distance between grid points. A gap must be at least this much wider than the body to be sure of getting one. */
  cell: 0.5,

  /** The body that has to fit everywhere on the grid. Enemies wider or taller than this would get stuck. */
  body: {
    halfWidth: 0.3,
    height: 1.8,
    /** Highest ledge walked over. */
    step: 0.45,
    /** Steepest walkable slope in degrees. */
    maxSlope: 46,
  },

  drop: {
    /** Highest edge they walk off. */
    max: 4.5,
    /** Metres of detour they accept rather than dropping. */
    cost: 2,
  },
  climb: {
    /** Highest ledge they climb. */
    max: 2.1,
    /** Metres of detour they accept rather than climbing. */
    cost: 3,
  },
  /** Farthest a drop or climb may land, in cells. */
  jumpSpan: 3,

  /** How forgiving the search for the node under a body is. */
  search: {
    /** Farthest above a floor a body still belongs to it. Covers jumps and perches enemies can't reach, like a van's roof. */
    fall: 3,
    /** Farthest sideways, in cells. */
    reach: 4,
    /** Candidates checked for walls in between before settling for the nearest. */
    tries: 12,
  },

  /** How many nodes ahead a path is straightened. Longer cuts open floors at better angles and costs more. */
  lookahead: 24,

  field: {
    /** Nodes settled per update. Sereno with its forest and downtown has about 155,000, so this rebuilds it in 0.25 s of sim time. */
    nodesPerUpdate: 5200,
    /** Distances are whole multiples of 1/this metres, which allows a queue without sorting. */
    unitsPerMetre: 64,
  },

  points: {
    /** Fields kept for goals other than the player. */
    count: 12,
    /** A field asked for within this many seconds is in use and won't be recycled. */
    hold: 0.25,
    /** While a new field is being built, a finished one with its goal this close stands in. Keeps moving goals smooth. */
    standIn: 2,
  },
  /** The same for goals close by. Ways longer than `reach` count as none, so a field takes a few steps whatever the size of the map. */
  near: { count: 6, reach: 45 },
};
