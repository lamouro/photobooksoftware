import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  _electron,
  type ElectronApplication,
  expect,
  type Page,
  type TestInfo,
} from '@playwright/test'
import jsQR from 'jsqr'
import sharp from 'sharp'
import type { PhoneBridge } from '../src/shared/phone.ts'
import { capture, closeWindow, fitsWindow, makeInWindow, shoot, test as base } from './app.ts'
import { choose } from './reach.ts'

declare global {
  interface Window {
    phone: PhoneBridge
  }
}

const homeAddress = '192.168.77.5'
const heic = resolve('packages/photos/samples/1200x900-turn3-8bit-srgb.heic')

async function joinHomeNetwork(app: ElectronApplication, addresses: string[]): Promise<void> {
  await app.evaluate((_modules, mine) => {
    const os = process.getBuiltinModule('node:os')
    const net = process.getBuiltinModule('node:net')
    os.networkInterfaces = () =>
      Object.fromEntries(
        mine.map((address, index) => [
          index ? `Ethernet ${index}` : 'Wi-Fi',
          [
            {
              address,
              cidr: `${address}/0`,
              netmask: '255.255.255.0',
              family: 'IPv4',
              internal: false,
              mac: '',
            },
          ],
        ]),
      )
    process.getBuiltinModule('node:module').syncBuiltinESMExports()
    const server = net.Server.prototype as { listen: (this: void) => void }
    server.listen = new Proxy(server.listen, {
      apply: (listen, from, [port]: unknown[]) => Reflect.apply(listen, from, [port, '127.0.0.1']),
    })
  }, addresses)
}

const test = base.extend<{ phone: (link: string) => Promise<Page> }>({
  phone: async ({ scale }, use, info) => {
    const opened: ElectronApplication[] = []
    await use(async (link) => {
      const device = await _electron.launch({
        args: [
          ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
          `--user-data-dir=${info.outputPath(`phone-${opened.length}`)}`,
          `--force-device-scale-factor=${scale}`,
          `--host-resolver-rules=MAP ${homeAddress} 127.0.0.1`,
          '--no-proxy-server',
          'apps/desktop/tests/phone/phone.cjs',
        ],
        colorScheme: null,
      })
      opened.push(device)
      const page = await device.firstWindow()
      await page.goto(link)
      return page
    })
    for (const device of opened) await device.close()
  },
})

async function openDialog(book: Page) {
  await book
    .getByRole('toolbar')
    .or(book.getByLabel('Photos', { exact: true }))
    .first()
    .waitFor()
  await choose(book, 'Other ways to add', 'Add from a phone')
  return book.getByRole('dialog', { name: 'Add from a phone' })
}

