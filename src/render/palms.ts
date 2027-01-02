import { Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshLambertMaterial, NearestFilter, NearestMipmapLinearFilter, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Texture } from 'three';
import type { Plant } from '../world/scatter';
import type { PlantShapes } from './forest';

/** Turning a leaf's picture this far up keeps its thin ends from vanishing far away. */
const CUT = 0.4;
const UP = new Vector3(0, 1, 0);

/** Side of the squares that plants of one kind are drawn by, metres: what is behind the camera or the mist costs nothing. */
const SQUARE = 110;

/** Palms and hedges planted by hand: the forest's shapes, two draw calls for each kind in a square, lit like everything else in the open. */
export function buildPalms(palms: readonly Plant[], shapes: PlantShapes, load: (name: string) => Texture): Group {
  const group = new Group(), at = new Matrix4(), turn = new Quaternion(), size = new Vector3();
  group.name = 'palms';
  const crisp = (name: string) => {
    const t = load(name);
    t.magFilter = NearestFilter;
    t.minFilter = NearestMipmapLinearFilter;
    t.anisotropy = 8;
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    if (t.image) t.needsUpdate = true;
    return t;
  };
  const squares = new Map<string, Plant[]>(), kinds = new Map<string, Map<string, Plant[]>>();
  for (const p of palms) {
    const key = `${p.shape} ${Math.floor(p.pos.x / SQUARE)} ${Math.floor(p.pos.z / SQUARE)}`;
    let square = squares.get(key);
    if (!square) {
      squares.set(key, (square = []));
      (kinds.get(p.shape) ?? kinds.set(p.shape, new Map()).get(p.shape)!).set(key, square);
    }
    square.push(p);
  }
  const materials = {
    wood: new MeshLambertMaterial({ map: crisp('flora_bark'), color: new Color(1.5, 1.35, 1.15) }),
    leaves: new MeshLambertMaterial({ map: crisp('flora_leaves'), side: DoubleSide, alphaTest: CUT, color: new Color(1.3, 1.3, 1) }),
  };
  for (const [kind, places] of kinds) for (const part of ['wood', 'leaves'] as const) {
    const from = shapes.get(kind)![part];
    if (!from) continue;
    // The exporter counts pictures from the top.
    const geometry = from.clone(), uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    for (const plants of places.values()) {
      const mesh = new InstancedMesh(geometry, materials[part], plants.length);
      plants.forEach((p, i) => mesh.setMatrixAt(i, at.compose(new Vector3(p.pos.x, p.pos.y, p.pos.z), turn.setFromAxisAngle(UP, p.yaw), size.setScalar(p.scale))));
      mesh.receiveShadow = true;
      // Bushes stand in the shade of their own trees: as casters they doubled a hedge's draw calls for nothing anybody saw.
      mesh.castShadow = plants[0].kind !== 'thicket';
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}
