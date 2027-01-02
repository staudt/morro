// Run the route report through the same module loader as the benchmark.
import { createServer } from 'vite';

const server = await createServer({
  configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
  cacheDir: 'node_modules/.vite-raid-routes', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
try {
  (await server.ssrLoadModule('/tools/raidRoutes.ts')).run();
} finally {
  await server.close();
}
