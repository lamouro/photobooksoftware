import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type ElectronApplication, expect, type Page } from '@playwright/test'
import { writeZip } from '../../../packages/photos/tests/zips.ts'
import type { GoogleBridge } from '../src/shared/google.ts'
import {
  answerDialogs,
  capture,
  closedFiles,
  dropFiles,
  fitsWindow,
  makeInWindow,
  shoot,
  start,
  test as base,
} from './app.ts'
import { client, type Picked, startStandIn } from './google/stand-in.ts'
import { toggleFlyout } from './reach.ts'

declare global {
  interface Window {
    google: GoogleBridge
  }
}

type StandIn = Awaited<ReturnType<typeof startStandIn>>

const args = process.platform === 'linux' ? ['--password-store=basic'] : []

const test = base.extend<{ google: StandIn }>({
  google: async ({ started }, use, info) => {
    const paths = await shoot(info.outputPath('cloud'), 5)
    const photos: Picked[] = paths.map((path, index) => ({
      name: `Lake ${index + 1}.jpg`,
      bytes: readFileSync(path),
      createTime: `2020-05-0${index + 1}T07:08:09Z`,
    }))
    const google = await startStandIn([
      ...photos,
      { name: 'Waves.mp4', bytes: Buffer.alloc(9), type: 'VIDEO' },
    ])
    await connect(started.app, google.port)
    await use(google)
    google.close()
  },
  started: async ({ scale }, use, info) => {
    const started = await start(info, { scale, args })
    await use(started)
    await started.app.close()
  },
})

async function connect(app: ElectronApplication, port: number): Promise<void> {
  await app.evaluate(({ session, shell }, at) => {
    const { request: ask } = process.getBuiltinModule('node:http')
    const send = (method: string, headers: Record<string, string>, body = '') =>
      new Promise<Response>((resolve, reject) => {
        const sent = ask({ host: '127.0.0.1', port: at, method, headers }, (reply) => {
          const parts: Buffer[] = []
          reply.on('data', (part: Buffer) => parts.push(part))
          reply.on('error', reject)
          reply.on('end', () =>
            resolve(
              new Response(new Uint8Array(Buffer.concat(parts)), {
                status: reply.statusCode ?? 500,
                headers: { 'Content-Type': reply.headers['content-type'] ?? '' },
              }),
            ),
          )
        })
        sent.on('error', reject)
        sent.end(body)
      })
    session.defaultSession.protocol.handle('https', async (request) =>
      send(
        request.method,
        {
          'x-address': request.url,
          authorization: request.headers.get('authorization') ?? '',
        },
        await request.text(),
      ),
    )
    shell.openExternal = async (address) => {
      await send('GET', { 'x-visit': address })
    }
  }, port)
}

const copy = (app: ElectronApplication, text: string) =>
  app.evaluate(({ clipboard }, copied) => clipboard.writeText(copied), text)
const file = JSON.stringify({ installed: { client_id: client.id, client_secret: client.secret } })

async function addKey(app: ElectronApplication, page: Page): Promise<void> {
  await copy(app, file)
  expect(await page.evaluate(() => window.google.paste())).toBe('both')
}
async function signIn(app: ElectronApplication, page: Page): Promise<void> {
  await addKey(app, page)
  expect(await page.evaluate(() => window.google.test())).toBeNull()
}

const photosIn = (book: Page, amount: number) =>
  book.getByRole('listbox', { name: `${amount} photos`, exact: true })
const add = (book: Page) =>
  book.getByRole('button', { name: 'Add from Google Photos' }).first().click()
const savedBook = (book: Page) => book.evaluate(async () => (await window.books.current())?.book)

