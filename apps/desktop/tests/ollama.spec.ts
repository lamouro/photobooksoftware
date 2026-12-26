import { type ElectronApplication, expect, type Page } from '@playwright/test'
import type { AiBridge } from '../src/shared/ai.ts'
import { capture, dropFiles, fitsWindow, makeInWindow, shoot, test } from './app.ts'

declare global {
  interface Window {
    ai: AiBridge
  }
}

type Service = { seen: string[]; models: string[]; statuses: number[]; delay: number }

async function standIn(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ session }) => {
    const service: Service = { seen: [], models: [], statuses: [], delay: 0 }
    Object.assign(globalThis, { service })
    const { protocol } = session.defaultSession
    protocol.handle('https', (request) => {
      service.seen.push(request.url)
      return new Response(null, { status: 500 })
    })
    protocol.handle('http', async (request) => {
      service.seen.push(request.url)
      const { pathname } = new URL(request.url)
      if (pathname === '/api/tags') {
        return Response.json({ models: service.models.map((name) => ({ name })) })
      }
      if (pathname === '/api/show') {
        return Response.json({ capabilities: ['completion', 'vision'] })
      }
      if (service.delay) await new Promise((done) => setTimeout(done, service.delay))
      const status = service.statuses.shift()
      if (status) return Response.json({ error: 'No' }, { status })
      const { messages } = (await request.json()) as { messages: { images?: string[] }[] }
      const items = messages
        .filter(({ images }) => images)
        .map((_message, index) => ({
          number: index + 1,
          options: ['A bright circle', 'Evening in Geneva', 'A quiet shape'].map((text) => ({
            text: `${text} ${index + 1}`,
            mentions: text.includes('Geneva') ? ['Geneva'] : [],
          })),
          confidence: 'sure',
        }))
      return Response.json({
        message: { role: 'assistant', content: JSON.stringify({ items }) },
        done_reason: 'stop',
        done: true,
      })
    })
  })
}

const plan = (app: ElectronApplication, values: Partial<Service>) =>
  app.evaluate((_electron, changes) => {
    Object.assign((globalThis as unknown as { service: Service }).service, changes)
  }, values)
const seen = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { service: Service }).service.seen)
const captionsIn = (book: Page) =>
  book.evaluate(async () =>
    Object.values((await window.books.current())!.book.photos).map(({ caption }) => caption),
  )

test('a model on this PC writes captions without a key, a cost or the internet', async ({
  started,
}, info) => {
  const { app } = started
  await standIn(app)
  const book = await makeInWindow(started, 'Trip')
  const paths = await shoot(info.outputPath('camera'), 9)
  for (const [from, to] of [
    [0, 5],
    [5, 9],
  ]) {
    await dropFiles(book, book.getByRole('application'), paths.slice(from, to))
    await expect(book.getByTitle('Used 1 time. Show the page')).toHaveCount(to!)
  }
  await book.getByRole('tab', { name: 'Writing help' }).click()
  const panel = book.getByRole('tabpanel')
  await panel.getByRole('button', { name: 'Add a key' }).click()
  const settings = book.getByRole('dialog')
  await settings.getByLabel('Suggestions come from').selectOption('A model on this PC, with Ollama')
  await expect(settings.getByText('Ollama has no model that can look at photos.')).toBeVisible()
  await capture(book, 'ollama-no-model')
  await plan(app, { models: ['gemma4:latest', 'big:cloud'] })
  await settings.getByRole('button', { name: 'Look again' }).click()
  await expect(
    settings.getByRole('combobox', { name: 'Model on this PC' }).getByRole('option'),
  ).toHaveText(['Choose a model', 'gemma4:latest'])
  await settings.getByRole('combobox', { name: 'Model on this PC' }).selectOption('gemma4:latest')
  await settings.getByRole('button', { name: 'Test' }).click()
  await expect(settings.getByText('Works.')).toBeVisible()
  await capture(book, 'ollama-settings')
  await settings.getByRole('button', { name: 'Close' }).click()

  await panel.getByLabel('For', { exact: true }).selectOption('The whole book')
  await panel.getByLabel('Only photos without a caption').click()
  await expect(panel.getByText('9 photos, free, stays on this PC.')).toBeVisible()
  await capture(book, 'ollama-ready')
  const suggest = panel.getByRole('button', { name: 'Suggest', exact: true })
  await suggest.click()
  const consent = book.getByRole('dialog', { name: 'Let Ollama see this?' })
  await expect(consent.getByText('nothing leaves this PC')).toBeVisible()
  await capture(book, 'ollama-consent')
  await plan(app, { delay: 1500, statuses: [503] })
  await consent.getByRole('button', { name: 'Go on' }).click()
  await expect(panel.getByText(/Ollama is not ready\. Trying again in \d seconds?\./)).toBeVisible()
  await expect(panel.getByText('8 of 9 done')).toBeVisible()
  await panel.getByRole('button', { name: 'Stop after this batch' }).click()
  await expect(panel.getByRole('button', { name: /^Accept all/ })).toBeVisible()
  expect(await captionsIn(book)).toEqual(Array(9).fill(''))
  await expect(panel.getByText('Check this').first()).toBeVisible()
  await capture(book, 'ollama-captions')
  await panel.getByRole('button', { name: /^Accept all/ }).click()
  await expect
    .poll(async () => (await captionsIn(book)).filter(Boolean).length)
    .toBeGreaterThanOrEqual(8)
  await book.getByRole('button', { name: /^Undo/ }).click()
  await expect.poll(async () => (await captionsIn(book)).filter(Boolean)).toEqual([])
  expect(await fitsWindow(book)).toBe(true)

  await expect(panel.getByRole('button', { name: 'Stop after this batch' })).toBeHidden()
  await plan(app, { delay: 0, statuses: [400] })
  await panel.getByLabel('Style').selectOption('Warm')
  await expect(panel.getByText('9 photos, free, stays on this PC.', { exact: true })).toBeVisible()
  await suggest.click()
  await expect(panel.getByText('Ollama refused the request.')).toBeVisible()
  const addresses = new Set(await seen(app))
  expect(addresses).toEqual(
    new Set(['tags', 'show', 'chat'].map((name) => `http://127.0.0.1:11434/api/${name}`)),
  )
  const { hasAgreed, hasAgreedLocally } = await book.evaluate(() => window.ai.state(null))
  expect({ hasAgreed, hasAgreedLocally }).toEqual({ hasAgreed: false, hasAgreedLocally: true })

  const before = (await seen(app)).length
  await book.evaluate(() => window.settings.change({ offline: true }))
  await expect(suggest).toBeDisabled()
  expect(await book.evaluate(() => window.ai.test())).toBe('offline')
  expect(await book.evaluate(() => window.ai.localModels())).toBe('offline')
  expect(await seen(app)).toHaveLength(before)
})
