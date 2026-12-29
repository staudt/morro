import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, type Object3D } from 'three';
import { FIRE } from '../data/fx';
import type { MapEntity } from '../world/mapFormat';
import { grimeTexture } from './grime';

type Light = Extract<MapEntity, { type: 'light' }>;

/** Flames under every light that is a fire: one card each, turned to the player, in large pixels. One draw call. */
export class Fires {
  private readonly time = { value: 0 };

  constructor(root: Object3D, lights: readonly Light[]) {
    const fires = lights.filter((l) => l.fire);
    if (!fires.length) return;
    const position: number[] = [], corner: number[] = [], index: number[] = [];
    fires.forEach(({ at: [x, y, z], fire = 1 }, i) => {
      for (const [a, b] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]]) {
        position.push(x, y - FIRE.below * fire, z);
        corner.push(a, b, fire, i * 0.37);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute('aCorner', new BufferAttribute(new Float32Array(corner), 4));
    g.setIndex(index);
    const mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { uTime: this.time, uGrime: { value: grimeTexture() } },
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aCorner;
        varying vec3 vFlame;
        void main() {
          vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), cameraPosition - position ) );
          vec3 at = position + ( side * aCorner.x * ${FIRE.width.toFixed(2)} + vec3( 0.0, aCorner.y * ${FIRE.height.toFixed(2)}, 0.0 ) ) * aCorner.z;
          vFlame = vec3( aCorner.x * 2.0, aCorner.y, aCorner.w );
          gl_Position = projectionMatrix * viewMatrix * vec4( at, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uGrime;
        uniform float uTime;
        varying vec3 vFlame;
        void main() {
          vec2 p = ( floor( vec2( vFlame.x * 0.5 + 0.5, vFlame.y ) * vec2( ${FIRE.pixels[0]}.0, ${FIRE.pixels[1]}.0 ) ) + 0.5 ) / vec2( ${FIRE.pixels[0]}.0, ${FIRE.pixels[1]}.0 );
          p.x = p.x * 2.0 - 1.0;
          float n = texture2D( uGrime, vec2( p.x * 0.14 + vFlame.z, p.y * 0.16 - uTime * 0.42 ) ).r;
          float m = texture2D( uGrime, vec2( p.x * 0.3 - vFlame.z, p.y * 0.3 - uTime * 0.71 ) ).b;
          float heat = 1.12 - p.y * 1.05 - abs( p.x ) * ( 0.75 + p.y * 1.1 ) + ( n - 0.5 ) * 1.25 + ( m - 0.5 ) * 0.5;
          if ( heat < 0.3 ) discard;
          vec3 c = heat > 0.82 ? vec3( 1.0, 0.74, 0.3 ) : heat > 0.55 ? vec3( 0.95, 0.33, 0.05 ) : vec3( 0.42, 0.06, 0.01 );
          gl_FragColor = vec4( c, 1.0 );
          #include <colorspace_fragment>
        }`,
    }));
    mesh.name = 'fires';
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    root.add(mesh);
  }

  update(dt: number) { this.time.value += dt; }
}
