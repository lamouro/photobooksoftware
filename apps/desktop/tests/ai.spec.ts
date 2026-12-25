import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type ElectronApplication, expect, type Page, type TestInfo } from '@playwright/test'
import { newId } from '@photobook/core'
import sharp from 'sharp'
import { pageId, textBox } from '../../../packages/core/tests/sample-book.ts'
import type { AiBridge } from '../src/shared/ai.ts'
import {
  answerDialogs,
  bookPath,
  capture,
  closedFiles,
  dropFiles,
  filesIn,
  fitsWindow,
  makeBook,
  newWindow,
  start,
  type Started,
  test as base,
} from './app.ts'
import { toggleFlyout } from './reach.ts'

declare global {
  interface Window {
    ai: AiBridge
  }
}

type Failure = { status: number; type: string; wait?: number }
type Seen = { address: string; key: string | null; body: string }
type StandIn = { seen: Seen[]; failures: Failure[]; delay: number }

const madeUpKey = ['sk', 'ant', 'made-up-for-tests-only-0000-wxyz'].join('-')
const sentence = 'Teh lake was calm, and we stayed untill dark.'

const args = process.platform === 'linux' ? ['--password-store=basic'] : []

const test = base.extend({
  started: async ({ scale }, use, info) => {
    const started = await start(info, { scale, args })
    await standIn(started.app)
    await use(started)
    await started.app.close()
  },
})

async function standIn(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ session }) => {
    const service: StandIn = { seen: [], failures: [], delay: 0 }
    Object.assign(globalThis, { service })
    const titles = ['Lake Days', 'Slow Water', 'Our Summer', 'Out of Doors', 'Long Evenings']
    const long = 'The lake was calm that evening, and we stayed by the water until dark.'
    const answers: Record<string, object> = {
      pairs: titles.map((title) => ({ title, subtitle: 'A week by the lake', mentions: [] })),
      paragraphs: ['The lake was calm, and we stayed until dark.'],
      versions: [{ paragraphs: [long] }, { paragraphs: ['The lake was calm.'] }],
    }
    session.defaultSession.protocol.handle('https', async (request) => {
      const body = await request.text()
      const key = request.headers.get('authorization') ?? request.headers.get('x-api-key')
      service.seen.push({ address: request.url, key, body })
      if (service.delay) await new Promise((done) => setTimeout(done, service.delay))
      const failure = service.failures.shift()
      if (failure) {
        return Response.json(
          { type: 'error', error: { type: failure.type, message: 'Refused' } },
          {
            status: failure.status,
            headers: failure.wait ? { 'retry-after': String(failure.wait) } : {},
          },
        )
      }
      if (request.method === 'GET') {
        return Response.json({ data: [{ id: 'claude-haiku-5-5', type: 'model' }], has_more: false })
      }
      const asked = JSON.parse(body)
      const properties = asked.output_config.format?.schema.properties ?? {}
      const { content } = asked.messages[0]
      const photos = Array.isArray(content)
        ? content.filter(({ type }: { type: string }) => type === 'image').length
        : 0
      const items = Array.from({ length: photos }, (_, index) =>
        'score' in (properties.items?.items.properties ?? {})
          ? { number: index + 1, score: 90 - index * 10, reason: 'Sharp, with strong color' }
          : {
              number: index + 1,
              options: [
                { text: `A bright circle over soft color, number ${index + 1}.`, mentions: [] },
                { text: 'Evening light in Geneva.', mentions: ['Geneva'] },
                { text: 'A quiet shape on a plain wall.', mentions: [] },
              ],
              confidence: 'sure',
            },
      )
      const [field = ''] = Object.keys(properties)
      const text = JSON.stringify(
        field === 'text'
          ? { text: 'We walked and swam all day. '.repeat(14), mentions: [] }
          : { [field]: answers[field] ?? items },
      )
      return Response.json({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: asked.model,
        content: [{ type: 'text', text }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1000 + photos * 1000, output_tokens: 400 },
      })
    })
  })
}

const seen = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { service: StandIn }).service.seen)
const plan = (app: ElectronApplication, values: Partial<StandIn>) =>
  app.evaluate((_electron, changes) => {
    Object.assign((globalThis as unknown as { service: StandIn }).service, changes)
  }, values)
const copy = (app: ElectronApplication, text: string) =>
  app.evaluate(({ clipboard }, copied) => clipboard.writeText(copied), text)

async function addKey(app: ElectronApplication, page: Page): Promise<void> {
  await copy(app, madeUpKey)
  expect(await page.evaluate(() => window.ai.pasteKey())).toBe('stored')
}

