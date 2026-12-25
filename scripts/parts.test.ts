import { expect, test } from 'vitest'
import { partProblems } from './contents.ts'
import { licenseProblems, notices, shippedPackages } from './notices.ts'

const loose = 'resources/app.asar.unpacked/node_modules'
const parts = [
  'resources/app.asar/photos/worker.js',
  'resources/app.asar/node_modules/sharp/package.json',
  `${loose}/libheif-js/libheif-wasm/libheif.js`,
  `${loose}/libheif-js/libheif-wasm/libheif.wasm`,
  `${loose}/@img/sharp-win32-x64/lib/libvips-42.dll`,
  `${loose}/@img/sharp-win32-x64/lib/libvips-cpp-8.18.8.dll`,
  `${loose}/@img/sharp-win32-x64/lib/sharp-win32-x64-0.35.6.node`,
]

test('an app with its image parts as separate files has no problems', () => {
  expect(partProblems(parts)).toEqual([])
})

test.each(parts)('%s must be there', (path) => {
  expect(partProblems(parts.filter((each) => each !== path))).toHaveLength(1)
})

test('an image part inside the archive is not a separate file', () => {
  const packed = parts.map((path) => path.replace('app.asar.unpacked', 'app.asar'))
  expect(partProblems(packed)).toHaveLength(5)
})

test('only the two named parts may be under the LGPL', () => {
  const both = 'Apache-2.0 AND LGPL-3.0-or-later'
  expect(
    licenseProblems({
      'node_modules/libheif-js': { license: 'LGPL-3.0' },
      'node_modules/@img/sharp-win32-x64': { license: both },
      'node_modules/other': { license: both },
      'node_modules/another': { license: 'LGPL-3.0-or-later' },
    }),
  ).toEqual([
    `node_modules/other has a license that does not fit: ${both}`,
    'node_modules/another has a license that does not fit: LGPL-3.0-or-later',
  ])
})

test('a part that only other systems need is not shipped', () => {
  const names = shippedPackages({
    'node_modules/image': { optionalDependencies: { mac: '1', windows: '1' } },
    'node_modules/mac': { optional: true, os: ['darwin'], dependencies: { helper: '1' } },
    'node_modules/helper': { optional: true },
    'node_modules/windows': { optional: true, os: ['win32'], dependencies: { extra: '1' } },
    'node_modules/extra': { optional: true },
  }).map(([path]) => path)
  expect(names).toEqual(['node_modules/image', 'node_modules/windows', 'node_modules/extra'])
})

test('the notices print the LGPL and GPL and link to the source of both parts', () => {
  const text = notices()
  for (const words of [
    'GNU LESSER GENERAL PUBLIC LICENSE',
    'GNU GENERAL PUBLIC LICENSE',
    'https://github.com/strukturag/libheif',
    'https://github.com/libvips/libvips',
  ]) {
    expect(text).toContain(words)
  }
})
