import { rmSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { setUp } from './desk.ts'

test('photos that were added still reach the book when a later step fails on this PC', async () => {
  const names = Array.from({ length: 30 }, (_, index) => `IMG_${index}.jpg`)
  const { run, unpackIn } = await setUp(names)
  let isBlocked = false
  const reached: (string | undefined)[] = []
  const keep = async (work: ReturnType<typeof run>) => {
    const result = await work.catch(() => null)
    reached.push(...(result?.summary.lastPhotos ?? []).map(({ name }) => name))
  }
  await keep(
    run(() => {
      if (isBlocked) return
      isBlocked = true
      queueMicrotask(() => {
        rmSync(unpackIn, { recursive: true })
        writeFileSync(unpackIn, '')
      })
    }),
  )
  rmSync(unpackIn, { recursive: true, force: true })
  await keep(run())
  expect(new Set(reached).size).toBe(30)
})
