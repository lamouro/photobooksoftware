import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'apps/desktop/tests',
  testMatch: '**/*.spec.ts',
  outputDir: 'test-results',
  timeout: 60_000,
  globalTimeout: 1_200_000,
  workers: 1,
  forbidOnly: true,
  reporter: 'list',
})
