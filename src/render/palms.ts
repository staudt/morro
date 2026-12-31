import { Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshLambertMaterial, NearestFilter, NearestMipmapLinearFilter, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Texture } from 'three';
import type { Plant } from '../world/scatter';
import type { PlantShapes } from './forest';

/** Turning a leaf's picture this far up keeps its thin ends from vanishing far away. */
const CUT = 0.4;
const UP = new Vector3(0, 1, 0);

/** Palms planted by hand along streets and beaches: the forest's shape in two draw calls, lit like everything else in the open. */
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
  const shape = shapes.get('palm')!;
  for (const part of ['wood', 'leaves'] as const) {
    const from = shape[part];
    if (!from) continue;
    // The exporter counts pictures from the top.
    const geometry = from.clone(), uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const material = part === 'wood' ? new MeshLambertMaterial({ map: crisp('flora_bark'), color: new Color(1.5, 1.35, 1.15) })
      : new MeshLambertMaterial({ map: crisp('flora_leaves'), side: DoubleSide, alphaTest: CUT, color: new Color(1.3, 1.3, 1) });
    const mesh = new InstancedMesh(geometry, material, palms.length);
    palms.forEach((p, i) => mesh.setMatrixAt(i, at.compose(new Vector3(p.pos.x, p.pos.y, p.pos.z), turn.setFromAxisAngle(UP, p.yaw), size.setScalar(p.scale))));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