test('the key is made with a guide, tested and removed, and never leaves the main process', async ({
  started,
  google,
}, info) => {
  const { app, home } = started
  await home.getByRole('link', { name: 'Settings' }).click()
  await home.getByRole('button', { name: 'Google Photos', exact: true }).click()
  await expect(home.getByText('No key yet')).toBeVisible()
  await expect(home.getByRole('button', { name: 'Test' })).toBeDisabled()
  await capture(home, 'google-settings-guide')
  expect(await fitsWindow(home)).toBe(true)

  await copy(app, 'some other words')
  await home.getByRole('button', { name: 'Paste' }).click()
  await expect(home.getByText('What you copied is not a client ID')).toBeVisible()
  await copy(app, client.id)
  await home.getByRole('button', { name: 'Paste' }).click()
  await expect(home.getByText('Client ID ending in wxyz')).toBeVisible()
  await expect(home.getByText('The client secret is missing.')).toBeVisible()
  await home.getByText('Client ID added.').scrollIntoViewIfNeeded()
  await capture(home, 'google-settings-half')
  await copy(app, client.secret)
  await home.getByRole('button', { name: 'Paste' }).click()

  google.plan.browser = 'closed'
  await home.getByRole('button', { name: 'Test' }).click()
  await expect(home.getByRole('button', { name: 'Finish in your browser' })).toBeDisabled()
  await expect.poll(() => google.opened.length).toBe(1)
  await capture(home, 'google-settings-testing')
  await home.getByRole('button', { name: 'Cancel' }).click()
  google.plan.browser = 'finish'
  await home.getByRole('button', { name: 'Test' }).click()
  await expect(home.getByText('Works. You are signed in.')).toBeVisible()
  await capture(home, 'google-settings-ready')

  google.plan.apiOff = true
  await home.getByRole('button', { name: 'Test' }).click()
  await expect(home.getByText('The Google Photos Picker API is not turned on')).toBeVisible()
  google.plan.apiOff = false

  const page = await home.evaluate(async () =>
    JSON.stringify([
      await window.google.state(),
      document.documentElement.outerHTML,
      Object.entries(localStorage),
    ]),
  )
  const tokens = [client.secret, client.id, 'ya29.', '1//']
  for (const secret of tokens) expect(page).not.toContain(secret)
  const files = await closedFiles(app, info)
  expect(files).toContain(info.outputPath('data', 'Google', 'sign-in.json'))
  for (const secret of [client.secret, client.id, 'ya29.']) {
    const forms = [Buffer.from(secret), Buffer.from(secret, 'utf16le')]
    expect(files.filter((path) => forms.some((form) => readFileSync(path).includes(form)))).toEqual(
      [],
    )
  }

  const again = await start(info, { args })
  await connect(again.app, google.port)
  await again.home.getByRole('link', { name: 'Settings' }).click()
  await again.home.getByRole('button', { name: 'Google Photos', exact: true }).click()
  await again.home.getByRole('button', { name: 'Sign out' }).click()
  await expect(again.home.getByText('Signed out here and at Google.')).toBeVisible()
  expect(google.seen.at(-1)?.address).toBe('https://oauth2.googleapis.com/revoke')
  await again.home.getByRole('button', { name: 'Remove key' }).click()
  await expect(again.home.getByText('No key yet')).toBeVisible()
  expect(readdirSync(info.outputPath('data', 'Google'))).toEqual([])
  await again.app.close()
})

test('photos picked in the browser arrive whole in the book', async ({ started, google }) => {
  const { app } = started
  const book = await makeInWindow(started, 'Trip')
  await capture(book, 'google-empty-library')
  await add(book)
  const setUp = book.getByRole('dialog', { name: 'Set up Google Photos' })
  await expect(setUp.getByRole('button', { name: 'Choose photos' })).toBeDisabled()
  await capture(book, 'google-set-up')
  await copy(app, file)
  await setUp.getByRole('button', { name: 'Paste' }).click()
  await setUp.getByRole('button', { name: 'Test' }).click()
  await expect(setUp.getByText('Works. You are signed in.')).toBeVisible()
  await capture(book, 'google-set-up-done')

  google.plan.browser = 'closed'
  await setUp.getByRole('button', { name: 'Choose photos' }).click()
  await expect(book.getByText('Choose photos in your browser and press Done')).toBeVisible()
  await capture(book, 'google-choosing')
  const tried = google.opened.length
  await book.getByRole('button', { name: 'Open the browser again' }).click()
  await expect.poll(() => google.opened.length).toBe(tried + 1)
  google.plan.browser = 'finish'
  await google.visit(google.opened.at(-1) ?? '')
  await expect(photosIn(book, 5)).toBeVisible()
  await expect(book.getByText('5 added, 1 video skipped')).toBeVisible()
  await capture(book, 'google-added')
  await expect(book).toHaveTitle('Trip – Saved')
  const photos = Object.values((await savedBook(book))?.photos ?? {})
  expect(photos.map(({ name, takenAt }) => `${name} ${takenAt}`).toSorted()).toEqual(
    [1, 2, 3, 4, 5].map((day) => `Lake ${day}.jpg 2020-05-0${day}T07:08:09Z`),
  )
  for (const { sourceKind, sourcePath } of photos)
    expect([sourceKind, sourcePath]).toEqual(['google', null])
  expect(google.sessions.size).toBe(0)
})

