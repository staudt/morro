import {
  AmbientLight, BoxGeometry, BufferAttribute, Color, CylinderGeometry, DirectionalLight, Mesh, MeshLambertMaterial, OrthographicCamera, Scene, SphereGeometry,
  TorusGeometry, Vector3, WebGLRenderTarget, type BufferGeometry, type Material, type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ICONS, ITEM_IDS, typeOf, type ItemId } from '../data/items';
import type { ModelId } from '../data/weapons';
import type { Viewmodels } from './viewmodel';

/** Colour, and how much it shines by itself so that it is found in the dark. */
type Paint = readonly [color: number, glow: number];
const OLIVE: Paint = [0x5d6b3a, 0.25], DARK: Paint = [0x24261f, 0.1], BRASS: Paint = [0xd9a441, 0.5], RED: Paint = [0xb03224, 0.4], STEEL: Paint = [0x6f8597, 0.3];
const WHITE: Paint = [0xd8d4c6, 0.3], GREEN: Paint = [0x3fae5a, 0.7], SACK: Paint = [0x8a7350, 0.3], GOLD: Paint = [0xffb347, 0.8], BLUE: Paint = [0x58b4e8, 0.7];
const COPPER: Paint = [0xb0643a, 0.5], WOOD: Paint = [0x7a4a28, 0.3], NOTE: Paint = [0x7fb07a, 0.45], GLASS: Paint = [0x8fd0ff, 0.6], PAPER: Paint = [0xe6dcc0, 0.35];

type Part = readonly [BufferGeometry, Paint, x: number, y: number, z: number];
const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
const can = (r: number, h: number, sides = 8, top = r) => new CylinderGeometry(top, r, h, sides);
/** Lying along z. */
const rod = (r: number, l: number) => can(r, l, 6).rotateX(Math.PI / 2);
const ring = (r: number, thick: number) => new TorusGeometry(r, thick, 4, 12);
const ball = (r: number) => new SphereGeometry(r, 7, 5);
const side = (g: BufferGeometry) => g.rotateX(Math.PI / 2);

