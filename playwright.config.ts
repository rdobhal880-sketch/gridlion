import { defineConfig, devices } from '@playwright/test';

/** Runs against the production server: `npm run build && npm run e2e`. Set PW_CHROME to use a local Chrome. */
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
  webServer: { command: 'npx next start -p 4173', port: 4173, reuseExistingServer: true, env: { GRIDLION_EXTRA_CODES: 'E2E-PASS-77' } },
});
