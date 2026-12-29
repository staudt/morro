import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:5188',
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5188 --bypass-lock',
    url: 'http://127.0.0.1:5188',
    reuseExistingServer: false,
  },
});
