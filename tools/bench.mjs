// Runs tools/bench.ts in Node. The sources import each other the way Vite resolves them, which Node alone can't.
import { createServer } from 'vite';

const server = await createServer({
  configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
  // A cache of its own, so it can run beside the dev server.
  cacheDir: 'node_modules/.vite-bench', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
try {
  await (await server.ssrLoadModule('/tools/bench.ts')).run();
} finally {
  await server.close();
}
