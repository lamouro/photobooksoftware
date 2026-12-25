import { expect, test } from 'vitest'
import { product } from '../packages/core/src/index.ts'
import { contentProblems } from './contents.ts'

const program = (machine: number) => {
  const bytes = Buffer.alloc(0x100)
  bytes.write('MZ')
  bytes.writeUInt32LE(0x80, 0x3c)
  bytes.write('PE\0\0', 0x80, 'latin1')
  bytes.writeUInt16LE(machine, 0x84)
  return bytes
}
const windows = program(0x8664)
const text = Buffer.from('text')
const clean = [
  { path: `${product.name}.exe`, bytes: windows },
  { path: 'ffmpeg.dll', bytes: windows },
  { path: 'LICENSES.chromium.html', bytes: text },
  { path: 'resources/LICENSE.txt', bytes: text },
  { path: 'resources/THIRD-PARTY-NOTICES.txt', bytes: text },
  { path: 'resources/book.ico', bytes: text },
  { path: 'resources/app.asar/package.json', bytes: text },
  { path: 'resources/app.asar/main/index.js', bytes: text },
  { path: 'resources/app.asar/preload/index.cjs', bytes: text },
  { path: 'resources/app.asar/renderer/index.html', bytes: text },
]
const check = (path: string, bytes = text) =>
  contentProblems([...clean, { path, bytes }], ['/builds/photobook'])

test('a clean app has no problems', () => {
  expect(contentProblems(clean, ['/builds/photobook'])).toEqual([])
})

test.each(clean.map(({ path }) => path))('%s must be there', (path) => {
  expect(
    contentProblems(
      clean.filter((file) => file.path !== path),
      [],
    ),
  ).toEqual([`${path} is missing`])
})

test.each([
  'resources/app.asar/renderer/assets/index.js.map',
  'resources/app.asar/main/index.ts',
  'resources/app.asar/renderer/Home.tsx',
  'resources/app.asar/docs/plan/00-overview.md',
  'resources/app.asar/.loop/config.json',
  'resources/app.asar/.claude/settings.json',
  'resources/app.asar/.env',
  'resources/app.asar/tests/home.js',
  'resources/app.asar/node_modules/some-part/test/index.js',
  'resources/app.asar/node_modules/some-part/index.test.js',
  'resources/app.asar/package-lock.json',
  'resources/app.asar/vite.config.js',
  'README.md',
])('%s is a developer file', (path) => {
  expect(check(path)).toEqual([`${path} is a developer file`])
})

test.each([
  ['a Linux part', Buffer.from('7f454c46020101', 'hex')],
  ['a Mac part', Buffer.from('cffaedfe07000001', 'hex')],
  ['a text file under a program name', text],
  ['an empty file', Buffer.alloc(0)],
])('%s is refused', (_name, bytes) => {
  const path = 'resources/app.asar.unpacked/node_modules/part/part.node'
  expect(check(path, bytes)).toEqual([`${path} is not a Windows binary`])
})

test('a Linux part is found under any name', () => {
  const path = 'resources/app.asar/node_modules/part/libpart.so.42'
  expect(check(path, Buffer.from('7f454c46020101', 'hex'))).toEqual([
    `${path} is not a Windows binary`,
  ])
})

test.each([
  ['32-bit', 0x14c],
  ['ARM', 0xaa64],
])('a %s Windows part is refused', (_name, machine) => {
  expect(check('extra.dll', program(machine))).toEqual(['extra.dll is not for 64-bit Windows'])
})

test('a 64-bit Windows part is accepted', () => {
  expect(check('resources/app.asar.unpacked/node_modules/part/part.node', windows)).toEqual([])
})

test('build machine folders are found', () => {
  const path = 'resources/app.asar/renderer/assets/index.js'
  expect(check(path, Buffer.from('"/builds/photobook/apps"'))).toEqual([
    `${path} names a folder on the build machine`,
  ])
})
