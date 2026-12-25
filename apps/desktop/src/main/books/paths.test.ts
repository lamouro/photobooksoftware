import { expect, test } from 'vitest'
import { fileNameFor } from './paths.ts'

test('a long title is never cut inside a character', () => {
  for (const start of [98, 99, 100]) {
    const name = fileNameFor(`${'a'.repeat(start)}\u{20BB7}\u{20BB7}`)
    expect(name.isWellFormed()).toBe(true)
    expect(name.startsWith('a'.repeat(start))).toBe(true)
  }
})
