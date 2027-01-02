import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Group, Matrix3, Matrix4, Mesh, MeshLambertMaterial, MeshPhongMaterial, NearestFilter,
  NearestMipmapLinearFilter, Quaternion, RepeatWrapping, ShaderChunk, ShaderMaterial, SRGBColorSpace, Vector3, type Material, type Texture,
} from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, damp, lerp, smooth } from '../core/math';
import { Rng } from '../core/rng';
import { FOREST as F } from '../data/flora';
import type { Air, MapDef } from '../world/mapFormat';
import { species, type Forest, type Plant } from '../world/scatter';
import type { Ground } from '../world/terrain';
import { grimeTexture } from './grime';

type Part = 'wood' | 'leaves';
/** Shapes by node name in forest.glb. */
export type PlantShapes = Map<string, Partial<Record<Part, BufferGeometry>>>;

export async function loadPlants(loader: GLTFLoader, base: string): Promise<PlantShapes> {
  const { scene } = await loader.loadAsync(`${base}models/forest.glb`);
  const shapes: PlantShapes = new Map();
  for (const node of scene.children) {
    const parts: Partial<Record<Part, BufferGeometry>> = {};
    node.traverse((o) => { if ((o as Mesh).isMesh) parts[((o as Mesh).material as Material).name as Part] = (o as Mesh).geometry; });
    shapes.set(node.name, parts);
  }
  return shapes;
}

/** The largest sway a vertex can carry, metres. */
const SWAY = 0.5;
/** The drawn ground has this many times the vertices of the ground bodies walk on, for shade and the edges of trails. */
const FINER = 3;
/** Metres one repeat of a ground picture covers, as on the favela's floors. */
const TILE = 2;

/** How much light reaches a place through the roof of leaves, in 1 m squares. */
class Canopy {
  private readonly sky: Float32Array;
  private readonly moon: Float32Array;
  private readonly w: number;
  private readonly h: number;
  private readonly x0: number;
  private readonly z0: number;
  /** Metres the moonlight moves sideways for every metre down. */
  private readonly sx: number;
  private readonly sz: number;
  private readonly floor: number;

  constructor(ground: Ground, plants: readonly Plant[], [dx, dy, dz]: readonly number[]) {
    const { x, z } = ground.def;
    this.sx = dx / -dy;
    this.sz = dz / -dy;
    const margin = 30;
    this.x0 = x[0] - margin;
    this.z0 = z[0] - margin;
    this.w = Math.ceil(x[1] - x[0] + margin * 2);
    this.h = Math.ceil(z[1] - z[0] + margin * 2);
    this.floor = ground.height((x[0] + x[1]) / 2, (z[0] + z[1]) / 2);
    this.sky = new Float32Array(this.w * this.h).fill(1);
    this.moon = new Float32Array(this.w * this.h).fill(1);
    for (const p of plants) {
      const { crown } = species(p.kind);
      if (!crown) continue;
      const r = crown[0] * p.scale, y = p.pos.y + crown[1] * p.scale;
      this.stamp(this.sky, p.pos.x, p.pos.z, r * 1.25, F.crownSky);
      this.stamp(this.moon, p.pos.x + this.sx * (y - this.floor), p.pos.z + this.sz * (y - this.floor), r, F.crownMoon);
    }
  }