async function openSettings(home: Page): Promise<void> {
  await home.getByRole('link', { name: 'Settings' }).click()
  await home.getByRole('button', { name: 'AI', exact: true }).click()
}

async function shoot(info: TestInfo, count: number): Promise<string[]> {
  const folder = info.outputPath('camera')
  mkdirSync(folder, { recursive: true })
  return Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const hue = (index * 47) % 360
      const drawing = `<svg width="900" height="600"><rect width="100%" height="100%"
        fill="hsl(${hue} 45% 65%)"/><circle cx="450" cy="360" r="150"
        fill="hsl(${hue + 40} 60% 40%)"/></svg>`
      const path = join(folder, `Private name ${index + 1}.jpg`)
      writeFileSync(path, await sharp(Buffer.from(drawing)).jpeg().toBuffer())
      return path
    }),
  )
}

async function openTrip({ app, home }: Started, info: TestInfo, photos: number): Promise<Page> {
  await makeBook(home, 'Trip', (book) => {
    const story = { id: newId(), paragraphs: [{ styleId: 'body', runs: [{ text: sentence }] }] }
    return [
      { type: 'putStories', stories: [story] },
      {
        type: 'addObjects',
        pageId: pageId(book, 0),
        objects: [{ ...textBox(story.id), x: 60, y: 480, width: 400, height: 60 }],
      },
      {
        type: 'changeBook',
        values: { chapters: [{ id: newId(), name: '', startPageId: pageId(book, 0) }] },
      },
    ]
  })
  await answerDialogs(app, [bookPath(info, 'Trip')])
  const book = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  if (photos) {
    const target = book.getByRole('application')
    await dropFiles(book, target, await shoot(info, photos))
    const name = photos === 1 ? '1 photo' : `${photos} photos`
    await expect(book.getByRole('listbox', { name, exact: true })).toBeVisible()
    await expect(book).toHaveTitle('Trip – Saved')
  }
  await book.getByRole('tab', { name: 'Writing help' }).click()
  return book
}

const savedBook = (page: Page) =>
  page.evaluate(async () => {
    const opened = await window.books.current()
    if (!opened) throw new Error('No book')
    return opened.book
  })

test('a key is added, tested and removed, and no file or page ever holds it', async ({
  started,
}, info) => {
  const { app, home } = started
  await openSettings(home)
  await expect(home.getByText('No key yet')).toBeVisible()
  await copy(app, 'some other words')
  await home.getByRole('button', { name: 'Paste key' }).click()
  await expect(home.getByText('What you copied is not a key.')).toBeVisible()

  await copy(app, madeUpKey)
  await home.getByRole('button', { name: 'Paste key' }).click()
  await expect(home.getByText('••••••••wxyz')).toBeVisible()
  await home.getByRole('button', { name: 'Test' }).click()
  await expect(home.getByText('Works.')).toBeVisible()
  await expect(home.getByText('Used this month: $0.01')).toBeVisible()
  const [asked] = await seen(app)
  expect(asked?.address).toBe('https://api.anthropic.com/v1/messages')
  expect(asked?.key).toBe(`Bearer ${madeUpKey}`)

  await plan(app, { failures: [{ status: 401, type: 'authentication_error' }] })
  await home.getByRole('button', { name: 'Test' }).click()
  await expect(home.getByText('This key was not accepted.')).toBeVisible()
  await plan(app, { failures: [{ status: 404, type: 'not_found_error' }] })
  await home.getByRole('button', { name: 'Test' }).click()
  await expect(home.getByText('This key can use Claude Haiku 5.5.')).toBeVisible()

  const page = await home.evaluate(async () =>
    JSON.stringify([
      await window.ai.state(null),
      document.documentElement.outerHTML,
      Object.entries(localStorage),
    ]),
  )
  expect(page).not.toContain(madeUpKey.slice(0, 20))
  await home.evaluate(() => window.settings.copyDiagnostics())
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).not.toContain('sk-ant')
  await makeBook(home, 'Trip')
  const files = await closedFiles(app, info)

  const secret = Buffer.from(madeUpKey)
  const forms = [secret, Buffer.from(madeUpKey, 'utf16le'), Buffer.from(secret.toString('base64'))]
  expect(files).toContain(info.outputPath('data', 'AI', 'key.json'))
  expect(files.filter((file) => forms.some((form) => readFileSync(file).includes(form)))).toEqual(
    [],
  )

  const again = await start(info, { args })
  await openSettings(again.home)
  await expect(again.home.getByText('••••••••wxyz')).toBeVisible()
  await again.home.getByRole('button', { name: 'Remove key' }).click()
  await expect(again.home.getByText('No key yet')).toBeVisible()
  await again.app.close()
  expect(
    filesIn(info.outputPath('data', 'AI')).map((file) => file.endsWith('key.json')),
  ).not.toContain(true)
})

