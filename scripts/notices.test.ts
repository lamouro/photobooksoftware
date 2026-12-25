import { expect, test } from 'vitest'
import { isAllowed, licenseProblems, shippedPackages } from './notices.ts'

test.each([
  'MIT',
  'Apache-2.0',
  '(MIT OR GPL-3.0-only)',
  'Apache-2.0 AND LGPL-3.0-or-later',
  'GPL-2.0-only OR MIT AND ISC',
])('%s fits', (license) => {
  expect(isAllowed(license)).toBe(true)
})

test.each([
  'GPL-3.0-only',
  'AGPL-3.0-or-later',
  'MIT AND GPL-3.0-only',
  '(MIT OR ISC) AND GPL-3.0-only',
  'SEE LICENSE IN LICENSE.md',
  'UNLICENSED',
  '',
])('%s does not fit', (license) => {
  expect(isAllowed(license)).toBe(false)
})

test('a shipped part with an unfit or missing license is named', () => {
  expect(
    licenseProblems({
      '': {},
      'node_modules/fine': { license: 'MIT' },
      'node_modules/copyleft': { license: 'GPL-3.0-only' },
      'apps/desktop/node_modules/silent': {},
      'node_modules/tool': { license: 'GPL-3.0-only', dev: true },
    }),
  ).toEqual([
    'node_modules/copyleft has a license that does not fit: GPL-3.0-only',
    'apps/desktop/node_modules/silent has a license that does not fit: none',
  ])
})

test('only parts for 64-bit Windows count as shipped', () => {
  const names = shippedPackages({
    'node_modules/any': {},
    'node_modules/linux': { os: ['linux'], cpu: ['x64'] },
    'node_modules/arm': { os: ['win32'], cpu: ['arm64'] },
    'node_modules/windows': { os: ['win32'], cpu: ['x64'] },
    'node_modules/not-mac': { os: ['!darwin'] },
    'node_modules/not-windows': { os: ['!win32'] },
    'packages/core': {},
  }).map(([path]) => path)
  expect(names).toEqual(['node_modules/any', 'node_modules/windows', 'node_modules/not-mac'])
})
