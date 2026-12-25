import { expect, test } from 'vitest'
import { setUp } from './desk.ts'

test('a picked photo with a very long name does not stop the others', async () => {
  const long = `${'a'.repeat(248)}.jpg`
  const { run } = await setUp(['one.jpg', long, 'two.jpg'])
  const { summary } = await run()
  const told = [
    ...summary.lastPhotos.map(({ name }) => name),
    ...summary.skipped.map(({ name }) => name),
  ]
  expect(told).toHaveLength(3)
})