test('without a key there is one small link, and working offline blocks everything', async ({
  started,
}, info) => {
  const { app } = started
  const book = await openTrip(started, info, 1)
  const panel = book.getByRole('tabpanel')
  await expect(panel.getByRole('button')).toHaveText(['Add a key'])
  await capture(book, 'ai-no-key')
  await panel.getByRole('button', { name: 'Add a key' }).click()
  await copy(app, madeUpKey)
  await book.getByRole('dialog').getByRole('button', { name: 'Paste key' }).click()
  await expect(book.getByText('Key added.')).toBeVisible()
  await capture(book, 'ai-add-key')
  await book.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(panel.getByRole('button', { name: 'Suggest' })).toBeEnabled()

  await book.evaluate(() => window.settings.change({ offline: true }))
  await expect(panel.getByText('Work offline is on')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Suggest' })).toBeDisabled()
  await capture(book, 'ai-offline')
  expect(await book.evaluate(() => window.ai.test())).toBe('offline')
  expect(await seen(app)).toEqual([])
})

test('captions are agreed to, sent without private details and accepted together', async ({
  started,
}, info) => {
  const { app } = started
  const book = await openTrip(started, info, 3)
  await addKey(app, book)
  const panel = book.getByRole('tabpanel')
  await expect(panel.getByText(/^3 photos, about \$0\.\d\d, sent to Anthropic\.$/)).toBeVisible()
  await capture(book, 'ai-ready')
  await panel.getByRole('button', { name: 'Suggest' }).click()
  const dialog = book.getByRole('dialog', { name: 'Send this to Anthropic?' })
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog.getByText('30 days')).toBeVisible()
  await capture(book, 'ai-consent')
  expect(await seen(app)).toEqual([])
  await dialog.getByRole('button', { name: 'Send' }).click()

  await expect(panel.getByRole('button', { name: 'Accept all (3)' })).toBeVisible()
  const [request, ...others] = await seen(app)
  expect(others).toEqual([])
  expect(request?.body).not.toContain('Private name')
  const photos = JSON.parse(request?.body ?? '')
    .messages[0].content.filter(({ type }: { type: string }) => type === 'image')
    .map(({ source }: { source: { data: string } }) => Buffer.from(source.data, 'base64'))
  for (const photo of photos) {
    const { width, height, exif } = await sharp(photo).metadata()
    expect([Math.max(width, height) <= 1024, exif]).toEqual([true, undefined])
  }
  await expect(panel.getByText('Check this')).toHaveCount(3)
  expect(Object.values((await savedBook(book)).photos).map(({ caption }) => caption)).toEqual([
    '',
    '',
    '',
  ])
  expect(await fitsWindow(book)).toBe(true)
  await panel.getByRole('button', { name: 'Accept all (3)' }).scrollIntoViewIfNeeded()
  await capture(book, 'ai-captions')

  const first = panel.getByRole('listitem').first()
  await first.getByRole('button', { name: 'Edit' }).click()
  await first.getByRole('textbox', { name: 'Edit' }).fill('My own words')
  await capture(book, 'ai-edit')
  await panel.getByRole('listitem').nth(1).getByRole('button', { name: 'Skip' }).click()
  await panel.getByRole('button', { name: 'Accept all (2)' }).click()
  await expect
    .poll(async () =>
      Object.values((await savedBook(book)).photos)
        .map(({ caption }) => caption)
        .toSorted(),
    )
    .toEqual(['', 'A bright circle over soft color, number 3.', 'My own words'])
  await expect(panel.getByText('1 photo already done. Nothing is sent.')).toBeVisible()
  await panel.getByRole('button', { name: 'Suggest', exact: true }).click()
  await expect(panel.getByRole('listitem')).toHaveCount(1)
  expect(await seen(app)).toHaveLength(1)
})

