import { globSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { temporaryFolder } from '../../tests/books/testing.ts'
import { defaultSettings } from '../shared/settings.ts'
import { mayLeave } from './addresses.ts'
import { copyColorProfile } from './color-profile.ts'
import { Log } from './log.ts'
import { SettingsStore } from './settings.ts'

test('settings start with the defaults of the plan', () => {
  expect(new SettingsStore(join(temporaryFolder(), 'none.json')).current).toEqual({
    units: 'in',
    theme: 'system',
    interfaceSize: 1,
    booksFolder: null,
    showGuides: true,
    snapToGuides: true,
    snapToObjects: true,
    snapToGrid: false,
    nudge: 1,
    autoEnhance: false,
    skipDuplicates: true,
    colorProfile: null,
    cacheLimit: 2,
    offline: false,
  })
})

test('settings are kept, and a wrong value falls back without losing the others', () => {
  const path = join(temporaryFolder(), 'settings.json')
  new SettingsStore(path).change({ theme: 'dark', offline: true })
  expect(new SettingsStore(path).current).toMatchObject({ theme: 'dark', offline: true })
  writeFileSync(path, JSON.stringify({ theme: 'pink', interfaceSize: 9, units: 'cm', extra: 1 }))
  expect(new SettingsStore(path).current).toEqual({ ...defaultSettings, units: 'cm' })
  writeFileSync(path, '{"theme": "dar')
  expect(new SettingsStore(path).current).toEqual(defaultSettings)
})

test('only the listed addresses may be reached', () => {
  const allowed = [
    'https://api.anthropic.com/v1/messages',
    'https://oauth2.googleapis.com/token',
    'https://photospicker.googleapis.com/v1/sessions',
    'https://lh3.googleusercontent.com/ppa/abc=d',
  ]
  const refused = [
    'https://example.com/',
    'http://api.anthropic.com/v1/messages',
    'https://api.anthropic.com:8443/',
    'https://api.anthropic.com.example.com/',
    'https://example.com/api.anthropic.com',
    Object.assign(new URL('https://api.anthropic.com/'), { username: 'someone' }).href,
    'https://evil.googleusercontent.com/',
    'https://storage.googleapis.com/',
    'wss://api.anthropic.com/',
    'ftp://api.anthropic.com/',
    'http://127.0.0.1/',
    'data:text/plain,hello',
  ]
  expect(allowed.filter((address) => !mayLeave(address))).toEqual([])
  expect(refused.filter(mayLeave)).toEqual([])
})

test('nothing in the app reaches the network past the address list', () => {
  const root = join(import.meta.dirname, '../../../..')
  const files = globSync('{apps,packages}/*/src/**/*.{ts,tsx}', { cwd: root }).filter(
    (file) => !file.includes('.test.'),
  )
  expect(files.length).toBeGreaterThan(50)
  const signIn = join('apps', 'desktop', 'src', 'main', 'google', 'loopback.ts')
  const phone = join('apps', 'desktop', 'src', 'main', 'phone', 'server.ts')
  expect(files).toEqual(expect.arrayContaining([signIn, phone]))
  const direct =
    /from '(?:node:)?(?:https?|http2|net|tls|dgram|dns)(?:\/promises)?'|\b(?:WebSocket|EventSource|XMLHttpRequest|RTCPeerConnection)\b|setProxy|net\.request/
  expect(
    files.filter((file) => direct.test(readFileSync(join(root, file), 'utf8'))).toSorted(),
  ).toEqual([signIn, phone])
})

test('the log keeps what happened and where, never the words of an error', () => {
  const folder = temporaryFolder()
  const log = new Log(folder)
  const key = ['sk', 'ant', 'secret'].join('-')
  try {
    JSON.parse(`{"caption": Dear ${key}`)
  } catch (error) {
    log.write('Unexpected error', error)
  }
  log.write(
    'Request failed: x',
    Object.assign(new Error(['C:', 'Users', 'Someone'].join('\\')), { code: 'EPERM' }),
  )
  log.write('Odd', 'a caption')
  const text = readFileSync(join(folder, 'app.log'), 'utf8')
  expect(text).toContain('Unexpected error | SyntaxError')
  expect(text).toContain('EPERM')
  expect(text).toContain('settings.test.ts:')
  for (const secret of [key, 'Dear', 'caption', 'Users', 'Someone', import.meta.dirname]) {
    expect(text).not.toContain(secret)
  }
})

test('the logs stay under 10 MB together', () => {
  const folder = temporaryFolder()
  const log = new Log(folder)
  for (let count = 0; count < 13; count += 1) log.write('x'.repeat(1_000_000))
  const sizes = readdirSync(folder).map((name) => statSync(join(folder, name)).size)
  expect(sizes).toHaveLength(2)
  expect(sizes.reduce((sum, size) => sum + size)).toBeLessThanOrEqual(10_000_000)
})

test('only a CMYK color profile is accepted', async () => {
  const folder = temporaryFolder()
  const [from, to] = [join(folder, 'from.icc'), join(folder, 'to.icc')]
  const profile = Buffer.alloc(200)
  profile.write('acsp', 36)
  profile.write('RGB ', 16)
  writeFileSync(from, profile)
  expect(await copyColorProfile(from, to)).toBe(false)
  writeFileSync(from, 'short')
  expect(await copyColorProfile(from, to)).toBe(false)
  expect(await copyColorProfile(join(folder, 'missing.icc'), to)).toBe(false)
  profile.write('CMYK', 16)
  writeFileSync(from, profile)
  expect(await copyColorProfile(from, to)).toBe(true)
  expect(readFileSync(to)).toEqual(profile)
})
