import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { type ChangeFont, renameFont } from '../../tests/fonts.ts'
import { InstalledFonts } from './installed-fonts.ts'

const bundled = 'packages/text/fonts'
let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'fonts-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const renamed = (from: string, to: string, change?: ChangeFont) =>
  renameFont(join(bundled, from), folder, to, change)

test('installed fonts are listed with their weight, slant and whether they may be embedded', async () => {
  renamed('alice/Alice-Regular.ttf', 'Beach')
  renamed('alice/Alice-Regular.ttf', 'Atlas', (bytes, os2) => {
    bytes.writeUInt16BE(700, os2 + 4)
    bytes.writeUInt16BE(2, os2 + 8)
    bytes.writeUInt16BE(1, os2 + 62)
  })
  cpSync(join(bundled, 'lato/Lato-Regular.ttf'), join(folder, 'lato.ttf'))
  writeFileSync(join(folder, 'broken.ttf'), readFileSync(join(folder, 'lato.ttf')).subarray(0, 200))
  writeFileSync(join(folder, 'empty.otf'), '')
  writeFileSync(join(folder, 'notes.txt'), 'notes')
  const fonts = new InstalledFonts([join(folder, 'missing'), folder])
  const faces = await fonts.faces()
  expect(faces).toEqual([
    { family: 'Atlas', weight: 700, italic: true, noEmbedding: true, file: 'installed/0' },
    { family: 'Beach', weight: 400, italic: false, file: 'installed/1' },
  ])
  expect(await fonts.read('installed/1')).toEqual(readFileSync(join(folder, 'Beach.TTF')))
  expect(fonts.path('installed/9')).toBeUndefined()
  await expect(fonts.read('../secrets')).rejects.toThrow('not installed')
})
