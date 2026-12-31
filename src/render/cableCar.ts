import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, Vector3, type Object3D, type Texture } from 'three';
import { lerp, type Vec3 } from '../core/math';
import { CABIN, cabinBlocks, CABLEWAY as C, PAINTS, WHEEL_AT, wheelBlocks } from '../data/cableway';
import type { Route } from '../world/cableway';
import { compileMap } from '../world/compile';
import type { Block } from '../world/mapFormat';
import type { LampDef } from './lamps';
import { buildMapMeshes } from './mapMesh';

/** Half the thickness of a cable, and metres between two of its joints. */
const THICK = 0.035, JOINT = 2;

/** What of a cabin the view needs to know. */
interface Shown { readonly pos: Vec3; readonly prev: Vec3; readonly at: number }

/** The parts of a cable car that move, and the cables. Stations and pylons are part of the map. */
export class CableCarViews {
  /** One in each cabin. Hand them to the stage along with the map's own. */
  readonly lamps: LampDef[];
  private readonly cabins: Group[];
  private readonly wheels: Group[] = [];
  private readonly at = new Vector3();

  constructor(root: Object3D, private readonly route: Route, loadTexture: (name: string) => Texture) {
    const build = (blocks: Block[]) => buildMapMeshes(compileMap({ blocks, entities: [] }).solids, loadTexture);
    this.cabins = PAINTS.map((paint, i) => build(cabinBlocks(i ? -1 : 1, paint)));
    this.cabins.forEach((g) => { g.rotation.y = route.yaw; });
    route.def.stations.forEach((s, i) => {
      const wheel = build(wheelBlocks()), at = i ? route.length + WHEEL_AT : -WHEEL_AT;
      wheel.position.set(route.x(at), s.at[1] + s.deck + C.hang, route.z(at));
      this.wheels.push(wheel);
    });
    this.lamps = this.cabins.map((): LampDef => ({ type: 'light', at: [0, 0, 0], intensity: 9, radius: 9, color: '#ffd9a0', bare: true, beacon: C.beacon.cabin }));
    const cable = new MeshLambertMaterial({ color: 0x33363c });
    root.add(...this.cabins, ...this.wheels, ...[-1, 1].map((side) => new Mesh(rope(route, side * C.track), cable)));
  }

  /** `alpha`: how far this frame is from the previous sim step to the last one. */
  update(cabins: readonly Shown[], alpha: number, stage: { moveLamp(lamp: LampDef, to: Vector3): void }) {
    cabins.forEach(({ pos, prev }, i) => {
      const { position } = this.cabins[i];
      position.set(lerp(prev.x, pos.x, alpha), lerp(prev.y, pos.y, alpha), lerp(prev.z, pos.z, alpha));
      this.at.copy(position).y += CABIN.lamp;
      stage.moveLamp(this.lamps[i], this.at);
    });
    // They turn as fast as the cable runs off their rims.
    for (const w of this.wheels) w.rotation.y = this.route.yaw + cabins[0].at / C.track;
  }
}

/** A cable from one great wheel to the other. */
function rope(route: Route, side: number): BufferGeometry {
  const from = -WHEEL_AT, n = Math.ceil((route.length + 2 * WHEEL_AT) / JOINT), position: number[] = [], normal: number[] = [], index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const at = from + ((route.length + 2 * WHEEL_AT) * i) / n, x = route.x(at, side), y = route.cable(at), z = route.z(at, side);
    // A square on its edge, which looks round enough this thin.
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const nx = -route.dirZ * a, nz = route.dirX * a;
      position.push(x + nx * THICK, y + b * THICK, z + nz * THICK);
      normal.push(nx, b, nz);
    }
    if (!i) continue;
    for (let k = 0; k < 4; k++) {
      const a = (i - 1) * 4 + k, b = (i - 1) * 4 + ((k + 1) % 4);
      index.push(a, a + 4, b, b, a + 4, b + 4);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}
