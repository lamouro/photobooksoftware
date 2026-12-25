import { expect, test, vi } from 'vitest'
import { ask, runTwoBatches } from './app.ts'

vi.mock('electron', async () => (await import('./electron.ts')).electron())

test('a limit lowered below what is already spent stops a run after the current batch', async () => {
  const result = await runTwoBatches(() => ask('change', { limit: 0.1 }))
  expect(result).toEqual({ sent: 1, ending: 'limit', kept: 8 })
})
