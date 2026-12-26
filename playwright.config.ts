import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  use: { baseURL: 'http://localhost:4173', channel: process.env.CI ? 'chromium' : 'chrome' },
  webServer: {
    command: 'npm run preview -- --host localhost --strictPort',
    url: 'http://localhost:4173',
  },
})
