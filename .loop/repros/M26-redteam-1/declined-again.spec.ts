import { expect } from '@playwright/test'
import type { AiBridge } from '../src/shared/ai.ts'
import { answerDialogs, newWindow, start, test as base } from './app.ts'
import { shootHoliday } from './holiday.ts'

declare global {
  interface Window {
    ai: AiBridge
  }
}

const madeUpKey = ['sk', 'ant', 'made-up-for-tests-only-0000-wxyz'].join('-')
const args = process.platform === 'linux' ? ['--password-store=basic'] : []
const slow = { timeout: 60_000 }
const test = base.extend({
  started: async ({ scale }, use, info) => {
    const started = await start(info, { scale, args })
    await use(started)
    await started.app.close()
  },
})

test('a photo Claude declined is not sent and paid for again on the next sort', async ({
  started: { app, home },
}, info) => {
  test.setTimeout(180_000)
  await app.evaluate(({ session, clipboard }, key) => {
    clipboard.writeText(key)
    const service = { photos: 0, declined: '' }
    Object.assign(globalThis, { service })
    session.defaultSession.protocol.handle('https', async (request) => {
      const { model, messages } = JSON.parse(await request.text())
      const pictures = messages[0].content.flatMap((part: { source?: { data: string } }) =>
        part.source ? [part.source.data] : [],
      )
      service.declined ||= pictures[0]
      service.photos += pictures.length
      const isDeclined = pictures.includes(service.declined)
      const items = pictures.map((_: string, index: number) => ({
        number: index + 1,
        score: 50 + index,
        reason: 'Warm light over the hills',
      }))
      return Response.json({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model,
        content: isDeclined ? [] : [{ type: 'text', text: JSON.stringify({ items }) }],
        stop_reason: isDeclined ? 'refusal' : 'end_turn',
        usage: { input_tokens: 8000, output_tokens: 400 },
      })
    })
  }, madeUpKey)
  const sent = () =>
    app.evaluate(
      () => (globalThis as unknown as { service: { photos: number } }).service.photos,
    )
  const paths = await shootHoliday(info.outputPath('camera'), 24)
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our summer')
  await home.getByRole('radio', { name: /Sort my photos into pages/ }).check()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  expect(await page.evaluate(() => window.ai.pasteKey())).toBe('stored')
  await page.evaluate(() => window.ai.change({ hasAgreed: true }))
  await answerDialogs(app, paths)
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await dialog.getByRole('button', { name: 'Add photos' }).click()
  await expect(dialog.getByRole('button', { name: 'Sort into pages' })).toBeEnabled(slow)

  const sort = async () => {
    await dialog.getByRole('radio', { name: /^Pick the best with Claude Haiku/ }).check()
    await dialog.getByRole('button', { name: 'Pick the best' }).click()
    const picks = page.getByRole('dialog', { name: 'Best photos' })
    const done = picks.getByRole('button', { name: 'Sort into pages' })
    await expect(done).toBeEnabled(slow)
    await page.waitForTimeout(1000)
    await expect(done).toBeEnabled(slow)
    await done.click()
    await expect(picks).toHaveCount(0, slow)
  }
  await sort()
  const first = await sent()
  expect(first).toBeGreaterThan(8)
  await page.getByRole('button', { name: /^Undo/ }).click()
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  await sort()
  expect((await sent()) - first, 'photos sent again by the second sort').toBe(0)
})
