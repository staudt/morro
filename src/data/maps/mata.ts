import type { Block, CableStation, ForestDef, MapEntity } from '../../world/mapFormat';
import { box, crate, find, light, wallEW, wallNS, woodCrate, type Hole } from './kit';

/**
 * The forest above Morro do Sereno, 162 x 153 m, climbing from the hilltop (y 12) to the ridge (y 28). x east, y up, z south.
 *
 *    start (NW)       ridge: radio mast        jeep: way out (NE)
 *        \    deep          |        hunters'     /
 *         \                 |          camp   dirt track
 *          \____ clearing with the giant tree ___/
 *    west   |     deep:       |        deep      \
 *    trail  |  ~~ plane ~~~ stream, W to E ~~~~~~ east trail
 *      chapel     wreck       |                   |
 *         gap W            gap centre           gap E
 *
 * Trails and clearings are moonlit and quiet, but in the open. The forest between them hides and rustles. Only the places
 * worth searching have a warm light.
 */
export const TOP = 12;
/** Ways through the row of houses at the edge of the hilltop, west to east. */
export const GAPS: [number, number][] = [[-23, -16], [8.5, 14], [28.5, 36]];
/** Where the houses' backs end, and where nobody gets any farther. The forest goes on behind that, so its edge never shows. */
const SOUTH = -38, WEST = -72, EAST = 72, NORTH = -182, FLANK = -47;
const X: [number, number] = [-81, 81], Z: [number, number] = [-191, SOUTH];

/** Places with level ground: x, z, radius, height. */
const CHAPEL = [-53, -62, 10.5, 15.5] as const;
const CAMP = [19, -160, 8, 24] as const;
const MAST = [1, -176, 8, 28] as const;
const JEEP = [61, -167, 9, 21.5] as const;
const WRECK = [-22, -95, 6.5, 17] as const;
const GIANT = [2, -112, 9] as const;

const blocks: Block[] = [];
const entities: MapEntity[] = [];
const search = (...at: Parameters<typeof find>) => {
  const f = find(...at);
  blocks.push(f.block);
  entities.push(f.entity);
};
const candle = (x: number, y: number, z: number) =>
  entities.push({ ...light([x, y + 0.2, z], 5, 8, '#ff9a4a', 0.25), fire: 0.22 } as MapEntity);
const foe = (enemy: Extract<MapEntity, { type: 'enemy_spawn' }>['enemy'], x: number, z: number, yaw: number, still = false) =>
  entities.push({ type: 'enemy_spawn', enemy, at: [x, 0.05, z], yaw, onGround: true, ...(still && { still }) });

// The chapel: whitewashed, dark for years, and somebody still lights the candles -----------------------------------------

{
  const [cx, cz, , y] = CHAPEL, x0 = cx - 4.5, x1 = cx + 4.5, z0 = cz - 3, z1 = cz + 3, H = 3.25;
  const out = 'favela_plaster', inner = 'favela_cream';
  const door: Hole[] = [[cz - 1, cz + 1, 0, 2.5]], windows: Hole[] = [[cx - 2.75, cx - 1.75, 1.25, 2.5], [cx + 1, cx + 2, 1.25, 2.5]];
  blocks.push(
    wallNS(z0, z1, x0, y, H, [], out, inner), wallNS(z0, z1, x1 - 0.25, y, H, door, inner, out),
    wallEW(x0 + 0.25, x1 - 0.25, z0, y, H, windows, out, inner), wallEW(x0 + 0.25, x1 - 0.25, z1 - 0.25, y, H, windows, inner, out),
    box(x0 + 0.25, x1 - 0.25, y, y + 0.03, z0 + 0.25, z1 - 0.25, 'favela_patio', { collide: false }),
    box(x0, x1, y + H, y + H + 0.2, z0, z1, { all: 'favela_rafters' }),
    // Two slopes make the roof.
    { shape: 'ramp', at: [cx, y + H + 0.2, (z1 + 0.4 + cz) / 2], size: [9.8, 1.9, 3.4], tex: 'favela_red_cement' },
    { shape: 'ramp', at: [cx, y + H + 0.2, (z0 - 0.4 + cz) / 2], yaw: 180, size: [9.8, 1.9, 3.4], tex: 'favela_red_cement' },
    // Bell gable with a cross, over the door.
    box(x1 - 0.3, x1 + 0.1, y + H, y + H + 3, cz - 1.25, cz - 0.6, out), box(x1 - 0.3, x1 + 0.1, y + H, y + H + 3, cz + 0.6, cz + 1.25, out),
    box(x1 - 0.3, x1 + 0.1, y + H + 3, y + H + 3.5, cz - 1.25, cz + 1.25, out),
    { shape: 'cylinder', at: [x1 - 0.1, y + H + 2.1, cz], size: [0.55, 0.6, 0.55], sides: 8, tex: 'favela_tin' },
    box(x1 - 0.17, x1 - 0.03, y + H + 3.5, y + H + 4.9, cz - 0.07, cz + 0.07, 'favela_boards'),
    box(x1 - 0.17, x1 - 0.03, y + H + 4.3, y + H + 4.44, cz - 0.45, cz + 0.45, 'favela_boards'),
  );
  for (const px of [cx - 1.4, cx + 0.2, cx + 1.8]) {
    for (const pz of [cz - 1.7, cz + 1.7]) blocks.push(box(px - 0.2, px + 0.2, y, y + 0.45, pz - 0.85, pz + 0.85, 'favela_boards'), box(px + 0.15, px + 0.25, y + 0.45, y + 0.9, pz - 0.85, pz + 0.85, 'favela_boards'));
  }
  search('altar', 'e', x0 + 0.25, cz, y);
  search('drawer', 's', z0 + 0.25, cx - 3.5, y);
  candle(x0 + 0.5, y + 1, cz - 0.75);
  candle(x0 + 0.5, y + 1, cz + 0.75);
  candle(x1 + 0.6, y, cz + 1.5);
  // A few graves, older than the hill's first house.
  for (const [gx, gz, turn] of [[-46, -69, 8], [-48.5, -69.6, -5], [-51, -69, 12], [-44.6, -66.4, -14]] as const) {
    blocks.push({ shape: 'box', at: [gx, y - 0.1, gz], yaw: turn, size: [0.7, 0.25, 0.3], tex: 'mata_rock' }, { shape: 'box', at: [gx, y, gz], yaw: turn, size: [0.1, 1.1, 0.1], tex: 'favela_boards' },
      { shape: 'box', at: [gx, y + 0.7, gz], yaw: turn, size: [0.55, 0.1, 0.1], tex: 'favela_boards' });
  }
  entities.push({ type: 'pickup', item: 'medkit', at: [cx + 3.6, y, cz - 2.2] });
}

