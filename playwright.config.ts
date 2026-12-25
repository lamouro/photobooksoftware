import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'apps/desktop/tests',
  testMatch: '**/*.spec.ts',
  outputDir: 'test-results',
  timeout: 60_000,
  globalTimeout: 600_000,
  forbidOnly: true,
  reporter: 'list',
})