test('the key file Google offers sets it up, and a wrong file is explained', async ({
  started,
  google,
}, info) => {
  const { app } = started
  const book = await makeInWindow(started, 'Trip')
  await add(book)
  const setUp = book.getByRole('dialog', { name: 'Set up Google Photos' })
  await expect(setUp.getByText('never your whole library')).toBeVisible()
  const write = (name: string, content: object) => {
    const path = info.outputPath(name)
    writeFileSync(path, JSON.stringify(content))
    return path
  }
  const fields = { client_id: client.id, client_secret: client.secret }
  const web = write('web.json', { web: fields })
  await dropFiles(book, setUp.getByRole('heading', { name: 'Add the key file here' }), [web])
  await expect(setUp.getByText('This key file is for a web application.')).toBeInViewport()
  await capture(book, 'google-key-file-wrong')
  await expect(setUp.getByText('No key yet')).toBeVisible()

  google.plan.apiOff = true
  await answerDialogs(app, [write('made-up-key.json', { installed: fields })])
  await setUp.getByRole('button', { name: 'Choose key file' }).click()
  await expect(setUp.getByText('Client ID ending in wxyz')).toBeVisible()
  await expect(setUp.getByText('The Google Photos Picker API is not turned on')).toBeVisible()
  await capture(book, 'google-key-file-api-off')
  google.plan.apiOff = false
  await dropFiles(book, setUp.getByText('How to make a key'), [info.outputPath('made-up-key.json')])
  await expect(setUp.getByText('Works. You are signed in.')).toBeVisible()
  await setUp.getByRole('button', { name: 'Choose photos' }).click()
  await expect(photosIn(book, 5)).toBeVisible()

  const files = await closedFiles(app, info)
  for (const secret of [client.secret, client.id, 'made-up-key'])
    expect(files.filter((path) => readFileSync(path).includes(secret))).toEqual([])
})

test('early close, lost network, an ended sign-in and offline each have one way on', async ({
  started,
  google,
}, info) => {
  test.setTimeout(90_000)
  const { app } = started
  const book = await makeInWindow(started, 'Trip')
  await signIn(app, book)
  const says = (words: string) => expect(book.getByText(words)).toBeVisible({ timeout: 15_000 })
  const press = (name: string) => book.getByRole('button', { name, exact: true }).click()

  Object.assign(google.plan, { browser: 'closed', timeout: '0.1s' })
  await add(book)
  await says('You haven’t finished in the browser yet.')
  await capture(book, 'google-closed-early')

  Object.assign(google.plan, { browser: 'finish', timeout: '1800s', lostAfter: 7 })
  await press('Open the browser again')
  await says('The internet connection was lost.')
  await capture(book, 'google-lost-network')
  google.plan.lostAfter = Infinity
  await press('Try again')
  await expect(photosIn(book, 5)).toBeVisible()

  google.endAccess()
  google.endSignIn()
  await add(book)
  await says('Access to Google Photos was taken away.')
  await capture(book, 'google-revoked')
  google.plan.browser = 'closed'
  await press('Sign in')
  await says('Sign in to Google in your browser')
  await capture(book, 'google-signing-in')
  google.plan.browser = 'finish'
  await google.visit(google.opened.at(-1) ?? '')
  await says('5 already here')

  const asked = google.seen.length
  await book.evaluate(() => window.settings.change({ offline: true }))
  await add(book)
  await says('Work offline is on')
  await capture(book, 'google-offline')
  expect(google.seen).toHaveLength(asked)
  await press('Turn off Work offline')
  await expect(book.getByText('Work offline is on')).toBeHidden()

  const logs = readFileSync(info.outputPath('data', 'Logs', 'app.log'), 'utf8')
  expect(logs).toContain('Google Photos ended: noInternet')
  for (const secret of ['ya29.', '1//', client.secret, 'Lake']) expect(logs).not.toContain(secret)
})

