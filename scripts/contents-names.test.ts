import { expect, test } from 'vitest'
import { contentProblems } from './contents.ts'

const path = 'resources/app.asar/export/worker.js'
const isNamed = (words: string) =>
  contentProblems([{ path, bytes: Buffer.from(words) }], ['/root']).some((problem) =>
    problem.includes('build machine'),
  )

test('a longer word that begins like a build folder is not that folder', () => {
  expect(isNamed('<rootfiles></rootfiles>')).toBe(false)
  expect(isNamed('</rootfiles> "/root/book"')).toBe(true)
  expect(isNamed("open('/root')")).toBe(true)
  expect(isNamed('/root')).toBe(true)
})
