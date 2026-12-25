import { spawnSync } from 'node:child_process'
import { createBook, includedProfiles, makeSpec } from '@photobook/core'
import { isBook } from '../../../packages/core/src/valid.ts'
import { describeBook } from '@photobook/render/check'
import { Fonts } from '@photobook/text'

const size = 400_000
const profile = { ...includedProfiles[0]!, exportedPage: { width: size, height: size } }
const plain = createBook(makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile }))
const color = { space: 'rgb' as const, r: 10, g: 10, b: 200 }
const background = { kind: 'pattern' as const, pattern: 'dots', colors: [color, color] }
const book = { ...plain, pages: plain.pages.map((page) => ({ ...page, background })) }

if (process.argv[2] === 'check') {
  if (isBook(book)) describeBook(book, new Fonts())
  process.exit(0)
}
const { status, signal } = spawnSync(
  process.execPath,
  ['--max-old-space-size=2048', import.meta.filename, 'check'],
  { timeout: 60_000, stdio: 'ignore' },
)
console.log(status === 0 ? 'the check ended' : `the check died: ${status} ${signal}`)
process.exit(status === 0 ? 0 : 1)
