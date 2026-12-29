import { Color, DataTexture, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, RGBAFormat, type Material } from 'three';
import { FX, GRIME as G, RIM } from '../data/fx';

const SIZE = 256;

/** Smooth noise that repeats after `nx` by `ny` cells. */
function noise(seed: number, nx: number, ny: number) {
  let s = seed;
  const grid = Float32Array.from({ length: nx * ny }, () => (s = (s * 16807) % 2147483647) / 2147483647);
  return (u: number, v: number) => {
    const x = u * nx, y = v * ny;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    let fx = x - x0, fy = y - y0;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const at = (i: number, j: number) => grid[(j % ny) * nx + (i % nx)];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/** Several sizes of noise on top of each other, stretched over the full range. */
function layers(seed: number, nx: number, ny: number, octaves: number, keep: number): Float32Array {
  const out = new Float32Array(SIZE * SIZE);
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    const f = noise(seed + o * 101, nx << o, ny << o);
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) out[j * SIZE + i] += f(i / SIZE, j / SIZE) * weight;
    weight *= keep;
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of out) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return out.map((v) => (v - lo) / (hi - lo));
}

let texture: DataTexture | undefined;

/** Made once, about 20 ms. Red: blotches. Green: streaks running down. Blue: another set of blotches. */
export function grimeTexture(): DataTexture {
  if (texture) return texture;
  const blotches = layers(11, 4, 4, 6, 0.62), streaks = layers(23, 24, 2, 3, 0.7), patches = layers(37, 5, 5, 3, 0.5);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = blotches[i] * 255;
    data[i * 4 + 1] = streaks[i] * 255;
    data[i * 4 + 2] = patches[i] * 255;
    data[i * 4 + 3] = 255;
  }
  texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  // Hard texels, like the pictures it lies on.
  texture.magFilter = NearestFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const f = (n: number) => n.toFixed(4);
const rgb = (hex: number, k = 1) => `vec3( ${new Color(hex).multiplyScalar(k).toArray().map(f).join(', ')} )`;

/**
 * Makes a map material dirty. Uses world positions, so the dirt runs across tiles and blocks, and hides that the same picture
 * repeats every two metres. Costs two texture reads, and a third for `scattered` ground. Expects vertex colours to hold the
 * baked corner darkness.
 */
export function addGrime(material: Material, scattered: boolean): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}-grime-${scattered}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uGrime = { value: grimeTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrime;')
      // Map meshes sit at the origin, so positions are world positions. z: 1 on floors, 0 on walls, -1 on ceilings.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGrime = abs( normal.y ) > 0.7 ? vec3( position.x, position.z, sign( normal.y ) )
          : vec3( dot( position.xz, normalize( vec2( normal.z, - normal.x ) ) ), position.y, 0.0 );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGrime;\nvarying vec3 vGrime;')
      .replace('#include <map_fragment>', `
        vec3 fine = texture2D( uGrime, vGrime.xy / ${f(G.fine)} ).rgb;
        // Turned, so the two never line up.
        vec3 wide = texture2D( uGrime, ( vGrime.xy * mat2( 0.8, 0.6, -0.6, 0.8 ) ) / ${f(G.wide)} + 0.31 ).rgb;
        float dirt = 0.0;
        #include <map_fragment>
        ${scattered ? `
        // A quarter turn and whole texels, so the pixels still line up. The border follows the dirt.
        vec4 turned = texture2D( map, vec2( - vMapUv.y, vMapUv.x ) + vec2( 47.0, 21.0 ) / 128.0 );
        float swap = vGrime.z > 0.5 ? step( 0.5, wide.g * 0.5 + fine.b * 0.5 ) : 0.0;
        diffuseColor.rgb = mix( diffuseColor.rgb, diffuse * turned.rgb, swap );` : ''}`)
      // Dirt is dull, and where it is dry there are no puddles.
      .replace('#include <specularmap_fragment>', `#include <specularmap_fragment>
        ${scattered ? 'specularStrength = mix( specularStrength, turned.r, swap );' : ''}
        specularStrength *= ( 1.0 - dirt ) * smoothstep( 0.3, 0.6, wide.b );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float wall = 1.0 - abs( vGrime.z );
          float corner = 1.0 - vColor.r;
          float cover = vGrime.z > 0.5 ? ${f(G.floor)} : wall > 0.5 ? ${f(G.wall)} : ${f(G.ceiling)};
          dirt = wide.r * 0.62 + fine.r * 0.5 + corner * ${f(G.corners)} - 0.06;
          dirt = smoothstep( 1.02 - cover, 1.4 - cover, dirt );
          float streak = wall * smoothstep( 0.5, 0.8, fine.g ) * smoothstep( 0.3, 0.65, wide.b ) * ${f(G.streaks)};
          diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( ${G.dirt.map(f).join(', ')} ), max( dirt, streak ) );
          diffuseColor.rgb *= 1.0 + ( wide.b - 0.5 ) * 2.0 * ${f(G.uneven)};
        }`);
  };
}

/**
 * Blood on a body, growing with `amount.value` from 0 to 1. It sticks to the bind pose, so it moves with the skin. Also gives
 * the body its faint outline.
 */
export function addGore(material: Material, amount: { value: number }): void {
  material.customProgramCacheKey = () => 'gore';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrime = { value: grimeTexture() };
    shader.uniforms.uGore = amount;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGore;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGore = vec2( position.x + position.z * 0.7, position.y ) * ${f(1 / FX.blood.goreSize)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGrime;\nuniform float uGore;\nvarying vec2 vGore;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 splash = texture2D( uGrime, vGore ).rgb;
        float gore = step( 1.0 - uGore * 0.72, splash.r );
        // Patches of dark blood with ragged, running edges.
        float old = step( ${f(1 - FX.blood.goreDark)}, splash.b * 0.6 + splash.g * 0.4 );
        vec3 blood = mix( ${rgb(FX.blood.red)}, ${rgb(FX.blood.dark)}, old );
        // Some of the skin and cloth shows through.
        diffuseColor.rgb = mix( diffuseColor.rgb, blood * ( 0.7 + diffuseColor.r ), gore * step( 0.001, uGore ) );`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) );
        totalEmissiveRadiance += ${rgb(RIM.color, RIM.power)} * rim * rim * rim;`);
  };
}
