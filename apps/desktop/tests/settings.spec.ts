import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { spec } from '../../../packages/core/tests/sample-book.ts'
import { answerDialogs, capture, fitsWindow, makeBook, makeInWindow, start, test } from './app.ts'

const open = async (home: Page, section?: string) => {
  if (!home.url().endsWith('#settings')) await home.getByRole('link', { name: 'Settings' }).click()
  if (section) await home.getByRole('button', { name: section, exact: true }).click()
}

test('settings are used at once and kept for the next start', async ({ started }, info) => {
  const { app, home } = started
  const book = await makeInWindow(started, 'Trip')
  await open(home)
  await home.getByLabel('Theme').selectOption('Dark')
  await expect
    .poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    .toBe(true)
  await expect
    .poll(() => book.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches))
    .toBe(true)
  await home.getByLabel('Interface size').fill('1.5')
  await expect.poll(() => book.evaluate(() => devicePixelRatio)).toBe(1.5)
  await home.getByLabel('Units').selectOption('Centimeters')

  const folder = info.outputPath('Other books')
  await answerDialogs(app, [folder])
  await home.getByRole('button', { name: 'Change' }).click()
  await expect(home.getByText(folder)).toBeVisible()
  await makeBook(home, 'Elsewhere')
  expect(existsSync(join(folder, 'Elsewhere.pbook'))).toBe(true)

  await open(home, 'Editing')
  await home.getByLabel('Snap to grid').check()
  await home.getByLabel('Arrow-key step').fill('0')
  await home.getByLabel('Arrow-key step').fill('2.5')
  const saved = () => home.evaluate(() => window.settings.read())
  await expect.poll(async () => (await saved()).nudge).toBe(2.5)
  expect(await saved()).toMatchObject({ units: 'cm', snapToGrid: true, interfaceSize: 1.5 })
  await app.close()

  const again = await start(info)
  expect(await again.home.evaluate(() => window.settings.read())).toMatchObject({
    theme: 'dark',
    units: 'cm',
    nudge: 2.5,
    booksFolder: folder,
  })
  expect(await again.home.evaluate(() => devicePixelRatio)).toBe(1.5)
  await again.app.close()
})

test('the page may not set a folder or a wrong value itself', async ({ started: { home } }) => {
  for (const values of [{ booksFolder: '/tmp' }, { colorProfile: 'x' }, { interfaceSize: 9 }]) {
    const reply = await home.evaluate(
      (sent) =>
        window.settings.change(sent as never).then(
          () => 'changed',
          () => 'refused',
        ),
      values,
    )
    expect(reply).toBe('refused')
  }
})

test('the color profile must be a CMYK one and can be reset', async ({ started }, info) => {
  const { app, home } = started
  await open(home, 'Color')
  const wrong = info.outputPath('screen.icc')
  writeFileSync(wrong, 'words')
  await answerDialogs(app, [wrong])
  await home.getByRole('button', { name: 'Change' }).click()
  await expect(home.getByText('not a CMYK color profile')).toBeVisible()
  const profile = Buffer.alloc(200)
  profile.write('CMYK', 16)
  profile.write('acsp', 36)
  const right = info.outputPath('Coated.icc')
  writeFileSync(right, profile)
  await answerDialogs(app, [right])
  await home.getByRole('button', { name: 'Change' }).click()
  await expect(home.getByText('Coated.icc')).toBeVisible()
  expect(readFileSync(info.outputPath('data', 'print-profile.icc'))).toEqual(profile)
  await home.getByRole('button', { name: 'Use built-in' }).click()
  await expect(home.getByText('Coated.icc')).toHaveCount(0)
})

test('about copies details without private words', async ({ started }) => {
  const { app, home } = started
  await open(home, 'About')
  await expect(home.getByText(/^Version .*Made on \d{4}-\d\d-\d\d$/)).toBeVisible()
  await home.getByRole('button', { name: 'Copy diagnostic details' }).click()
  await expect(home.getByText('Copied.')).toBeVisible()
  const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
  expect(copied).toContain('Electron 45')
  expect(copied).not.toContain(process.cwd())
})

test('only listed addresses are let through, and none while offline', async ({
  browserName: _name,
}, info) => {
  const requests: string[] = []
  const server = createServer((request, reply) => {
    requests.push(request.url ?? '')
    reply.writeHead(502).end()
  })
  server.on('connect', (request, socket) => {
    requests.push(request.url ?? '')
    socket.end('HTTP/1.1 502 Refused\r\n\r\n')
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  const { port } = server.address() as AddressInfo
  const { app, home } = await start(info, { args: [`--proxy-server=127.0.0.1:${port}`] })
  const ask = () =>
    app.evaluate(async ({ session }) => {
      const addresses = [
        'https://api.anthropic.com/v1/models',
        'https://photospicker.googleapis.com/v1/sessions',
        'https://example.com/',
        'http://api.anthropic.com/',
      ]
      const replies: string[] = []
      for (const address of addresses) {
        for (const work of [fetch, session.defaultSession.fetch.bind(session.defaultSession)]) {
          replies.push(await work(address).then(() => 'loaded', String))
        }
      }
      return replies.map((reply) => reply.includes('ERR_BLOCKED_BY_CLIENT'))
    })
  expect(await ask()).toEqual([false, false, false, false, true, true, true, true])
  expect(new Set(requests)).toEqual(
    new Set(['api.anthropic.com:443', 'photospicker.googleapis.com:443']),
  )
  requests.length = 0
  await open(home, 'Privacy')
  await home.getByLabel('Work offline').check()
  await expect
    .poll(async () => (await home.evaluate(() => window.settings.read())).offline)
    .toBe(true)
  expect(await ask()).toEqual(Array.from({ length: 8 }, () => true))
  const made = await home.evaluate((choices) => window.books.create(choices), {
    spec,
    title: 'Offline',
    author: '',
  })
  expect(made.opened).toBe(true)
  expect(requests).toEqual([])
  await app.close()
  server.close()
})

for (const scale of [1, 2]) {
  test.describe(`pictures at ${scale * 100}%`, () => {
    test.use({ scale })

    test('every section of Settings', async ({ started: { app, home } }) => {
      const window = await app.browserWindow(home)
      await window.evaluate((shown) => shown.setSize(1100, 700))
      const names = ['General', 'Editing', 'Photos', 'Color', 'Storage', 'Privacy', 'About']
      for (const name of names) {
        await open(home, name)
        await expect(home.getByRole('heading', { name, exact: true })).toBeVisible()
        expect(await fitsWindow(home)).toBe(true)
        await capture(home, `settings-${name.toLowerCase()}`)
      }
      await open(home, 'General')
      await home.getByLabel('Interface size').fill('1.5')
      await expect.poll(() => home.evaluate(() => devicePixelRatio)).toBe(scale * 1.5)
      expect(await fitsWindow(home)).toBe(true)
      await capture(home, 'settings-large')
    })
  })
}
