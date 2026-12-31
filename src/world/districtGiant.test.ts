import { expect, test } from 'vitest';
import { v3 } from '../core/math';
import { SIZES } from '../data/enemies';
import { MAPS } from '../data/maps';
import { compileMap } from './compile';
import { FlowField, NavGrid } from './nav';
import { CollisionWorld } from './trace';

test('every bruiser in the district can walk to the player', () => {
  const map = compileMap(MAPS.sereno);
  const field = new FlowField(new NavGrid(new CollisionWorld(map.solids), SIZES.giant, SIZES.giant.climbs));
  const [start] = map.entities.filter((e) => e.type === 'player_start');
  field.setGoal(v3(...start.at));
  field.finish();
  const bruisers = map.entities.filter((e) => e.type === 'enemy_spawn' && e.enemy === 'bruiser');
  expect(bruisers.length).toBeGreaterThan(0);
  expect(bruisers.filter((e) => field.distance(v3(...e.at)) === Infinity).map((e) => `${e.at}`)).toEqual([]);
}, 20_000);
