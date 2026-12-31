import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshLambertMaterial, MeshPhongMaterial, NearestFilter, NearestMipmapLinearFilter, RepeatWrapping, SRGBColorSpace,
  type MeshLambertMaterialParameters, type Texture,
} from 'three';
import { GRAPHICS, type Graphics } from '../data/graphics';
import type { SeaDef } from '../world/mapFormat';
import { grimeTexture } from './grime';

const f = (n: number) => n.toFixed(4);

/** How the sea looks. Metres and seconds. */
const LOOK = {
  /** Repeats of the three pictures: near the sand, foam, and open water. */
  shallows: 3, foam: 3, open: 4,
  /** From this far out to this far the shallows turn into open water. */
  turns: [5, 26],
  /** Breakers: distance between them, how fast they roll in, and how far out they form. */
  every: 13, speed: 1.5, breaks: 30,
  /** The edge creeps up and down the sand by this much height, once in this many seconds. */
  lap: 0.09, lapTime: 7,
  /** Height of the swell in open water. */
  swell: 0.16,
  /** Water covers this much of the ground at its edge, and all of it from this depth on. */
  thin: 0.3, solid: 0.75,
  /** Damp sand reaches this far up from the waterline, with an edge this ragged. */
  damp: 4.2, ragged: 3,
};

/** The sea off a straight shore, and the damp sand along it: two draw calls. */
export class SeaView {
  readonly group = new Group();
  private readonly time = { value: 0 };
  private readonly surface: Mesh;
  private readonly skins: Record<Graphics['water'], () => Mesh['material']>;
  private skin?: Graphics['water'];

  constructor(def: SeaDef, load: (name: string) => Texture) {
    this.group.name = 'sea';
    const picture = (name: string) => {
      const t = load(name);
      t.magFilter = NearestFilter;
      t.minFilter = NearestMipmapLinearFilter;
      t.anisotropy = 8;
      t.colorSpace = SRGBColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      if (t.image) t.needsUpdate = true;
      return t;
    };
    this.surface = this.water(def);
    this.skins = { plain: () => this.look(def, picture, GRAPHICS.water.plain.shine), full: () => this.look(def, picture, GRAPHICS.water.full.shine) };
    this.setWater('full');
    this.group.add(this.surface, this.damp(def, picture));
  }

  setWater(skin: Graphics['water']) {
    if (skin === this.skin) return;
    if (this.skin) (this.surface.material as MeshLambertMaterial).dispose();
    this.skin = skin;
    this.surface.material = this.skins[skin]();
  }

  update(dt: number) { this.time.value += dt; }