// The hunters' camp: a fire, a shelter and what they brought home --------------------------------------------------------

{
  const [cx, cz, , y] = CAMP;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    blocks.push({ shape: 'box', at: [cx + Math.cos(a) * 0.62, y, cz + Math.sin(a) * 0.62], yaw: (-a * 180) / Math.PI, size: [0.25, 0.3, 0.32], tex: 'mata_rock', texScale: 1 });
  }
  blocks.push(
    { shape: 'box', at: [cx, y, cz], yaw: 25, size: [0.8, 0.12, 0.14], tex: 'favela_boards', texScale: 1 },
    { shape: 'box', at: [cx, y + 0.1, cz], yaw: 110, size: [0.75, 0.12, 0.14], tex: 'favela_boards', texScale: 1 },
    { shape: 'box', at: [cx - 2, y, cz + 0.8], yaw: 70, size: [1.8, 0.4, 0.4], tex: 'flora_bark' },
    { shape: 'box', at: [cx + 1, y, cz + 2.1], yaw: 155, size: [1.6, 0.4, 0.4], tex: 'flora_bark' },
    { shape: 'prefab', name: 'stall', at: [cx, y, cz - 4] },
    woodCrate(cx + 4.4, y, cz - 2.6, 20), woodCrate(cx + 4.6, y, cz - 1.2, 65, 0.75), crate(cx - 4.4, y, cz - 1.5, 15),
  );
  search('trunk', 'w', cx + 5.25, cz + 1.5, y);
  search('trunk', 's', cz - 5.4, cx - 2.9, y);
  search('locker', 's', cz - 5.4, cx + 2.9, y);
  entities.push({ ...light([cx, y + 0.75, cz], 16, 14, '#ff8a3a', 0.35), fire: 1 } as MapEntity, { type: 'pickup', item: 'shells', at: [cx - 3.4, y, cz + 2.6] });
}

// The radio mast on the ridge. Its red light shows over the trees ----------------------------------------------------------

