import { NAV } from '../data/nav';
import { SIZES } from '../data/enemies';
import { MAPS, type MapName } from '../data/maps';
import { CUTOUT } from '../data/textures';
import { shapeMap, type MapShape, weld } from '../render/mapMesh';
import { compileMap, type CompiledMap } from '../world/compile';
import { NavGrid, type NavData } from '../world/nav';
import { CollisionWorld } from '../world/trace';

/** The slow part of opening a map, worked out before anybody plays it. Everything else is made from the map itself, so it can't go out of date. */
export interface Prepared {
  /** How many solids the map had. A map that has another number has changed since. */
  solids: number;
  man: NavData;
  giant: NavData;
  shape: MapShape;
}

/** What it depends on besides the solids and the code. */
export const SETTINGS = JSON.stringify([NAV, SIZES.giant, [...CUTOUT]]);

export function compileNamed(name: MapName): CompiledMap {
  const map = compileMap(MAPS[name]);
  if (map.errors.length) throw new Error(`Map ${name}: ${map.errors.join('; ')}`);
  return map;
}

export function prepare({ solids }: CompiledMap): Prepared {
  const world = new CollisionWorld(solids);
  return { solids: solids.length, man: new NavGrid(world).data(), giant: new NavGrid(world, SIZES.giant, SIZES.giant.climbs).data(), shape: weld(shapeMap(solids)) };
}
