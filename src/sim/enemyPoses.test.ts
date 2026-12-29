import { readFileSync, writeFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { ENEMY_KINDS, type EnemyKind } from '../data/enemies';
import { JOINTS, POSES, type PoseTrack } from './enemyPoses';

/**
 * Hitboxes follow poses sampled from the models. After changing a clip, write them again with
 *   MORRO_POSES=1 npx vitest run src/sim/enemyPoses.test.ts
 */
const FILE = 'src/sim/enemyPoses.ts';
/** Bone and offset along it, metres, for each joint. */
const BONES: Record<(typeof JOINTS)[number], [string, number]> = {
  head: ['head', 0.1], chest: ['chest', 0.15], hips: ['hips', 0],
  kneeL: ['shin.L', 0], kneeR: ['shin.R', 0], footL: ['foot.L', 0], footR: ['foot.R', 0], toeL: ['foot.L', 0.17], toeR: ['foot.R', 0.17],
  shoulderL: ['upper_arm.L', 0], shoulderR: ['upper_arm.R', 0], elbowL: ['forearm.L', 0], elbowR: ['forearm.R', 0],
  handL: ['hand.L', 0.09], handR: ['hand.R', 0.09],
};

/** Reads a model's skeleton and samples every clip, in centimetres. */
function sample(kind: EnemyKind): Record<string, PoseTrack> {
  const file = readFileSync(`public/models/${kind}.glb`);
  const json = file.readUInt32LE(12);
  const g = JSON.parse(file.subarray(20, 20 + json).toString());
  const read = (accessor: number): Float32Array => {
    const a = g.accessors[accessor];
    const at = 28 + json + (g.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    const n = a.count * { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type as 'SCALAR' | 'VEC3' | 'VEC4'];
    return Float32Array.from({ length: n }, (_, i) => file.readFloatLE(at + i * 4));
  };
  const parent: number[] = [];
  g.nodes.forEach((n: { children?: number[] }, i: number) => n.children?.forEach((c) => { parent[c] = i; }));
  const id = (name: string) => g.nodes.findIndex((n: { name: string }) => n.name === name);

  const clips: Record<string, PoseTrack> = {};
  for (const a of g.animations) {
    const channels = a.channels.map((c: { sampler: number; target: { node: number; path: string } }) => ({
      ...c.target, times: read(a.samplers[c.sampler].input), values: read(a.samplers[c.sampler].output),
    }));
    const seconds = Math.max(...channels.map((c: { times: Float32Array }) => c.times.at(-1)!));
    const n = Math.ceil(seconds / (seconds > 1.1 ? 0.15 : 0.05));
    const keys = Array.from({ length: n + 1 }, (_, i) => {
      const t = (seconds * i) / n;
      const local = g.nodes.map((node: { translation?: number[]; rotation?: number[]; scale?: number[] }) => ({
        translation: new Vector3(...(node.translation ?? [0, 0, 0])),
        rotation: new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
        scale: new Vector3(...(node.scale ?? [1, 1, 1])),
      }));
      for (const c of channels) {
        let k = 0;
        while (k < c.times.length - 2 && c.times[k + 1] <= t) k++;
        const next = Math.min(k + 1, c.times.length - 1);
        const u = next === k ? 0 : Math.min(1, Math.max(0, (t - c.times[k]) / (c.times[next] - c.times[k])));
        const w = c.path === 'rotation' ? 4 : 3;
        const from = c.values.subarray(k * w, k * w + w), to = c.values.subarray(next * w, next * w + w);
        const target = local[c.node][c.path];
        if (w === 4) target.set(...from).slerp(new Quaternion(...to), u);
        else target.set(...from).lerp(new Vector3(...to), u);
      }
      const world = (node: number): Matrix4 => {
        const m = new Matrix4().compose(local[node].translation, local[node].rotation, local[node].scale);
        return parent[node] === undefined ? m : world(parent[node]).multiply(m);
      };
      return JOINTS.flatMap((joint) => {
        const [bone, up] = BONES[joint];
        const p = new Vector3(0, up, 0).applyMatrix4(world(id(bone)));
        return [p.x, p.y, p.z].map((v) => Math.round(v * 100) || 0);
      });
    });
    clips[a.name.slice(a.name.indexOf('_') + 1)] = { step: +(seconds / n).toFixed(4), keys };
  }
  return clips;
}

test('hitbox poses match the models', () => {
  const now = Object.fromEntries(ENEMY_KINDS.map((k) => [k, sample(k)])) as typeof POSES;
  if (process.env.MORRO_POSES) {
    const kinds = ENEMY_KINDS.map((k) => `  ${k}: {\n${Object.entries(now[k]).map(([name, t]) =>
      `    ${name}: { step: ${t.step}, keys: [\n${t.keys.map((r) => `      [${r.join(', ')}],`).join('\n')}\n    ] },`).join('\n')}\n  },`);
    const old = readFileSync(FILE, 'utf8');
    writeFileSync(FILE, `${old.slice(0, old.indexOf('export const POSES'))}export const POSES: Record<EnemyKind, Record<string, PoseTrack>> = {\n${kinds.join('\n')}\n};\n`);
    return;
  }
  for (const kind of ENEMY_KINDS) {
    for (const [clip, track] of Object.entries(now[kind])) {
      const have = POSES[kind][clip];
      expect(have, `${kind} ${clip} is missing: write the poses again`).toBeDefined();
      const off = Math.max(...track.keys.flatMap((row, i) => row.map((v, j) => Math.abs(v - (have.keys[i]?.[j] ?? 999)))));
      expect(off, `${kind} ${clip} moved: write the poses again`).toBeLessThan(8);
    }
  }
});