{
  const [cx, cz, , y] = MAST, tall = 21, half = 0.7, steel = 'favela_tin';
  for (const sx of [-half, half]) for (const sz of [-half, half]) blocks.push(box(cx + sx - 0.07, cx + sx + 0.07, y, y + tall, cz + sz - 0.07, cz + sz + 0.07, steel));
  for (let h = 1.8; h < tall; h += 2.4) {
    for (const s of [-half, half]) {
      blocks.push(box(cx - half, cx + half, y + h, y + h + 0.07, cz + s - 0.035, cz + s + 0.035, steel, { collide: false }), box(cx + s - 0.035, cx + s + 0.035, y + h, y + h + 0.07, cz - half, cz + half, steel, { collide: false }));
    }
  }
  blocks.push(
    box(cx - 0.9, cx + 0.9, y + tall, y + tall + 0.12, cz - 0.9, cz + 0.9, steel), box(cx - 0.05, cx + 0.05, y + tall, y + tall + 2.2, cz - 0.05, cz + 0.05, steel),
    { shape: 'cylinder', at: [cx + 0.85, y + tall - 4, cz], size: [0.3, 1.3, 1.3], sides: 10, tex: 'favela_cream' },
  );
  entities.push({ ...light([cx, y + tall + 2.4, cz], 10, 16, '#ff2a1c', 0.5), bare: true, beacon: 150 } as MapEntity);
  // The hut with the transmitter.
  const x0 = cx + 2.5, x1 = cx + 6.5, z0 = cz - 2, z1 = cz + 2, h = 2.5;
  blocks.push(
    wallNS(z0, z1, x0, y, h, [[cz - 0.9, cz + 0.6, 0, 2.25]], 'favela_block', 'favela_cement'), wallNS(z0, z1, x1 - 0.25, y, h, [], 'favela_cement', 'favela_block'),
    wallEW(x0 + 0.25, x1 - 0.25, z0, y, h, [], 'favela_block', 'favela_cement'), wallEW(x0 + 0.25, x1 - 0.25, z1 - 0.25, y, h, [[cx + 4, cx + 5.25, 1, 2]], 'favela_cement', 'favela_block'),
    box(x0 + 0.25, x1 - 0.25, y, y + 0.03, z0 + 0.25, z1 - 0.25, 'favela_concrete', { collide: false }),
    box(x0 - 0.3, x1 + 0.3, y + h, y + h + 0.15, z0 - 0.3, z1 + 0.3, 'favela_tin'),
  );
  search('locker', 'w', x1 - 0.25, cz - 1, y);
  search('toolbox', 's', z0 + 0.25, cx + 4, y);
  search('safe', 'n', z1 - 0.25, cx + 3.6, y);
  entities.push(light([cx + 4.4, y + 2.2, cz], 5, 8, '#ffcf8a', 0.2), { type: 'pickup', item: 'smg_ammo', at: [x1 - 0.9, y, cz + 1] });
}

// The plane: no trail leads here ------------------------------------------------------------------------------------------

{
  const [cx, cz, , y] = WRECK;
  blocks.push({ shape: 'prefab', name: 'plane', at: [cx, y, cz], yaw: 28 });
  blocks.push(
    // One wing came off on the way down.
    { shape: 'box', at: [cx - 7.4, y - 0.1, cz + 4.6], yaw: 72, size: [4.6, 0.18, 1.5], tex: 'favela_cream' },
  );
  search('cargo', 'e', cx - 3.6, cz + 3.6, y);
  search('cargo', 's', cz + 3.4, cx + 0.6, y);
  search('cargo', 'w', cx + 4.4, cz - 2.6, y);
  entities.push({ ...light([cx + 4.3, y + 0.5, cz + 1.2], 11, 11, '#ff7a30', 0.4), fire: 0.65 } as MapEntity, { type: 'pickup', item: 'plate', at: [cx - 2, y, cz - 3.4] });
}

// The jeep at the end of the dirt track -------------------------------------------------------------------------------------

{
  const [cx, cz, , y] = JEEP;
  blocks.push(
    { shape: 'prefab', name: 'jeep', at: [cx + 1, y, cz - 1.5], yaw: 25 },
    crate(cx + 4.6, y, cz + 2.6, 25), woodCrate(cx + 4.4, y, cz + 1.2, 5, 0.75),
    // The track goes on, but not for a car.
    { shape: 'box', at: [cx + 5.5, y, cz - 8.5], yaw: 30, size: [6.5, 0.8, 0.8], tex: 'flora_bark' },
  );
  search('toolbox', 'n', cz + 4, cx + 2.6, y);
  entities.push(
    // The one headlight that works looks down the track.
    { ...light([cx - 0.8, y + 0.8, cz + 0.05], 14, 15, '#ffe2b0', 0.08), bare: true } as MapEntity,
    { type: 'extraction', at: [cx, y, cz], size: [9, 4, 9], name: 'Jeep' },
  );
}

// Where the hilltop ends and the forest begins ------------------------------------------------------------------------------

for (const [a, b] of GAPS) {
  // Posts of a gate nobody closes any more.
  for (const x of [a + 0.5, b - 0.5]) blocks.push(box(x - 0.125, x + 0.125, TOP, TOP + 1.75, SOUTH - 0.5, SOUTH - 0.25, 'favela_boards'));
}

