import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  cacheDir: fileURLToPath(new URL('.cache', import.meta.url)),
  test: { include: ['.loop/repros/M8-redteam-1/*.case.ts'], css: { include: /tokens\.css/ } },
})
