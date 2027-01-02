import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5188';

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 60_000,
  use: {
    baseURL,
    // GitHub has no graphics card. Low draws Rio in a quarter of the time, and a test that waits for frames doesn't run out of it.
    storageState: {
      cookies: [],
      origins: [{ origin: baseURL, localStorage: [{ name: 'morro.settings.v1', value: JSON.stringify({ quality: 'low' }) }] }],
    },
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5188 --bypass-lock',
    url: baseURL,
    reuseExistingServer: false,
  },
});
