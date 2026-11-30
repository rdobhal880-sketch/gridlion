import { defineConfig, devices } from '@playwright/test';

/** Runs against the static export: `npm run build && npm run e2e`. Set PW_CHROME to use a local Chrome. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME, args: ['--no-sandbox'] } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'node scripts/serve-static.mjs out 4173', port: 4173, reuseExistingServer: true },
});
