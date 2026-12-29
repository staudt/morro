export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
/** Plain copy, for events and state that must not alias a live Vector3. */
export const copy3 = (p: Vec3): Vec3 => ({ x: p.x, y: p.y, z: p.z });
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);
/** Move a towards b by at most step. */
export const approach = (a: number, b: number, step: number) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (2 * Math.PI);
  return a < 0 ? a + Math.PI : a - Math.PI;
};
/** Yaw 0 looks along -Z and grows to the left (three.js camera, rotation order YXZ). Pitch grows upward. */
export function aimDir(yaw: number, pitch: number, out: Vec3): Vec3 {
  const c = Math.cos(pitch);
  out.x = -Math.sin(yaw) * c;
  out.y = Math.sin(pitch);
  out.z = -Math.cos(yaw) * c;
  return out;
}
