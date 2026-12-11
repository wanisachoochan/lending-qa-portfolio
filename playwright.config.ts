import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3100);
const baseURL = process.env.BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'results/junit.xml' }],
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'api', testDir: 'tests/api' },
    { name: 'contract', testDir: 'tests/contract' },
    { name: 'ui', testDir: 'tests/ui', use: { ...devices['Desktop Chrome'] } },
  ],
  // Starts the API before the tests unless BASE_URL points at an environment that is already running.
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'npm start',
        url: `${baseURL}/health`,
        env: { PORT: String(PORT) },
        reuseExistingServer: !process.env.CI,
      },
});