  /** Rows lie close together near the shore, where the swell can be seen. */
  private water({ y, x: [x0, x1], z, shore }: SeaDef): Mesh {
    const rows: number[] = [];
    for (let at = shore - 4, step = 1; at < z; at += step, step = Math.min(60, step * 1.09)) rows.push(at);
    rows.push(z);
    const columns = Math.round((x1 - x0) / 5);
    const g = grid(columns + 1, rows.length, (i, j) => [x0 + ((x1 - x0) * i) / columns, y, rows[j]]);
    const mesh = new Mesh(g);
    mesh.name = 'sea:water';
    // Before everything else that is see-through: smoke, blood and glass are above it.
    mesh.renderOrder = -0.5;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  private look({ y, shore, slope }: SeaDef, picture: (name: string) => Texture, shine: boolean) {
    const base: MeshLambertMaterialParameters = { map: picture('praia_sea'), transparent: true };
    const m = shine ? new MeshPhongMaterial({ ...base, specular: new Color(0.5, 0.5, 0.5), shininess: 60 }) : new MeshLambertMaterial(base);
    m.customProgramCacheKey = () => (shine ? 'sea' : 'sea-plain');
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime: this.time, uShallows: { value: picture('praia_shallows') }, uFoam: { value: picture('praia_surf') }, uNoise: { value: grimeTexture() } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vSea;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float off = position.z - ${f(shore)};
          float rise = smoothstep( 4.0, 40.0, off );
          transformed.y += ${f(LOOK.lap)} * sin( uTime * ${f((Math.PI * 2) / LOOK.lapTime)} + position.x * 0.05 )
            + rise * ${f(LOOK.swell)} * ( sin( position.z * 0.33 + uTime * 0.9 + position.x * 0.04 ) + 0.6 * sin( position.x * 0.21 - uTime * 0.7 ) );
          vSea = transformed;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform sampler2D uShallows, uFoam, uNoise;\nvarying vec3 vSea;')
        .replace('#include <map_fragment>', `
          float off = vSea.z - ${f(shore)};
          float depth = off * ${f(slope)} + vSea.y - ${f(y)};
          vec2 drift = vec2( uTime * 0.12, uTime * 0.22 );
          vec3 slow = texture2D( uNoise, vSea.xz / 61.0 + uTime * 0.004 ).rgb;
          vec3 quick = texture2D( uNoise, vSea.xz / 17.0 - uTime * 0.012 ).rgb;
          vec3 open = texture2D( map, ( vSea.xz + drift ) / ${f(LOOK.open)} ).rgb;
          // A second layer at another size, so that the waves don't stand in rows.
          ${shine ? `open = mix( open, texture2D( map, ( vSea.zx - drift.yx * 0.7 ) / ${f(LOOK.open * 2.6)} ).rgb, 0.45 );` : ''}
          float deep = smoothstep( ${f(LOOK.turns[0])}, ${f(LOOK.turns[1])}, off + ( slow.r - 0.5 ) * 12.0 );
          vec3 water = mix( texture2D( uShallows, ( vSea.xz + drift * 0.6 ) / ${f(LOOK.shallows)} ).rgb, open, deep );
          // Breakers roll in, bent by the noise, and are torn up as they arrive.
          float wave = fract( ( off + uTime * ${f(LOOK.speed)} + slow.g * 9.0 + sin( vSea.x * 0.045 ) * 2.5 ) / ${f(LOOK.every)} );
          float crest = smoothstep( 0.0, 0.05, wave ) * smoothstep( 0.34, 0.08, wave ) * smoothstep( ${f(LOOK.breaks)}, ${f(LOOK.breaks * 0.45)}, off ) * smoothstep( 0.0, 2.0, off );
          float edge = smoothstep( 0.2, 0.02, depth );
          float white = step( 0.62, max( crest * 1.25, edge * 1.05 ) * ( 0.45 + quick.r * 0.8 ) );
          vec3 foam = texture2D( uFoam, ( vSea.xz + drift ) / ${f(LOOK.foam)} ).rgb;
          float lace = dot( foam, vec3( 0.4, 0.2, 0.4 ) );
          water = mix( water, max( foam, vec3( smoothstep( 0.12, 0.4, lace ) * 0.75 ) ), white );
          diffuseColor.rgb *= water;
          diffuseColor.a = depth < 0.0 ? 0.0 : max( mix( ${f(LOOK.thin)}, 1.0, smoothstep( 0.0, ${f(LOOK.solid)}, depth ) ), white * 0.9 );
          if ( diffuseColor.a < 0.01 ) discard;`)
        .replace('#include <specularmap_fragment>', !shine ? '#include <specularmap_fragment>' : 'float specularStrength = smoothstep( 0.02, 0.22, dot( diffuseColor.rgb, vec3( 0.33 ) ) );')
        // Small ripples for the light to break on.
        .replace('#include <normal_fragment_maps>', !shine ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
          vec3 tilt = vec3( quick.r - 0.5, 0.0, quick.b - 0.5 ) * 0.7;
          normal = normalize( normal + ( viewMatrix * vec4( tilt, 0.0 ) ).xyz );`);
    };
    return m;
  }

  /** Lies on the slope, a hair above it. */
  private damp({ y, sand: [x0, x1], shore, slope }: SeaDef, picture: (name: string) => Texture): Mesh {
    const from = shore - LOOK.damp - LOOK.ragged, to = shore + 12, columns = 4;
    const g = grid(columns + 1, 2, (i, j) => { const at = j ? to : from; return [x0 + ((x1 - x0) * i) / columns, y - (at - shore) * slope + 0.012, at]; });
    const m = new MeshLambertMaterial({ map: picture('praia_wet'), alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    m.customProgramCacheKey = () => 'sea-damp';
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uNoise = { value: grimeTexture() };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSea;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nvarying vec3 vSea;')
        .replace('#include <map_fragment>', `
          diffuseColor.rgb *= texture2D( map, vSea.xz / 2.0 ).rgb;
          float up = ${f(shore)} - vSea.z;
          float rag = texture2D( uNoise, vSea.xz / 31.0 ).r * 0.7 + texture2D( uNoise, vSea.xz / 7.0 ).b * 0.3;
          diffuseColor.a = step( up, ${f(LOOK.damp)} + ( rag - 0.5 ) * ${f(LOOK.ragged * 2)} );`);
    };
    const mesh = new Mesh(g, m);
    mesh.name = 'sea:damp';
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/** A sheet of `w` by `h` points, seen from above. */
function grid(w: number, h: number, at: (i: number, j: number) => [number, number, number]): BufferGeometry {
  const position = new Float32Array(w * h * 3), normal = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2), index: number[] = [];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const n = j * w + i;
      position.set(at(i, j), n * 3);
      normal[n * 3 + 1] = 1;
      if (i && j) index.push(n - w - 1, n - 1, n - w, n - w, n - 1, n);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
