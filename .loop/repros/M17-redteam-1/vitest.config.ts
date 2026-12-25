import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  cacheDir: fileURLToPath(new URL('.cache', import.meta.url)),
  oxc: { jsx: { runtime: 'automatic' } },
  test: { include: ['.loop/repros/M17-redteam-1/*.case.{ts,tsx}'] },
})
