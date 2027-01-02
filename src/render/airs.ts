import { Color, type Vector3 } from 'three';
import { lerp, smooth } from '../core/math';
import type { MapDef } from '../world/mapFormat';
import type { AirNow } from './scene';

/** Blends in the air of the map's districts that have their own, on top of the forest's or the map's. */
export class Airs {
  private readonly plain: AirNow;
  private readonly now: AirNow = { color: new Color(), near: 0, far: 0, ambient: 1 };
  private readonly parts: { def: NonNullable<MapDef['airs']>[number]; color: Color }[];

  readonly setNight: (mix: number) => void;

  constructor(day: MapDef, night = day) {
    const { fog, airs = [] } = day;
    this.plain = { color: new Color(fog.color), near: fog.near, far: fog.far, ambient: 1 };
    this.parts = airs.map((def) => ({ def, color: new Color(def.fog.color) }));
    const dayColor = this.plain.color.clone(), nightColor = new Color(night.fog.color);
    const colors = this.parts.map(({ color }, i) => [color.clone(), new Color(night.airs![i].fog.color)]);
    this.setNight = (k) => {
      this.plain.color.lerpColors(dayColor, nightColor, k);
      this.plain.near = lerp(fog.near, night.fog.near, k);
      this.plain.far = lerp(fog.far, night.fog.far, k);
      for (let i = 0; i < this.parts.length; i++) this.parts[i].color.lerpColors(colors[i][0], colors[i][1], k);
    };
  }

  /** `base`: the air without the districts, if it isn't the map's. `sky`: uniforms of the dome, whose lower part goes behind the haze. */
  update(eye: Vector3, sky: Record<string, { value: unknown }>, base: AirNow = this.plain): AirNow {
    const { now } = this;
    now.color.copy(base.color);
    now.near = base.near;
    now.far = base.far;
    now.ambient = base.ambient;
    let misty = sky.misty.value as number;
    for (const { def: { x, z, fade, fog, ambient, haze }, color } of this.parts) {
      const k = smooth(Math.min(eye.x - x[0], x[1] - eye.x, eye.z - z[0], z[1] - eye.z) / fade);
      now.color.lerp(color, k);
      now.near = lerp(now.near, fog.near, k);
      now.far = lerp(now.far, fog.far, k);
      now.ambient = lerp(now.ambient, ambient, k);
      misty = lerp(misty, haze, k);
    }
    (sky.mist.value as Color).copy(now.color);
    sky.misty.value = misty;
    return now;
  }
}
