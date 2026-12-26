import { expect, test } from 'vitest'
import { poppler } from './inspector.ts'

test('a tool that is missing or not from Poppler gives nothing', () => {
  expect(poppler('no-such-tool', '-v')).toBeNull()
  expect(poppler(process.execPath, '-e', 'console.log(1)')).toBeNull()
})