test('waiting, stopping, the limit and a refused key are explained', async ({ started }, info) => {
  const { app } = started
  const book = await openTrip(started, info, 17)
  await addKey(app, book)
  await book.evaluate(() => window.ai.change({ hasAgreed: true }))
  const panel = book.getByRole('tabpanel')
  const suggest = panel.getByRole('button', { name: 'Suggest', exact: true })
  const show = async (name: string) => {
    await panel.getByRole('region', { name: 'Suggestions' }).scrollIntoViewIfNeeded()
    await capture(book, name)
  }

  await plan(app, { failures: [{ status: 429, type: 'rate_limit_error', wait: 3 }] })
  await suggest.click()
  await expect(
    panel.getByText(/Anthropic asked to wait\. Trying again in \d seconds?\./),
  ).toBeVisible()
  await show('ai-waiting')
  await plan(app, { delay: 1500 })
  await expect(panel.getByText('8 of 17 done')).toBeVisible()
  await panel.getByRole('button', { name: 'Stop after this batch' }).click()
  await expect(panel.getByText('Stopped. What already came is kept.')).toBeVisible()
  await show('ai-stopped')

  await plan(app, { delay: 0, failures: [{ status: 401, type: 'authentication_error' }] })
  await panel.getByLabel('Style').selectOption('Warm')
  await expect(panel.getByText(/^17 photos, about/)).toBeVisible()
  await suggest.click()
  await expect(panel.getByRole('button', { name: 'Replace key' })).toBeVisible()
  await show('ai-wrong-key')
  await plan(app, { failures: [{ status: 402, type: 'billing_error' }] })
  await suggest.click()
  await expect(panel.getByRole('button', { name: 'Open billing page' })).toBeVisible()

  const before = (await seen(app)).length
  await book.evaluate(() => window.ai.change({ limit: 0.01 }))
  await expect(panel.getByText(/This may stop early, at the limit of \$0\.01/)).toBeVisible()
  await suggest.click()
  await expect(panel.getByText('Stopped at the spending limit for this book.')).toBeVisible()
  await show('ai-limit')
  expect(await seen(app)).toHaveLength(before)
})

test('titles, chapter names and an intro are placed only when accepted', async ({
  started,
}, info) => {
  const { app } = started
  const book = await openTrip(started, info, 2)
  await addKey(app, book)
  await book.evaluate(() => window.ai.change({ hasAgreed: true }))
  const panel = book.getByRole('tabpanel')
  const suggest = async (tool: string) => {
    await panel.getByLabel('What to do').selectOption(tool)
    await expect(panel.getByText(/sent to Anthropic\.$/)).toBeVisible()
    await panel.getByRole('button', { name: 'Suggest', exact: true }).click()
  }

  await suggest('Title and subtitle')
  await expect(panel.getByRole('listitem')).toHaveCount(5)
  await panel.getByRole('listitem').first().scrollIntoViewIfNeeded()
  await capture(book, 'ai-titles')
  await panel.getByRole('listitem', { name: 'Slow Water' }).getByRole('button').click()
  await expect.poll(async () => (await savedBook(book)).title).toBe('Slow Water')

  await suggest('Name chapters')
  await panel.getByRole('listitem').getByRole('button', { name: 'Accept' }).click()
  await expect
    .poll(async () => (await savedBook(book)).chapters[0]?.name)
    .toBe('A bright circle over soft color, number 1.')

  await suggest('Write a short intro')
  await panel.getByRole('button', { name: 'Add to this page' }).scrollIntoViewIfNeeded()
  await capture(book, 'ai-intro')
  const objects = (await savedBook(book)).pages[0]!.objects.length
  await panel.getByRole('button', { name: 'Add to this page' }).click()
  await expect.poll(async () => (await savedBook(book)).pages[0]!.objects.length).toBe(objects + 1)
})

test('text help sends only the chosen text and shows its changes', async ({ started }, info) => {
  const { app } = started
  const book = await openTrip(started, info, 0)
  await addKey(app, book)
  await book.evaluate(() => window.ai.change({ hasAgreed: true }))
  const panel = book.getByRole('tabpanel')
  const textNow = async () =>
    Object.values((await savedBook(book)).stories)
      .flatMap(({ paragraphs }) => paragraphs.flatMap(({ runs }) => runs))
      .map((run) => ('text' in run ? run.text : ''))
      .join('')

  await panel.getByLabel('What to do').selectOption('Tidy my text')
  await expect(panel.getByText(/^Only the selected text, less than/)).toBeVisible()
  await panel.getByRole('button', { name: 'Suggest', exact: true }).click()
  const changes = panel.getByRole('button', { pressed: true })
  await expect(changes).toHaveCount(2)
  await changes.last().click()
  await capture(book, 'ai-tidy')
  const [request] = await seen(app)
  const { content } = JSON.parse(request?.body ?? '').messages[0]
  expect(content).toEqual([{ type: 'text', text: JSON.stringify({ paragraphs: [sentence] }) }])
  await panel.getByRole('button', { name: 'Accept' }).click()
  await expect.poll(textNow).toBe('The lake was calm, and we stayed untill dark.')

  await panel.getByLabel('What to do').selectOption('Shorten or lengthen to fit')
  await expect(panel.getByText(/^Only the selected text/)).toBeVisible()
  await panel.getByRole('button', { name: 'Suggest', exact: true }).click()
  await expect(panel.getByText('This version fits the box.')).toBeVisible()
  await capture(book, 'ai-fit')
  await panel.getByRole('button', { name: 'Accept' }).click()
  await expect
    .poll(textNow)
    .toBe('The lake was calm that evening, and we stayed by the water until dark.')
})

