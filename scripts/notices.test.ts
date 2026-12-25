import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { isAllowed, licenseProblems, lockedPackages, shippedPackages } from './notices.ts'

test.each([
  'MIT',
  'Apache-2.0',
  '(MIT OR GPL-3.0-only)',
  'Apache-2.0 AND LGPL-3.0-or-later',
  'GPL-2.0-only OR MIT AND ISC',
  '(MIT OR GPL-3.0-only) AND (ISC OR GPL-2.0-only)',
  '((MIT AND ISC) OR GPL-3.0-only)',
])('%s fits', (license) => {
  expect(isAllowed(license)).toBe(true)
})

test.each([
  'GPL-3.0-only',
  'AGPL-3.0-or-later',
  'MIT AND GPL-3.0-only',
  '(MIT OR ISC) AND GPL-3.0-only',
  '(MIT OR ISC) AND (GPL-3.0-only OR GPL-2.0-only)',
  '((MIT OR ISC) AND (GPL-3.0-only OR AGPL-3.0-only))',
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

test('axe-core stays a test part, because its license may not ship', () => {
  const packages = lockedPackages()
  expect(shippedPackages(packages).filter(([path]) => path.endsWith('/axe-core'))).toEqual([])
  const { dev: _dev, ...shipped } = packages['node_modules/axe-core']!
  expect(licenseProblems({ 'node_modules/axe-core': shipped })).toHaveLength(1)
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

test.each(['build.ts', 'dist.ts'])(
  '%s stops at a part with an unfit license',
  (script) => {
    const folder = mkdtempSync(join(tmpdir(), 'license-'))
    const packages = { 'node_modules/copyleft': { license: 'GPL-3.0-only' } }
    writeFileSync(join(folder, 'package-lock.json'), JSON.stringify({ packages }))
    const { status, stderr } = spawnSync(process.execPath, [resolve('scripts', script)], {
      cwd: folder,
      encoding: 'utf8',
    })
    rmSync(folder, { recursive: true, force: true })
    expect(status).toBe(1)
    expect(stderr).toContain('node_modules/copyleft has a license that does not fit: GPL-3.0-only')
  },
  30_000,
)