/** A few boxes each, larger than life. The bright part tells them apart at a distance. Weapons and plates use their real models. */
const PARTS = (): Record<Exclude<ItemId, ModelId>, Part[]> => ({
  pistol_ammo: [
    [box(0.28, 0.1, 0.2), SACK, 0, -0.05, 0], [box(0.285, 0.03, 0.205), RED, 0, -0.04, 0],
    ...[-0.08, 0, 0.08].flatMap((x) => [-0.045, 0.045].map((z): Part => [can(0.026, 0.1, 6), BRASS, x, 0.04, z])),
  ],
  smg_ammo: [
    [box(0.34, 0.2, 0.2), OLIVE, 0, 0, 0], [box(0.36, 0.05, 0.22), DARK, 0, 0.11, 0], [box(0.35, 0.05, 0.21), BRASS, 0, 0, 0],
  ],
  shells: [
    [box(0.26, 0.12, 0.2), RED, 0, -0.03, 0],
    ...[-0.08, 0, 0.08].flatMap((x) => [-0.045, 0.045].map((z): Part => [can(0.035, 0.14, 6), x === 0 ? BRASS : RED, x, 0.07, z])),
  ],
  // A stripper clip: five rounds side by side in a steel strip.
  rifle_ammo: [
    [box(0.34, 0.07, 0.06), STEEL, 0, -0.1, 0],
    ...[-0.12, -0.06, 0, 0.06, 0.12].flatMap((x): Part[] => [[can(0.026, 0.2, 6, 0.024), BRASS, x, 0.02, 0], [can(0.02, 0.09, 6, 0.005), COPPER, x, 0.16, 0]]),
  ],
  medkit: [
    [box(0.36, 0.24, 0.16), WHITE, 0, 0, 0], [box(0.16, 0.05, 0.17), GREEN, 0, 0, 0], [box(0.05, 0.16, 0.17), GREEN, 0, 0, 0],
    [box(0.12, 0.04, 0.05), DARK, 0, 0.14, 0],
  ],
  coffee: [[box(0.2, 0.3, 0.12), WOOD, 0, 0, 0], [box(0.21, 0.1, 0.125), RED, 0, 0, 0], [box(0.2, 0.03, 0.05), DARK, 0, 0.16, 0]],
  canned_food: [[can(0.12, 0.24), STEEL, 0, 0, 0], [can(0.123, 0.15), RED, 0, 0, 0], [can(0.125, 0.03), GOLD, 0, 0.02, 0]],
  batteries: [-0.1, 0, 0.1].flatMap((x): Part[] => [[can(0.045, 0.16), DARK, x, -0.03, 0], [can(0.045, 0.06), COPPER, x, 0.08, 0], [can(0.018, 0.03), STEEL, x, 0.125, 0]]),
  copper_wire: [[ring(0.14, 0.035), COPPER, 0, 0, -0.03], [ring(0.13, 0.035), COPPER, 0, 0, 0.03], [box(0.05, 0.1, 0.13), DARK, 0, 0.14, 0]],
  tools: [[box(0.36, 0.16, 0.18), RED, 0, -0.04, 0], [box(0.37, 0.03, 0.19), DARK, 0, 0.04, 0], [box(0.2, 0.03, 0.03), STEEL, 0, 0.13, 0], [box(0.03, 0.08, 0.03), STEEL, -0.09, 0.09, 0], [box(0.03, 0.08, 0.03), STEEL, 0.09, 0.09, 0]],
  medicine: [[can(0.09, 0.2), COPPER, 0, -0.03, 0], [can(0.093, 0.1), WHITE, 0, -0.03, 0], [can(0.1, 0.06), WHITE, 0, 0.1, 0], [box(0.07, 0.02, 0.19), GREEN, 0, -0.03, 0]],
  phone: [[box(0.17, 0.32, 0.03), DARK, 0, 0, 0], [box(0.15, 0.26, 0.036), BLUE, 0, 0.01, 0]],
  radio: [[box(0.16, 0.28, 0.09), OLIVE, 0, -0.04, 0], [can(0.012, 0.24, 5), DARK, 0.05, 0.2, 0], [box(0.1, 0.06, 0.1), GLASS, 0, 0.03, 0], [box(0.1, 0.09, 0.1), DARK, 0, -0.08, 0]],
  camera: [[box(0.3, 0.2, 0.12), DARK, 0, 0, 0], [side(can(0.08, 0.14)), STEEL, 0, 0, 0.1], [side(can(0.055, 0.02)), GLASS, 0, 0, 0.175], [box(0.1, 0.05, 0.08), STEEL, 0, 0.12, 0]],
  cash: [[rod(0.085, 0.3), NOTE, 0, 0, 0], [rod(0.088, 0.05), GOLD, 0, 0, 0], [rod(0.04, 0.302), PAPER, 0, 0, 0]],
  gold_chain: [[ring(0.14, 0.022), GOLD, 0, 0.03, 0], [box(0.03, 0.12, 0.03), GOLD, 0, -0.17, 0], [box(0.09, 0.03, 0.03), GOLD, 0, -0.15, 0]],
  watch: [[side(can(0.09, 0.05)), GOLD, 0, 0, 0], [side(can(0.07, 0.056)), WHITE, 0, 0, 0], [box(0.08, 0.14, 0.02), WOOD, 0, 0.14, 0], [box(0.08, 0.14, 0.02), WOOD, 0, -0.14, 0], [box(0.01, 0.06, 0.06), DARK, 0, 0.02, 0]],
  laptop: [[box(0.38, 0.025, 0.26), STEEL, 0, -0.11, 0.04], [box(0.38, 0.25, 0.02), STEEL, 0, 0.02, -0.1], [box(0.34, 0.2, 0.024), BLUE, 0, 0.02, -0.098], [box(0.32, 0.01, 0.14), DARK, 0, -0.095, 0.03]],
  saint: [[can(0.1, 0.06), DARK, 0, -0.18, 0], [can(0.1, 0.26, 7, 0.05), WOOD, 0, -0.02, 0], [can(0.075, 0.2, 7, 0.055), BLUE, 0, 0.02, -0.03], [ball(0.055), SACK, 0, 0.15, 0], [ring(0.08, 0.01), GOLD, 0, 0.17, -0.02]],
  pelt: [[box(0.36, 0.05, 0.3), GOLD, 0, 0, 0], [box(0.3, 0.05, 0.26), SACK, 0, 0.04, 0], ...[[-0.1, -0.06], [0.02, 0.05], [0.1, -0.05], [-0.04, 0.09]].map(([x, z]): Part => [box(0.05, 0.052, 0.05), DARK, x, 0.042, z])],
  police_file: [[box(0.26, 0.34, 0.04), SACK, 0, 0, 0], [box(0.23, 0.31, 0.045), PAPER, 0.02, 0.01, 0], [box(0.24, 0.3, 0.05), SACK, -0.01, -0.02, 0], [box(0.14, 0.05, 0.054), RED, 0, 0.04, 0]],
  gold_nugget: [[ball(0.12).scale(1.2, 0.8, 1), GOLD, 0, 0, 0], [ball(0.08), BRASS, 0.09, 0.04, 0.04], [ball(0.07), GOLD, -0.08, 0.05, -0.03]],
  bonds: [[box(0.34, 0.03, 0.24), PAPER, 0, -0.03, 0], [box(0.34, 0.03, 0.24), PAPER, 0.01, 0.005, 0.01], [box(0.05, 0.075, 0.25), BLUE, 0, -0.01, 0], [box(0.09, 0.01, 0.09), GOLD, 0.1, 0.025, 0.03]],
  ledger: [[box(0.26, 0.34, 0.08), DARK, 0, 0, 0], [box(0.24, 0.32, 0.06), PAPER, 0.02, 0, 0], [box(0.265, 0.05, 0.085), GOLD, 0, 0.09, 0], [box(0.04, 0.345, 0.085), RED, -0.1, 0, 0]],
  gold_bar: [[can(0.16, 0.12, 4, 0.12).rotateY(Math.PI / 4).scale(1.5, 1, 0.8), GOLD, 0, 0, 0], [box(0.16, 0.01, 0.06), BRASS, 0, 0.062, 0]],
});

