import {
  AdditiveBlending, CanvasTexture, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, type Scene,
} from 'three';
import { lerp } from '../../core/math';
import { ORB } from '../../data/fx';
import type { Orb } from '../../sim/orbs';

/** A soft round glow with a few forks of lightning in it. */
function glow(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(210,240,255,0.95)');
  g.addColorStop(0.25, 'rgba(90,180,255,0.45)');
  g.addColorStop(1, 'rgba(30,90,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  c.strokeStyle = 'rgba(220,245,255,0.9)';
  for (let i = 0; i < 6; i++) {
    let a = (i / 6) * Math.PI * 2, x = size / 2, y = size / 2;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      a += (k % 2 ? -1 : 1) * 0.7;
      x += Math.cos(a) * 6.5;
      y += Math.sin(a) * 6.5;
      c.lineTo(x, y);
    }
    c.stroke();
  }
  return new CanvasTexture(canvas);
}

/** The Electricians' lightning balls. A fixed number is made up front, so throwing one costs nothing. */
export class OrbViews {
  private readonly pool: { root: Group; core: Mesh; halo: Sprite }[] = [];

  constructor(scene: Scene) {
    const ball = new IcosahedronGeometry(ORB.core / 2, 1);
    const white = new MeshBasicMaterial({ color: 0xe8f8ff, fog: false });
    const map = glow();
    for (let i = 0; i < ORB.max; i++) {
      const root = new Group();
      const core = new Mesh(ball, white);
      // One material each, as they turn and flicker on their own.
      const halo = new Sprite(new SpriteMaterial({ map, blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      root.add(core, halo);
      root.visible = false;
      scene.add(root);
      this.pool.push({ root, core, halo });
    }
  }

  update(orbs: readonly Orb[], alpha: number) {
    this.pool.forEach(({ root, halo }, i) => {
      const o = orbs[i];
      root.visible = !!o;
      if (!o) return;
      root.position.set(lerp(o.prevPos.x, o.pos.x, alpha), lerp(o.prevPos.y, o.pos.y, alpha), lerp(o.prevPos.z, o.pos.z, alpha));
      halo.scale.setScalar(ORB.glow * (1 - Math.random() * ORB.flicker));
      halo.material.rotation = Math.random() * Math.PI * 2;
    });
  }
}
