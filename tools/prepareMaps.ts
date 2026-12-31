import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createServer, type Plugin } from 'vite';
import type * as Bake from '../src/bake/bake';
import type * as Maps from '../src/data/maps';
import type * as Pack from '../src/core/pack';

const ID = 'virtual:prepared-maps', FOLDER = 'prepared';
/** Finished data, by map and by what it was made from. Safe to delete. */
const CACHE = 'node_modules/.cache/prepared-maps';
/** The code that decides what comes out. */
const CODE = ['src/world', 'src/bake', 'src/render/mapMesh.ts', 'src/core/pack.ts'];

type Load = (path: string) => Promise<Record<string, unknown>>;
const md5 = (...parts: (string | Uint8Array)[]) => parts.reduce((h, p) => h.update(p), createHash('md5')).digest('hex').slice(0, 12);

/** Only does the work when the map's solids or the code have changed: moving a lamp, a find or an enemy costs nothing. */
async function dataOf(name: Maps.MapName, root: string, load: Load): Promise<{ hash: string; bytes: Buffer }> {
  const { compileNamed, prepare, SETTINGS } = await load('/src/bake/bake.ts') as unknown as typeof Bake;
  const { pack } = await load('/src/core/pack.ts') as unknown as typeof Pack;
  const map = compileNamed(name);
  const code = CODE.flatMap((p) => (p.endsWith('.ts') ? [p] : readdirSync(join(root, p)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).sort().map((f) => `${p}/${f}`)));
  const hash = md5(JSON.stringify(map.solids), SETTINGS, ...code.map((f) => readFileSync(join(root, f))));
  const folder = join(root, CACHE), file = join(folder, `${name}-${hash}.bin`);
  if (existsSync(file)) return { hash, bytes: readFileSync(file) };
  const t = performance.now(), bytes = gzipSync(pack(prepare(map)));
  console.log(`Prepared map ${name}: ${Math.round(performance.now() - t)} ms, ${Math.round(bytes.length / 1024)} KB`);
  mkdirSync(folder, { recursive: true });
  for (const old of readdirSync(folder)) if (old.startsWith(`${name}-`)) rmSync(join(folder, old));
  writeFileSync(file, bytes);
  return { hash, bytes };
}

/** Works out the slow part of every map: once for a build, and in development whenever the page asks for one that has changed. */
export function prepareMaps(): Plugin {
  let root = '', building = false;
  const files: Record<string, string> = {};
  const list = async (load: Load) => Object.keys((await load('/src/data/maps/index.ts') as unknown as typeof Maps).MAPS) as Maps.MapName[];
  return {
    name: 'prepare-maps',
    configResolved(config) {
      root = config.root;
      building = config.command === 'build';
    },
    async buildStart() {
      if (!building) return;
      const server = await createServer({
        root, configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
        cacheDir: 'node_modules/.vite-prepare', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      });
      try {
        const load: Load = (path) => server.ssrLoadModule(path);
        for (const name of await list(load)) {
          const { hash, bytes } = await dataOf(name, root, load);
          files[name] = `${FOLDER}/${name}-${hash}.bin`;
          this.emitFile({ type: 'asset', fileName: files[name], source: bytes });
        }
      } finally {
        await server.close();
      }
    },
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load(id) {
      if (id !== `\0${ID}`) return;
      // In development every name leads to the server below.
      return building ? `export default ${JSON.stringify(files)}` : `export default new Proxy({}, { get: (_, name) => '${FOLDER}/' + String(name) + '.bin' })`;
    },
    configureServer(server) {
      const load: Load = (path) => server.ssrLoadModule(path);
      server.middlewares.use(async (req, res, next) => {
        const name = new RegExp(`/${FOLDER}/(\\w+)\\.bin`).exec(req.url ?? '')?.[1];
        if (!name) return next();
        try {
          if (!(await list(load)).includes(name as Maps.MapName)) return next();
          const { bytes } = await dataOf(name as Maps.MapName, root, load);
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-store');
          res.end(bytes);
        } catch (e) {
          next(e);
        }
      });
    },
  };
}