/** Seen from the side: guns point away from the player and the blade points up in the models. */
const SIDEWAYS = Math.PI / 2;
/** The plate lies around a little larger than in the hand, to be found as easily as the boxes. */
const PLATE_SIZE = 1.4;

/** One mesh for each item: a single draw call, whatever it is made of. Made when the game loads. */
export class ItemShapes {
  private readonly shapes = {} as Record<ItemId, { geometry: BufferGeometry; material: Material }>;
  /** One of each, so that whoever shows items can have them compiled in time. */
  readonly materials: Material[];

  constructor(viewmodels: Viewmodels) {
    const painted = new MeshLambertMaterial({ vertexColors: true });
    // The fourth colour channel says how much a part glows.
    painted.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vColor.a;');
    };
    const parts = PARTS(), color = new Color();
    for (const id of Object.keys(parts) as (keyof typeof parts)[]) {
      const geometry = mergeGeometries(parts[id].map(([shape, [hex, glow], x, y, z]) => {
        const g = shape.clone().translate(x, y, z), n = g.attributes.position.count, rgba = new Float32Array(n * 4);
        color.setHex(hex);
        for (let i = 0; i < n; i++) rgba.set([color.r, color.g, color.b, glow], i * 4);
        return g.setAttribute('color', new BufferAttribute(rgba, 4));
      }));
      this.shapes[id] = { geometry, material: painted };
    }
    let gun!: Material, plate!: Material;
    for (const id of ITEM_IDS) {
      if (id !== 'plate' && typeOf(id) !== 'gun' && typeOf(id) !== 'melee') continue;
      const { geometry, material } = viewmodels.still(id as ModelId);
      // Its own copy, as the hands go on using the original.
      const own = geometry.toNonIndexed();
      if (id === 'plate') own.scale(PLATE_SIZE, PLATE_SIZE, PLATE_SIZE);
      else if (typeOf(id) === 'gun') own.rotateY(SIDEWAYS);
      else own.rotateZ(SIDEWAYS);
      own.computeBoundingBox();
      const middle = own.boundingBox!.getCenter(new Vector3());
      own.translate(-middle.x, -middle.y, -middle.z);
      this.shapes[id] = { geometry: own, material };
      if (id === 'plate') plate = material;
      else gun = material;
    }
    this.materials = [painted, gun, plate];
  }

  mesh(id: ItemId) {
    const { geometry, material } = this.shapes[id];
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    // Shared by all maps, so closing one must leave it alone.
    mesh.userData.shared = true;
    return mesh;
  }

  /** Pictures of all items on one sheet, in the order of ITEM_IDS, for the menus. */
  async icons(renderer: WebGLRenderer): Promise<string> {
    const { width: w, height: h, columns } = ICONS, rows = Math.ceil(ITEM_IDS.length / columns);
    const scene = new Scene(), camera = new OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 2000);
    const sun = new DirectionalLight(0xfff0d8, 3.2);
    sun.position.set(-0.6, 1, 0.8);
    scene.add(new AmbientLight(0xc8d4ff, 1.5), sun);
    camera.left = 0;
    camera.right = w * columns;
    camera.top = 0;
    camera.bottom = -h * rows;
    camera.position.z = 1000;
    camera.updateProjectionMatrix();
    const size = new Vector3();
    ITEM_IDS.forEach((id, i) => {
      const mesh = this.mesh(id), weapon = typeOf(id) === 'gun' || typeOf(id) === 'melee';
      if (weapon) mesh.rotation.set(0.12, 0.2, 0);
      else mesh.rotation.set(0.42, -0.55, 0, 'XYZ');
      mesh.geometry.computeBoundingBox();
      mesh.geometry.boundingBox!.getSize(size);
      // Everything but a weapon has to fit a square.
      const scale = weapon ? Math.min((w * 0.94) / size.x, (h * 0.86) / size.y) : (h * 0.8) / Math.max(size.x, size.y, size.z) / 1.12;
      mesh.scale.setScalar(scale);
      mesh.position.set(((i % columns) + 0.5) * w, -(Math.floor(i / columns) + 0.5) * h, 0);
      scene.add(mesh);
    });
    const target = new WebGLRenderTarget(w * columns, h * rows, { samples: 4 });
    const pixels = new Uint8Array(w * columns * h * rows * 4);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, w * columns, h * rows, pixels);
    renderer.setRenderTarget(null);
    target.dispose();

    const canvas = document.createElement('canvas');
    canvas.width = w * columns;
    canvas.height = h * rows;
    const context = canvas.getContext('2d')!, image = context.createImageData(canvas.width, canvas.height);
    // A target holds linear light, bottom row first.
    const curve = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * (i / 255) ** (1 / 2.2)));
    const line = canvas.width * 4;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < line; x++) {
        const v = pixels[(canvas.height - 1 - y) * line + x];
        image.data[y * line + x] = x % 4 === 3 ? v : curve[v];
      }
    }
    context.putImageData(image, 0, 0);
    const blob = await new Promise<Blob | null>((done) => { canvas.toBlob(done); });
    return blob ? URL.createObjectURL(blob) : '';
  }
}