  /** Takes light away under a round crown, less towards its edge. */
  private stamp(to: Float32Array, x: number, z: number, r: number, stops: number) {
    const cx = x - this.x0, cz = z - this.z0;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(this.h - 1, cz + r); j++) {
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(this.w - 1, cx + r); i++) {
        to[j * this.w + i] *= 1 - stops * smooth((1 - Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / r) * 2.2);
      }
    }
  }

  private read(from: Float32Array, x: number, z: number): number {
    const u = clamp(x - this.x0 - 0.5, 0, this.w - 1.001), v = clamp(z - this.z0 - 0.5, 0, this.h - 1.001);
    const i = Math.floor(u), j = Math.floor(v), at = j * this.w + i;
    return lerp(lerp(from[at], from[at + 1], u - i), lerp(from[at + this.w], from[at + this.w + 1], u - i), v - j);
  }

  /** `up`: metres above the ground. Higher up less is in the way. */
  skyAt(x: number, z: number, up: number) { return lerp(F.underSky, 1, Math.max(this.read(this.sky, x, z), smooth((up - 7) / 8) * 0.8)); }
  moonAt(x: number, y: number, z: number, up: number) {
    const d = y - this.floor;
    return lerp(F.underMoon, 1, Math.max(this.read(this.moon, x + this.sx * d, z + this.sz * d), smooth((up - 8) / 7) * 0.7));
  }
}

/** Collects many plants into one geometry. */
class Batch {
  private vertices = 0;
  private indices = 0;
  private readonly items: { g: BufferGeometry; p: Plant }[] = [];

  add(g: BufferGeometry, p: Plant) {
    this.items.push({ g, p });
    this.vertices += g.attributes.position.count;
    this.indices += g.index!.count;
  }

  build(canopy: Canopy, ground: Ground): BufferGeometry | null {
    if (!this.items.length) return null;
    const n = this.vertices;
    const position = new Float32Array(n * 3), uv = new Float32Array(n * 2), normal = new Int8Array(n * 4), color = new Uint8Array(n * 4), light = new Uint8Array(n * 4);
    const index = new Uint32Array(this.indices);
    const m = new Matrix4(), turn = new Matrix3(), v = new Vector3(), q = new Quaternion(), e = new Euler(), size = new Vector3();
    let at = 0, to = 0;
    for (const { g, p } of this.items) {
      const { position: gp, normal: gn, uv: gu, uv1: ge } = g.attributes;
      m.compose(v.set(p.pos.x, p.pos.y, p.pos.z), q.setFromEuler(e.set(p.leanX, p.yaw, p.leanZ, 'YXZ')), size.setScalar(p.scale));
      turn.getNormalMatrix(m);
      const foot = ground.height(p.pos.x, p.pos.z);
      for (let i = 0; i < g.index!.count; i++) index[to++] = g.index!.getX(i) + at;
      for (let i = 0; i < gp.count; i++, at++) {
        v.fromBufferAttribute(gp, i).applyMatrix4(m);
        v.toArray(position, at * 3);
        const { x, y, z } = v, up = y - foot;
        // Bark is grown over and wet at the foot.
        const lit = ge.getX(i) * canopy.skyAt(x, z, up);
        color[at * 4] = color[at * 4 + 1] = color[at * 4 + 2] = lit * 255;
        color[at * 4 + 3] = 255;
        light[at * 4] = canopy.moonAt(x, y, z, up) * 255;
        // The exporter counts pictures from the top, and turned this set around as well.
        light[at * 4 + 1] = clamp(((1 - ge.getY(i)) * p.scale) / SWAY, 0, 1) * 255;
        uv[at * 2] = gu.getX(i);
        uv[at * 2 + 1] = 1 - gu.getY(i);
        v.fromBufferAttribute(gn, i).applyMatrix3(turn).normalize();
        normal[at * 4] = v.x * 127;
        normal[at * 4 + 1] = v.y * 127;
        normal[at * 4 + 2] = v.z * 127;
      }
    }
    const out = new BufferGeometry();
    out.setAttribute('position', new BufferAttribute(position, 3));
    out.setAttribute('normal', new BufferAttribute(normal, 4, true));
    out.setAttribute('uv', new BufferAttribute(uv, 2));
    out.setAttribute('color', new BufferAttribute(color, 4, true));
    out.setAttribute('aLight', new BufferAttribute(light, 4, true));
    out.setIndex(new BufferAttribute(index, 1));
    out.computeBoundingSphere();
    return out;
  }
}

const f = (n: number) => n.toFixed(4);