async function scan(book: Page): Promise<string> {
  const picture = book.getByRole('img', { name: 'Code to scan with the phone' })
  await expect(picture).toBeVisible()
  const { data, info } = await sharp(await picture.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const found = jsQR(new Uint8ClampedArray(data), info.width, info.height)
  if (!found) throw new Error('The code could not be read')
  return found.data
}

const leftOver = (info: TestInfo) => {
  const folder = info.outputPath('data', 'Unpacked')
  return existsSync(folder) ? readdirSync(folder) : []
}

test('photos come from a phone that scans the code, HEIC untouched, until the window closes', async ({
  started,
  phone,
}, info) => {
  const { app } = started
  await joinHomeNetwork(app, [homeAddress])
  const book = await makeInWindow(started, 'Trip')
  const dialog = await openDialog(book)
  await expect(dialog.getByText('Windows may ask whether Photo Book may use')).toBeVisible()
  await expect(dialog.getByRole('img')).toHaveCount(0)
  await capture(book, 'phone-before')
  await dialog.getByRole('button', { name: 'Show the code' }).click()
  await expect(dialog.getByText('Waiting for a phone')).toBeVisible()
  for (const colorScheme of ['light', 'dark'] as const) {
    await book.emulateMedia({ colorScheme })
    expect(await scan(book)).toContain(`http://${homeAddress}:`)
  }
  await book.emulateMedia({ colorScheme: null })
  await capture(book, 'phone-code')
  expect(await fitsWindow(book)).toBe(true)

  const link = await scan(book)
  const page = await phone(link)
  await expect(dialog.getByText('Phone connected.')).toBeVisible()
  await capture(page, 'phone-page')
  const [first = '', second = ''] = await shoot(info.outputPath('roll'), 2)
  const live = info.outputPath('IMG_0001.HEIC')
  copyFileSync(heic, live)
  const words = info.outputPath('words.jpg')
  writeFileSync(words, 'These are words, not a photo')
  await page.setInputFiles('input', [first, live, words, second])
  await expect(page.getByText('3 photos copied. Choose more, or close this page.')).toBeVisible()
  await expect(page.getByText('words.jpg is not a photo.')).toBeVisible()
  await capture(page, 'phone-page-done')
  expect(await fitsWindow(page)).toBe(true)
  await expect(dialog.getByText('Phone connected. 3 photos copied. 1 left out.')).toBeVisible()
  await capture(book, 'phone-copied')
  await expect(
    book.getByRole('listbox', { name: '3 photos', exact: true, includeHidden: true }),
  ).toBeVisible()
  await page.reload()
  await page.setInputFiles('input', [first])
  await expect(page.getByText('1 photo copied.')).toBeVisible()

  const other = await phone(link)
  await expect(other.getByText('This link was already used.')).toBeVisible()

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(book.getByText(/3 added, 1 already here, 1 couldn’t be read/)).toBeVisible()
  await page.setInputFiles('input', [second])
  await expect(page.getByText('The PC can’t be reached.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  await capture(page, 'phone-page-closed')
  await expect.poll(() => leftOver(info)).toEqual([])

  const photos = await book.evaluate(async () =>
    Object.values((await window.books.current())!.book.photos).map(
      ({ name, sourceKind, sourcePath, fingerprint }) => ({
        name,
        sourceKind,
        sourcePath,
        fingerprint,
      }),
    ),
  )
  expect(photos.every((each) => each.sourceKind === 'phone' && each.sourcePath === null)).toBe(true)
  expect(photos.find(({ name }) => name === 'IMG_0001.HEIC')?.fingerprint).toBe(
    createHash('sha256').update(readFileSync(heic)).digest('hex'),
  )
})

test('a new code or another network ends the old link, and closing the book ends the page', async ({
  started,
  phone,
}) => {
  const { app } = started
  await joinHomeNetwork(app, [homeAddress, '192.168.77.6'])
  const book = await makeInWindow(started, 'Trip')
  const dialog = await openDialog(book)
  await dialog.getByRole('button', { name: 'Show the code' }).click()
  const first = await scan(book)
  const old = await phone(first)
  await expect(dialog.getByText('Phone connected.')).toBeVisible()
  await dialog.getByRole('button', { name: 'New code' }).click()
  await expect(dialog.getByText('Waiting for a phone')).toBeVisible()
  const second = await scan(book)
  expect(second).not.toBe(first)
  await expect(old.goto(first)).rejects.toThrow('ERR_CONNECTION_REFUSED')

  await dialog.getByLabel('Network').selectOption('Ethernet 1 (192.168.77.6)')
  await expect.poll(() => scan(book)).toContain('http://192.168.77.6:')
  await dialog.getByText('The page doesn’t open on the phone').click()
  await expect(dialog.getByText('This needs an administrator.')).toBeVisible()
  await capture(book, 'phone-help')
  await dialog.getByLabel('Network').selectOption('Wi-Fi (192.168.77.5)')
  await expect.poll(() => scan(book)).toContain(`http://${homeAddress}:`)
  const third = await scan(book)
  await closeWindow(app, book)
  await expect(old.goto(third)).rejects.toThrow('ERR_CONNECTION_REFUSED')
})

test('without a home network, or when the page cannot open, the window says so', async ({
  started,
}) => {
  const { app } = started
  await joinHomeNetwork(app, [])
  const book = await makeInWindow(started, 'Trip')
  const dialog = await openDialog(book)
  await dialog.getByRole('button', { name: 'Show the code' }).click()
  await expect(dialog.getByText('This PC is not on a home network.')).toBeVisible()
  await capture(book, 'phone-no-network')
  await joinHomeNetwork(app, [homeAddress])
  await app.evaluate(() => {
    process.getBuiltinModule('node:net').Server.prototype.listen = () => {
      throw Object.assign(new Error('No'), { code: 'EACCES' })
    }
  })
  await dialog.getByRole('button', { name: 'New code' }).click()
  await expect(dialog.getByText('Photo Book could not open the page')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
})
