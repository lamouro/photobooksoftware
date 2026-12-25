import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { readText } from '@photobook/text'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { word } from '../../../../packages/layouts/tests/import-samples.ts'
import { writeZip } from '../../../../packages/photos/tests/zips.ts'
import { readChosen } from './text-files.ts'

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'texts-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

function written(name: string, content: Buffer | string): string {
  const path = join(folder, name)
  writeFileSync(path, content)
  return path
}
const partsOf = (body: string) => {
  const file = word(body)
  if (file.kind !== 'word') throw new Error('Not a Word file')
  return Object.fromEntries(
    Object.entries(file.parts).map(([name, bytes]) => [name, Buffer.from(bytes)]),
  )
}

function lyingZip(name: string, claimed: number): Buffer {
  const packed = deflateRawSync(Buffer.alloc(1024))
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(8, 8)
  local.writeUInt32LE(packed.length, 18)
  local.writeUInt32LE(claimed, 22)
  local.writeUInt16LE(name.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 6)
  central.writeUInt16LE(8, 10)
  central.writeUInt32LE(packed.length, 20)
  central.writeUInt32LE(claimed, 24)
  central.writeUInt16LE(name.length, 28)
  const start = Buffer.concat([local, Buffer.from(name), packed])
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length + name.length, 12)
  end.writeUInt32LE(start.length, 16)
  return Buffer.concat([start, central, Buffer.from(name), end])
}

test('a Word file is read from its zip, and only the parts that matter', async () => {
  const path = await writeZip(join(folder, 'a.docx'), {
    ...partsOf('<w:p><w:r><w:t>Hello</w:t></w:r></w:p>'),
    'word/vbaProject.bin': 'macro',
  })
  const chosen = await readChosen(path)
  if ('problem' in chosen || chosen.file.kind !== 'word') throw new Error('Not read')
  expect(chosen.name).toBe('a.docx')
  expect(Object.keys(chosen.file.parts)).not.toContain('word/vbaProject.bin')
  expect(readText(chosen.file).paragraphs[0]?.runs).toEqual([{ text: 'Hello' }])
})

test('rtf and text files are told apart by what is in them', async () => {
  expect(await readChosen(written('a.txt', 'Hello'))).toMatchObject({ file: { kind: 'plain' } })
  expect(await readChosen(written('b.doc', '{\\rtf1 Hello}'))).toMatchObject({
    file: { kind: 'rtf' },
  })
})

test.each([
  ['an old Word file', 'a.doc', Buffer.from('d0cf11e0a1b11ae1', 'hex'), 'old'],
  ['something else', 'a.exe', Buffer.from('MZ hello'), 'unknown'],
  ['a broken zip', 'a.docx', Buffer.from('PK\u0003\u0004 broken'), 'unreadable'],
  ['a part that says it is huge', 'a.docx', lyingZip('word/a.xml', 0x7fffffff), 'unreadable'],
  ['a part larger than it says', 'a.docx', lyingZip('word/a.xml', 8), 'unreadable'],
  ['a part smaller than it says', 'a.docx', lyingZip('word/a.xml', 4096), 'unreadable'],
  ['a way out of the folder', 'a.docx', lyingZip('../../word/a.xml', 1024), 'unreadable'],
])('%s is refused', async (_name, name, content, problem) => {
  expect(await readChosen(written(name, content))).toEqual({ problem })
})

test('a file that is gone is refused', async () => {
  expect(await readChosen(join(folder, 'gone.txt'))).toEqual({ problem: 'unreadable' })
})