/** Real moon shadows end around the player. Beyond them the baked ones take over, broken up like light through leaves. */
const DIRECT = ShaderChunk.lights_fragment_begin.replace(/(getShadow\( directionalShadowMap[^;]*;\s*#endif)/, `$1
		{
			#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
			float away = smoothstep( ${f(F.handover[0])}, ${f(F.handover[1])}, length( vViewPosition ) );
			#else
			float away = 1.0;
			#endif
			directLight.color *= mix( 1.0, moonBaked, away );
		}`);

interface Wind { uTime: { value: number } }

/** Baked light, and wind for whatever has any. Expects the colour to hold the light from the sky and `aLight` moon and sway. */
function shaded(material: Material, key: string, wind: Wind, change?: (shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }) => void) {
  material.customProgramCacheKey = () => `forest-${key}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uGrime = { value: grimeTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aLight;\nuniform float uTime;\nvarying vec3 vPlace;\nvarying float vMoon;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPlace = position;
        vMoon = aLight.x;
        {
          float phase = uTime * ${f(F.windRate * Math.PI * 2)} + ( position.x + position.z * 0.7 ) * ${f((Math.PI * 2) / F.windWave)};
          float gust = 0.6 + 0.4 * sin( phase * 0.31 );
          transformed.xz += aLight.y * ${f(SWAY)} * gust * vec2( sin( phase ) + 0.35 * sin( phase * 3.7 + position.y ), 0.6 * cos( phase * 0.83 ) + 0.3 * sin( phase * 4.3 + position.x ) );
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGrime;\nuniform float uTime;\nvarying vec3 vPlace;\nvarying float vMoon;')
      .replace('#include <lights_fragment_begin>', `
        float leafy = texture2D( uGrime, ( vPlace.xz + vPlace.y * 0.8 ) / 9.0 ).r;
        float moonBaked = smoothstep( 0.0, 0.22, vMoon - ( 1.0 - leafy ) * 0.55 ) * ( 0.35 + 0.65 * vMoon );
        ${DIRECT}`);
    change?.(shader);
  };
}

const crisp = (t: Texture) => {
  t.magFilter = NearestFilter;
  t.minFilter = NearestMipmapLinearFilter;
  t.anisotropy = 8;
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  if (t.image) t.needsUpdate = true;
  return t;
};

/** A forest's ground, plants, water and mist. */
export class ForestView {
  readonly group = new Group();
  private readonly wind: Wind = { uTime: { value: 0 } };
  /** Pieces only drawn near the player. */
  private readonly low: { mesh: Mesh; x: number; z: number }[] = [];
  private readonly all: { mesh: Mesh; far: number }[] = [];
  private deep = 0;
  /** 0 in the rest of the map, 1 among the trees. */
  wild = 1;
  private home!: Air;
  /** The air where the player is, eased. */
  readonly air = { color: new Color(), near: 0, far: 0, ambient: 1 };
  private colors!: { open: Color; deep: Color; home: Color };
  private readonly ground: Ground;

  constructor({ ground, plants }: Forest, def: MapDef, shapes: PlantShapes, load: (name: string) => Texture) {
    this.ground = ground;
    this.group.name = 'forest';
    this.setAir(def);
    const canopy = new Canopy(ground, plants, def.sun.dir);
    const wood = new MeshLambertMaterial({ map: crisp(load('flora_bark')), vertexColors: true, color: new Color().setScalar(F.bark) });
    shaded(wood, 'wood', this.wind);
    const leaves = new MeshLambertMaterial({ map: crisp(load('flora_leaves')), vertexColors: true, side: DoubleSide, alphaTest: 0.5 });
    shaded(leaves, 'leaves', this.wind, (shader) => {
      shader.fragmentShader = shader.fragmentShader
        // Leaves get smaller pictures far away, and would thin out and vanish without more weight.
        .replace('#include <alphatest_fragment>', `
          vec2 texel = vMapUv * 512.0;
          float shrunk = max( 0.0, 0.5 * log2( max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) );
          diffuseColor.a *= 1.0 + shrunk * 0.35;
          #include <alphatest_fragment>`)
        // Lit the same from both sides: light shines through, and cards must not show which way they face.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
    });
    this.plant(plants, shapes, canopy, wood, leaves);
    this.drawGround(canopy, load);
    if (ground.def.stream) this.drawWater(canopy);
    this.drawBeams(canopy, new Vector3(...def.sun.dir).normalize(), new Color(def.sun.color));
  }

  /** The mist by day or by night. */
  setNight!: (mix: number) => void;

  setAir(def: MapDef, night = def) {
    const { open, deep } = def.forest!.air;
    this.home = { fog: def.fog, ambient: 1 };
    this.colors = { open: new Color(open.fog.color), deep: new Color(deep.fog.color), home: new Color(def.fog.color) };
    const day = this.colors, after = night.forest!.air;
    const outside = new Color(night.fog.color), edge = new Color(after.open.fog.color), shade = new Color(after.deep.fog.color);
    this.colors = { open: day.open.clone(), deep: day.deep.clone(), home: day.home.clone() };
    this.setNight = (k) => {
      this.colors.open.lerpColors(day.open, edge, k);
      this.colors.deep.lerpColors(day.deep, shade, k);
      this.colors.home.lerpColors(day.home, outside, k);
    };
  }

  private add(mesh: Mesh, name: string, cast: boolean) {
    mesh.name = `forest:${name}`;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.all.push({ mesh, far: mesh.geometry.boundingSphere!.radius });
    return mesh;
  }

  private plant(plants: readonly Plant[], shapes: PlantShapes, canopy: Canopy, wood: Material, leaves: Material) {
    const chunks = new Map<string, { trees: Record<Part, Batch>; low: Record<Part, Batch>; x: number; z: number }>();
    const both = () => ({ wood: new Batch(), leaves: new Batch() });
    for (const p of plants) {
      const cx = Math.floor(p.pos.x / F.chunk), cz = Math.floor(p.pos.z / F.chunk), key = `${cx}:${cz}`;
      let c = chunks.get(key);
      if (!c) chunks.set(key, (c = { trees: both(), low: both(), x: (cx + 0.5) * F.chunk, z: (cz + 0.5) * F.chunk }));
      const shape = shapes.get(p.shape);
      if (!shape) throw new Error(`forest.glb has no '${p.shape}'`);
      const to = species(p.kind).layer === 'low' ? c.low : c.trees;
      for (const part of ['wood', 'leaves'] as const) if (shape[part]) to[part].add(shape[part], p);
    }
    for (const [key, c] of chunks) {
      for (const part of ['wood', 'leaves'] as const) {
        const material = part === 'wood' ? wood : leaves;
        const trees = c.trees[part].build(canopy, this.ground), low = c.low[part].build(canopy, this.ground);
        if (trees) this.add(new Mesh(trees, material), `${part}:${key}`, true);
        // Too small for the moon's shadows, which would cost more than the plants themselves.
        if (low) this.low.push({ mesh: this.add(new Mesh(low, material), `low:${part}:${key}`, false), x: c.x, z: c.z });
      }
    }
  }

  private drawGround(canopy: Canopy, load: (name: string) => Texture) {
    const { ground } = this;
    const { def: { x: [x0], z: [z0], cell } } = ground;
    const material = new MeshLambertMaterial({ map: crisp(load('mata_litter')), vertexColors: true });
    const pictures = { uEarth: crisp(load('mata_earth')), uMoss: crisp(load('mata_moss')), uRock: crisp(load('mata_rock')) };
    shaded(material, 'ground', this.wind, (shader) => {
      for (const [name, value] of Object.entries(pictures)) shader.uniforms[name] = { value };
      shader.vertexShader = shader.vertexShader
        .replace('attribute vec4 aLight;', 'attribute vec4 aLight;\nattribute vec4 aGround;\nvarying vec3 vGround;')
        .replace('vPlace = position;', 'vPlace = position;\nvGround = aGround.xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('uniform sampler2D uGrime;', 'uniform sampler2D uGrime, uEarth, uMoss, uRock;\nvarying vec3 vGround;')
        // Hard, ragged edges between the pictures, one pixel at a time like everything else.
        .replace('#include <map_fragment>', `
          vec3 fine = texture2D( uGrime, vPlace.xz / 4.0 ).rgb;
          vec3 wide = texture2D( uGrime, ( vPlace.xz * mat2( 0.8, 0.6, -0.6, 0.8 ) ) / 23.0 + 0.31 ).rgb;
          vec3 rag = vec3( fine.r * 0.65 + wide.b * 0.35, fine.b * 0.5 + wide.r * 0.5, fine.g * 0.4 + fine.r * 0.6 );
          vec2 turned = vec2( - vMapUv.y, vMapUv.x ) + vec2( 47.0, 21.0 ) / 128.0;
          vec3 soil = mix( texture2D( map, vMapUv ).rgb, texture2D( map, turned ).rgb, step( 0.5, wide.g * 0.5 + fine.b * 0.5 ) );
          soil = mix( soil, texture2D( uMoss, vMapUv ).rgb, step( rag.y, vGround.y ) );
          soil = mix( soil, texture2D( uEarth, vMapUv ).rgb, step( rag.x, vGround.x ) );
          soil = mix( soil, texture2D( uRock, turned ).rgb, step( rag.z, vGround.z ) );
          diffuseColor.rgb *= soil * ( 1.0 + ( wide.b - 0.5 ) * 0.55 ) * ( 0.72 + 0.5 * fine.r );`);
    });
    const step = cell / FINER, per = Math.max(1, Math.round(F.chunk / cell));
    for (let cj = 0; cj < ground.nz; cj += per) {
      for (let ci = 0; ci < ground.nx; ci += per) {
        const position: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = [], light: number[] = [], soil: number[] = [];
        const index: number[] = [], known = new Map<number, number>();
        const vertex = (a: number, b: number) => {
          const key = b * 65536 + a;
          let n = known.get(key);
          if (n !== undefined) return n;
          known.set(key, (n = position.length / 3));
          const x = x0 + a * step, z = z0 + b * step, y = ground.height(x, z);
          const w = cell * 0.6, nx = ground.height(x - w, z) - ground.height(x + w, z), nz = ground.height(x, z - w) - ground.height(x, z + w), l = Math.hypot(nx, 2 * w, nz);
          const off = ground.offTrail(x, z), water = ground.offStream(x, z), steep = 1 - (2 * w) / l;
          position.push(x, y, z);
          normal.push(nx / l, (2 * w) / l, nz / l);
          uv.push(x / TILE, -z / TILE);
          const sky = canopy.skyAt(x, z, 0);
          color.push(sky, sky, sky);
          light.push(canopy.moonAt(x, y, z, 0), 0, 0, 0);
          soil.push(
            clamp(0.9 - (off + 0.4) * 0.75, 0, 1), clamp(0.28 + 0.75 * (1 - water / 6) * (water < 6 ? 1 : 0), 0, 0.85),
            Math.max(clamp((steep - 0.1) * 5, 0, 1), clamp(0.75 - water * 1.1, 0, 1)),
          );
          return n;
        };
        for (let j = cj; j < Math.min(cj + per, ground.nz); j++) {
          for (let i = ci; i < Math.min(ci + per, ground.nx); i++) {
            const turned = ground.triangles(i, j)[0][1][0] !== i;
            for (let b = 0; b < FINER; b++) {
              for (let a = 0; a < FINER; a++) {
                const u = i * FINER + a, v = j * FINER + b;
                const [p, q, r, s] = [vertex(u, v), vertex(u + 1, v), vertex(u, v + 1), vertex(u + 1, v + 1)];
                // The same diagonal as the big triangle, so the small ones lie flat in it.
                if (turned) index.push(p, s, q, p, r, s);
                else index.push(p, r, q, q, r, s);
              }
            }
          }
        }
        const g = new BufferGeometry();
        const set = (name: string, data: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
        set('position', position, 3);
        set('normal', normal, 3);
        set('uv', uv, 2);
        set('color', color, 3);
        set('aLight', light, 4);
        const wide = new Float32Array((soil.length / 3) * 4);
        for (let i = 0; i < soil.length / 3; i++) for (let k = 0; k < 3; k++) wide[i * 4 + k] = soil[i * 3 + k];
        g.setAttribute('aGround', new BufferAttribute(wide, 4));
        g.setIndex(index);
        g.computeBoundingSphere();
        this.add(new Mesh(g, material), `ground:${ci}:${cj}`, false);
      }
    }
  }

  /** A strip of dark water with pale glints drifting along it. The banks cut its edges. */
  private drawWater(canopy: Canopy) {
    const { ground } = this, line = ground.stream, half = ground.def.stream!.width / 2 + 2.2;
    const position: number[] = [], normal: number[] = [], uv: number[] = [], light: number[] = [], color: number[] = [], index: number[] = [];
    let run = 0;
    line.forEach(([x, z], i) => {
      const [ax, az] = line[Math.max(0, i - 1)], [bx, bz] = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(bx - ax, bz - az) || 1;
      const dx = (bx - ax) / l, dz = (bz - az) / l;
      const y = ground.water(x, z);
      if (i) run += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
      for (const side of [-1, 1]) {
        const px = x - dz * half * side, pz = z + dx * half * side;
        position.push(px, y, pz);
        normal.push(0, 1, 0);
        uv.push(side * half, run);
        light.push(canopy.moonAt(x, y, z, 0), 0, 0, 0);
        const sky = canopy.skyAt(x, z, 0);
        color.push(sky, sky, sky);
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    const g = new BufferGeometry();
    const set = (name: string, data: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    set('position', position, 3);
    set('normal', normal, 3);
    set('uv', uv, 2);
    set('aLight', light, 4);
    set('color', color, 3);
    g.setIndex(index);
    g.computeBoundingSphere();
    const m = new MeshPhongMaterial({ color: 0x0b1113, specular: 0x4a5a66, shininess: 70, transparent: true, opacity: 0.86, vertexColors: true, side: DoubleSide });
    m.defines = { USE_UV: '' };
    shaded(m, 'water', this.wind, (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        vec2 flow = vUv / vec2( 5.0, 9.0 );
        float a = texture2D( uGrime, flow - vec2( 0.0, uTime * 0.05 ) ).r, b = texture2D( uGrime, flow * 1.7 + vec2( 0.4, - uTime * 0.083 ) ).b;
        // Thin bright lines where two sets of ripples meet.
        float glint = smoothstep( 0.03, 0.0, abs( a - b ) ) * smoothstep( 0.35, 0.6, a );
        totalEmissiveRadiance += vec3( 0.006, 0.008, 0.01 ) * ( 0.5 + glint * 3.5 ) * vColor.r * ( 0.4 + vMoon );`);
    });
    const mesh = this.add(new Mesh(g, m), 'water', false);
    mesh.renderOrder = 1;
  }

  /** Faint shafts of moonlight in the mist, where the roof has holes. */
  private drawBeams(canopy: Canopy, moon: Vector3, color: Color) {
    const { ground } = this, { def: { x: [x0, x1], z: [z0, z1], seed } } = ground, B = F.beam;
    const rng = new Rng(seed), position: number[] = [], across: number[] = [], index: number[] = [];
    const foot = new Vector3();
    for (let n = ((x1 - x0) * (z1 - z0)) / B.every; n > 0; n--) {
      const x = rng.range(x0, x1), z = rng.range(z0, z1), width = rng.range(B.width[0], B.width[1]), y = ground.height(x, z);
      const lit = canopy.moonAt(x, y, z, 0);
      // Only where there is a roof with a hole in it: neither in the open nor in the dark.
      if (lit < 0.45 || canopy.skyAt(x, z, 0) > 0.93) continue;
      const at = position.length / 3;
      foot.set(x, y, z);
      for (const [side, up] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
        foot.toArray(position, position.length);
        across.push(side * width * 0.5, up * B.length, side, lit);
      }
      index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
    if (!index.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute('aBeam', new BufferAttribute(new Float32Array(across), 4));
    g.setIndex(index);
    g.computeBoundingSphere();
    g.boundingSphere!.radius += B.length;
    const material = new ShaderMaterial({
      uniforms: { uTime: this.wind.uTime, uGrime: { value: grimeTexture() }, up: { value: moon.clone().negate() }, color: { value: color.clone().multiplyScalar(B.strength) } },
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aBeam;
        uniform vec3 up;
        varying vec3 vBeam;
        varying vec2 vSpot;
        varying float vStrength;
        void main() {
          // Turns around its own length to face the player.
          vec3 along = normalize( up ), side = normalize( cross( along, cameraPosition - position ) );
          vec3 at = position + along * aBeam.y + side * aBeam.x;
          vec4 seen = viewMatrix * vec4( at, 1.0 );
          float far = length( seen.xyz );
          vBeam = vec3( aBeam.z, aBeam.y / ${f(B.length)}, 0.0 );
          vSpot = position.xz;
          // Not while standing in it, and lost in the mist far away.
          vStrength = aBeam.w * smoothstep( 2.0, 7.0, far ) * smoothstep( 48.0, 18.0, far );
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uGrime;
        uniform float uTime;
        uniform vec3 color;
        varying vec3 vBeam;
        varying vec2 vSpot;
        varying float vStrength;
        void main() {
          float edge = 1.0 - vBeam.x * vBeam.x;
          float drift = texture2D( uGrime, vec2( vBeam.x * 0.06, vBeam.y * 0.5 - uTime * 0.006 ) + vSpot * 0.13 ).b;
          float a = edge * edge * smoothstep( 0.0, 0.12, vBeam.y ) * smoothstep( 1.0, 0.45, vBeam.y ) * ( 0.35 + drift ) * vStrength;
          gl_FragColor = vec4( color * a, 1.0 );
          #include <colorspace_fragment>
        }`,
    });
    const mesh = this.add(new Mesh(g, material), 'beams', false);
    mesh.renderOrder = 2;
  }

  /** `eye`: where the camera is. */
  update(dt: number, eye: Vector3, fog: number) {
    this.wind.uTime.value += dt;
    const { open, deep }: { open: Air; deep: Air } = this.ground.def.air;
    const goal = this.ground.deep(eye.x, eye.z);
    // Eases, so running between trees doesn't make the mist breathe.
    this.deep = dt > 0 ? damp(this.deep, goal, 1.1, dt) : goal;
    const { join, z: [, south] } = this.ground.def, { air, home } = this;
    // The mist begins a little before the first trees.
    this.wild = join ? smooth((south + F.seam[0] - eye.z) / (F.seam[0] + F.seam[1])) : 1;
    const k = this.deep, out = 1 - this.wild;
    air.color.copy(this.colors.open).lerp(this.colors.deep, k).lerp(this.colors.home, out);
    air.near = lerp(lerp(open.fog.near, deep.fog.near, k), home.fog.near, out);
    air.far = lerp(lerp(open.fog.far, deep.fog.far, k), home.fog.far, out);
    air.ambient = lerp(lerp(open.ambient, deep.ambient, k), home.ambient, out);
    for (const { mesh, far } of this.all) mesh.visible = mesh.geometry.boundingSphere!.center.distanceTo(eye) - far < fog;
    for (const { mesh, x, z } of this.low) if (Math.hypot(x - eye.x, z - eye.z) > F.lowRange + F.chunk * 0.5) mesh.visible = false;
  }

}