test('a Google download in two zip files keeps albums and dates', async ({ started }, info) => {
  const { app } = started
  const book = await makeInWindow(started, 'Trip')
  const [one, two, three] = (await shoot(info.outputPath('camera'), 3)).map((path) =>
    readFileSync(path),
  )
  const google = 'Takeout/Google Photos'
  const downloads = info.outputPath('downloads')
  mkdirSync(downloads)
  const zips = [
    await writeZip(join(downloads, 'takeout-20260102T030405Z-001.zip'), {
      [`${google}/Photos from 2009/IMG_1.jpg`]: one ?? '',
      [`${google}/Summer/IMG_1.jpg`]: one ?? '',
      [`${google}/Summer/IMG_2.jpg`]: two ?? '',
    }),
    await writeZip(join(downloads, 'takeout-20260102T030405Z-002.zip'), {
      [`${google}/Photos from 2009/IMG_1.jpg.supplemental-metadata.json`]: JSON.stringify({
        title: 'IMG_1.jpg',
        description: 'First day',
        photoTakenTime: { timestamp: '1234567890' },
      }),
      [`${google}/Winter/IMG_3.jpg`]: three ?? '',
      'inside/words.jpg': 'words',
    }),
  ]
  await dropFiles(book, book.getByRole('region', { name: 'Photos' }), zips)
  await expect(book.getByText('3 added, 1 already here, 1 couldn’t be read')).toBeVisible()
  await toggleFlyout(book, 'Albums')
  await expect(book.getByRole('button', { name: /^Summer\s*2$/ })).toBeVisible()
  await expect(book.getByRole('button', { name: /^Winter\s*1$/ })).toBeVisible()
  await capture(book, 'google-download-added')
  await expect(book).toHaveTitle('Trip – Saved')
  const photos = Object.values((await savedBook(book))?.photos ?? {})
  expect(photos.find(({ name }) => name === 'IMG_1.jpg')).toMatchObject({
    takenAt: '2009-02-13T23:31:30Z',
    caption: 'First day',
    sourceKind: 'google',
  })
  await answerDialogs(app, [zips[0] ?? ''])
  await book.getByRole('button', { name: 'Add photos', exact: true }).click()
  await expect(book.getByText('3 already here')).toBeVisible()
  expect(readdirSync(info.outputPath('data', 'Unpacked'))).toEqual([])
})

test('photos are added from Google Photos inside Auto-sort', async ({ started, google }) => {
  const { app } = started
  const book = await makeInWindow(started, 'Trip')
  await signIn(app, book)
  await book.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  const dialog = book.getByRole('dialog', { name: 'Auto-sort' })
  await expect(dialog.getByRole('button', { name: 'Add photos' })).toBeVisible()
  google.plan.browser = 'closed'
  await dialog.getByRole('button', { name: 'Add from Google Photos' }).click()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveCount(2)
  await capture(book, 'google-auto-sort')
  await dialog.getByRole('button', { name: 'Cancel' }).first().click()
  google.plan.browser = 'finish'
  await dialog.getByRole('button', { name: 'Add from Google Photos' }).click()
  await expect(dialog.getByText(/^5 photos/)).toBeVisible({ timeout: 60_000 })
  await dialog.getByText('More choices').click()
  await expect(dialog.getByRole('button', { name: 'Add from Google Photos' })).toBeEnabled()
})