test('chosen photos have reasons and become a filter in the library', async ({ started }, info) => {
  const { app } = started
  const book = await openTrip(started, info, 4)
  await addKey(app, book)
  await book.evaluate(() => window.ai.change({ hasAgreed: true }))
  const panel = book.getByRole('tabpanel')
  await panel.getByLabel('What to do').selectOption('Help me choose photos')
  await panel.getByLabel('How many to pick').fill('2')
  await expect(panel.getByText(/^4 photos, about/)).toBeVisible()
  await panel.getByRole('button', { name: 'Suggest', exact: true }).click()
  await expect(panel.getByText('Sharp, with strong color')).toHaveCount(2)
  await capture(book, 'ai-chosen')
  await panel.getByRole('button', { name: 'Show in library' }).click()
  await expect(book.getByRole('listbox').getByRole('option')).toHaveCount(2)
  const all = book.getByRole('button', { name: 'All', exact: true })
  await expect(all).toHaveAttribute('aria-pressed', 'false')
  await toggleFlyout(book, 'Filter, 1 on')
  await capture(book, 'ai-chosen-filter')
  await book.getByLabel('Only suggested photos').click()
  await expect(book.getByRole('listbox').getByRole('option')).toHaveCount(4)
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await toggleFlyout(book, 'Filter')
  await book.getByRole('tab', { name: 'Writing help' }).click()
  await panel.getByRole('button', { name: 'Show in library' }).click()
  await expect(book.getByRole('listbox').getByRole('option')).toHaveCount(2)
  await all.click()
  await expect(book.getByRole('listbox').getByRole('option')).toHaveCount(4)
  await expect(all).toHaveAttribute('aria-pressed', 'true')
})

test('a run above one dollar asks a second time', async ({ started }, info) => {
  const { app } = started
  const book = await openTrip(started, info, 1)
  await addKey(app, book)
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('ai:estimate')
    ipcMain.handle('ai:estimate', () => ({ photos: 230, saved: 0, cost: 1.2 }))
  })
  await book.evaluate(() => window.ai.change({ limit: null }))
  const panel = book.getByRole('tabpanel')
  await expect(panel.getByText('230 photos, about $1.20, sent to Anthropic.')).toBeVisible()
  await panel.getByRole('button', { name: 'Suggest', exact: true }).click()
  await book.getByRole('dialog').getByRole('button', { name: 'Send' }).click()
  await expect(book.getByRole('dialog', { name: 'Spend about $1.20?' })).toBeVisible()
  expect(await seen(app)).toEqual([])
  await capture(book, 'ai-above-a-dollar')
  await book.getByRole('dialog').getByRole('button', { name: 'Spend it' }).click()
  await expect(panel.getByRole('listitem')).toHaveCount(1)
})

for (const scale of [1, 2]) {
  test.describe(`pictures at ${scale * 100}%`, () => {
    test.use({ scale })

    test('the AI settings', async ({ started: { app, home } }) => {
      const window = await app.browserWindow(home)
      await window.evaluate((shown) => shown.setSize(1100, 700))
      await home.getByRole('link', { name: 'Settings' }).click()
      await home.getByRole('button', { name: 'AI', exact: true }).click()
      await expect(home.getByText('No key yet')).toBeVisible()
      await capture(home, 'settings-ai-no-key')
      await addKey(app, home)
      await home.getByRole('button', { name: 'Test' }).click()
      await expect(home.getByText('Works.')).toBeVisible()
      expect(await fitsWindow(home)).toBe(true)
      await capture(home, 'settings-ai')
      await home.getByText('Used this month').scrollIntoViewIfNeeded()
      await capture(home, 'settings-ai-end')
    })
  })
}
