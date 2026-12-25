import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { fileFor, isLocal } from './files.ts'

const root = resolve('/app/renderer')

test('finds files inside the app', () => {
  expect(fileFor(root, 'app://photobook/assets/a%20b.js')).toBe(join(root, 'assets', 'a b.js'))
})

test.each([
  'app://photobook/..%2f..%2fsecret',
  'app://photobook/..%5c..%5csecret'.replaceAll(
    '%5c',
    process.platform === 'win32' ? '%5c' : '%2f',
  ),
  'app://photobook/%2e%2e%2frenderer-other/a.js',
  'app://photobook/%00',
  'app://photobook/%zz',
  'app://elsewhere/index.html',
])('refuses %s', (url) => {
  expect(fileFor(root, url)).toBeUndefined()
})

test.each(['https://example.com/', 'app://photobook.example.com/', 'file:///index.html', ''])(
  '%s is not the app',
  (url) => {
    expect(isLocal(url)).toBe(false)
  },
)
