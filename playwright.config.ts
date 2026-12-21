import { defineConfig, devices } from '@playwright/test';

// End-to-end checks run against the production build (`npm run build` first),
// served by `vite preview`, in Chromium and in WebKit (the engine behind iPad Safari).
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'ipad-webkit',
      use: { ...devices['iPad (gen 7) landscape'], viewport: { width: 1180, height: 820 } },
    },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1180, height: 820 },
        hasTouch: true,
        // Optional: point at an already installed Chromium where downloads are blocked.
        launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
      },
    },
  ],
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: !process.env.CI,
  },
});
