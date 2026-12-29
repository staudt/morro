import { CustomToneMapping, ShaderChunk, type WebGLRenderer } from 'three';

/**
 * The colour grade: crushed shadows, washed-out colours, cold darks and warm lights. It replaces three's custom
 * tone-mapping function, so it runs inside every material and needs no extra pass.
 */
const GRADE = {
  /** 0 is black and white, 1 the textures' own colours. */
  saturation: 0.6,
  /** Tint of the darkest and brightest tones. */
  shadows: [0.86, 0.96, 1.1],
  lights: [1.06, 1, 0.92],
};
const vec = (v: number[]) => `vec3( ${v.map((n) => n.toFixed(3)).join(', ')} )`;

const STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

/** Call before anything is rendered: materials compiled earlier keep the old function. */
export function installGrade(renderer: WebGLRenderer) {
  if (ShaderChunk.tonemapping_pars_fragment.includes(STUB)) {
    ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(STUB, `
      vec3 CustomToneMapping( vec3 color ) {
        color *= toneMappingExposure;
        float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
        color = mix( vec3( l ), color, ${GRADE.saturation.toFixed(3)} );
        color *= mix( ${vec(GRADE.shadows)}, ${vec(GRADE.lights)}, smoothstep( 0.0, 0.5, l ) );
        // Filmic curve (Narkowicz's ACES fit): a dark toe and a soft shoulder.
        return clamp( ( color * ( 2.51 * color + 0.03 ) ) / ( color * ( 2.43 * color + 0.59 ) + 0.14 ), 0.0, 1.0 );
      }`);
  }
  renderer.toneMapping = CustomToneMapping;
}