// Nobody gets out of the forest: solid air from here to its edge, which also keeps enemies from walking there.
for (const b of [
  box(X[0] - 3, WEST, -5, 80, Z[0] - 3, SOUTH, ''), box(EAST, X[1] + 3, -5, 80, Z[0] - 3, SOUTH, ''), box(WEST, EAST, -5, 80, Z[0] - 3, NORTH, ''),
  box(WEST, -36, -5, 80, FLANK, SOUTH, ''), box(36, EAST, -5, 80, FLANK, SOUTH, ''),
]) blocks.push({ ...b, blocksShots: false, surface: 'dirt', note: 'edge of the forest' });

// Who walks here now: few, and alone or in pairs ------------------------------------------------------------------------------

foe('possessed', -22, -134, 60);
foe('possessed', -24.5, -132.5, 80);
foe('sprinter', 8, -68, 180);
foe('scavenger', 7, -108, 200);
foe('possessed', -45, -60, 250);
foe('possessed', -54.5, -62, 270, true);
foe('sprinter', -57, -104, 200);
foe('possessed', -19, -90, 180);
foe('electrician', -26, -99, 60);
foe('bruiser', 17, -155, 180);
foe('possessed', 22, -163, 20);
foe('electrician', -2, -171, 160);
foe('scavenger', 44, -96, 150);
// The Militia guards the jeep.
foe('militia', 57, -163, 130);
foe('militia', 55, -161.5, 130);
foe('militia', 55.5, -165, 130);

entities.push({ type: 'player_start', at: [-63, 0.05, -172], yaw: -130, onGround: true });

export const forest: ForestDef = {
  seed: 11,
  x: X,
  z: Z,
  cell: 3,
  heights: [
    [-75, -50, 17], [-50, -52, 15], [-20, -50, 13.2], [11, -52, 13], [35, -50, 13.2], [70, -52, 15],
    [-75, -78, 14.6], [-45, -80, 14], [-15, -78, 13.6], [10, -78, 13.2], [45, -80, 12.6], [75, -78, 12],
    [-70, -100, 18], [-48, -98, 17], [-22, -95, 17], [4, -96, 16], [30, -98, 16.5], [66, -100, 16],
    [2, -112, 18.5], [-24, -133, 21], [-50, -128, 20.5], [-72, -132, 22], [32, -126, 19.5], [66, -130, 19],
    [-63, -172, 24.5], [-40, -160, 23.5], [-14, -154, 24], [1, -176, 28], [19, -160, 24], [44, -148, 21], [61, -167, 21.5], [36, -178, 25], [-30, -180, 26],
  ],
  hills: 1.3,
  trails: [
    // From the start to the clearing, over the stream and down to the middle gap.
    { points: [[-63, -172], [-52, -160], [-44, -144], [-24, -134], [-10, -122], [-3.5, -112], [6, -99], [5, -86], [9, -73], [15, -58], [11.25, -47], [11.25, -37]], width: 3.8 },
    // The dirt track to the jeep.
    { points: [[4, -106], [18, -116], [32, -127], [45, -146], [52, -158], [61, -167], [68, -178]], width: 4.6 },
    // Western trail: gap, chapel, stream, and up to the main one.
    { points: [[-19.5, -37], [-20, -46], [-30, -55], [-44, -60], [-56, -72], [-58, -84], [-52, -102], [-50, -122], [-44, -144]], width: 2.8 },
    // Eastern trail.
    { points: [[32.25, -37], [32.5, -47], [42, -60], [52, -78], [46, -96], [30, -106], [16, -108], [4, -106]], width: 3 },
    // Narrow ones to the hunters' camp and the mast.
    { points: [[45, -146], [32, -152], [22, -157]], width: 1.7 },
    { points: [[-24, -134], [-16, -150], [-8, -166], [-1, -174]], width: 1.7 },
  ],
  clearings: [[...GIANT], [...CHAPEL], [...CAMP], [...MAST], [...JEEP], [...WRECK], [-63, -172, 4]],
  placed: [{ kind: 'giant', at: [3, -114], scale: 1.3, yaw: 40 }],
  stream: { points: [[-83, -74], [-70, -79], [-58, -78], [-42, -84], [-28, -78], [-12, -80], [4, -77], [18, -81], [34, -76], [50, -82], [66, -77], [83, -80]], width: 3.6, depth: 1.2 },
  rim: { sides: 'nesw', height: 5, width: 10 },
  join: { x: [-46, 46], y: TOP, depth: 11 },
  air: {
    open: { fog: { color: '#2f3f49', near: 4, far: 78 }, ambient: 3.2 },
    deep: { fog: { color: '#26343a', near: 1, far: 46 }, ambient: 3 },
  },
};

/** The upper end of the cable car, beside the main trail, a little west of the giant tree. It gets a clearing of its own. The lower one is in centro.ts. */
export const forestStation: CableStation = { at: [-15, 20, -123.5], deck: 3 };

export { blocks as forestBlocks, entities as forestEntities };
