import { expect, test, vi } from 'vitest'
import { ask, runTwoBatches } from './app.ts'

vi.mock('electron', async () => (await import('./electron.ts')).electron())

test('a key removed during a run is not used for the next batch', async () => {
  const { sent } = await runTwoBatches(() => ask('removeKey'))
  expect(sent).toBe(1)
})
