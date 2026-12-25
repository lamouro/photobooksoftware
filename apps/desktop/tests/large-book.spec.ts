import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { answerDialogs, newWindow, type Started, test } from './app.ts'
import { writeLargeBook } from './large-book.ts'

const memoryOf = ({ app }: Started) =>
  app.evaluate(({ app: running }) =>
    running
      .getAppMetrics()
      .map(({ type, memory }) => ({ type, size: Math.round(memory.workingSetSize / 1024) })),
  )

const turn = (page: Page, key: string) =>
  page.evaluate(async (pressed) => {
    const [canvas] = document.querySelectorAll<HTMLCanvasElement>('[role=application] canvas')
    const small = new OffscreenCanvas(24, 24).getContext('2d', { willReadFrequently: true })!
    const look = () => {
      small.clearRect(0, 0, 24, 24)
      small.drawImage(canvas!, 0, 0, 24, 24)
      const { data } = small.getImageData(0, 0, 24, 24)
      const colorful = Array.from({ length: 24 * 24 }, (_, index) => {
        const [r = 0, g = 0, b = 0] = data.slice(index * 4, index * 4 + 3)
        return Math.max(r, g, b) - Math.min(r, g, b) > 25
      }).filter(Boolean).length
      return { colorful, seen: data.join() }
    }
    const before = look().seen
    const start = performance.now()
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: pressed, bubbles: true, cancelable: true }),
    )
    while (performance.now() - start < 5000) {
      await new Promise(requestAnimationFrame)
      const now = look()
      if (now.seen !== before && now.colorful > 30) break
    }
    return performance.now() - start
  }, key)

const middle = (times: number[]) => times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)]!

test('a book of 440 pages and 1,000 photos opens, turns and changes quickly', async ({
  started,
}, info) => {
  test.setTimeout(600_000)
  const { app, home } = started
  const path =
    process.env.LARGE_BOOK ??
    (await writeLargeBook(info.outputPath('made'), { pages: 440, photos: 1000, long: 600 }))
  await answerDialogs(app, [path])
  const start = Date.now()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await expect(page.getByRole('application')).toBeVisible()
  const opened = Date.now() - start
  await page.locator('[role=option] img').first().waitFor()
  const filled = Date.now() - start
  await page.getByRole('button', { name: 'End the tour' }).click()
  await expect(page.getByRole('button', { name: 'Pages 438 and 439' })).toHaveCount(1)
  await page.waitForTimeout(3000)

  await page.getByRole('application').focus()
  const turns: number[] = []
  for (let step = 0; step < 40; step += 1) {
    turns.push(await turn(page, 'PageDown'))
    await page.waitForTimeout(400)
  }
  const jumps: number[] = []
  for (let step = 0; step < 10; step += 1) {
    jumps.push(await turn(page, 'PageUp'))
    await page.waitForTimeout(400)
  }

  const items = page.getByRole('list', { name: 'On this page' }).getByRole('button')
  const changes: number[] = []
  await items.first().focus()
  for (let step = 0; step < 20; step += 1) {
    changes.push(
      await page.evaluate(async () => {
        const from = performance.now()
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
        )
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        return performance.now() - from
      }),
    )
    await page.waitForTimeout(100)
  }
  await expect(page).toHaveTitle(/ – Saved$/)
  await page.getByRole('application').focus()
  for (let step = 0; step < 225; step += 1) {
    await page.keyboard.press('PageDown')
    await page.waitForTimeout(150)
  }
  const parts = await memoryOf(started)
  const memory = parts.reduce((sum, { size }) => sum + size, 0)
  const words = [
    `window ${opened} ms, first photo ${filled} ms`,
    `turning ${middle(turns).toFixed(0)} ms, at most ${Math.max(...turns).toFixed(0)}`,
    `turning back ${middle(jumps).toFixed(0)} ms, at most ${Math.max(...jumps).toFixed(0)}`,
    `one change ${middle(changes).toFixed(0)} ms, at most ${Math.max(...changes).toFixed(0)}`,
    `memory after every page ${memory} MB: ${parts.map(({ type, size }) => `${type} ${size}`).join(', ')}`,
  ].join('; ')
  writeFileSync('dist/large-book.txt', `${words}\n`)
  info.annotations.push({ type: 'large book', description: words })
  expect(filled).toBeLessThan(4000)
  expect(middle(turns)).toBeLessThan(150)
  expect(middle(changes)).toBeLessThan(150)
  expect(memory).toBeLessThan(1536)
})

const inUse = async (started: Started) => {
  const parts = await started.app.evaluate(({ app: running }) =>
    running.getAppMetrics().map(({ pid, type, memory }) => ({ pid, type, ...memory })),
  )
  const sizes = parts.map(({ pid, type, workingSetSize, privateBytes = workingSetSize }) => {
    const file = `/proc/${pid}/smaps_rollup`
    const mapped = existsSync(file) ? readFileSync(file, 'utf8') : ''
    const own = Number(/^Pss: +(\d+)/m.exec(mapped)?.[1] ?? privateBytes)
    return { type, own: Math.round(own / 1024), whole: Math.round(workingSetSize / 1024) }
  })
  const sum = (key: 'own' | 'whole') => sizes.reduce((all, part) => all + part[key], 0)
  const words = sizes.map(({ type, own, whole }) => `${type} ${own} (${whole})`).join(', ')
  return { own: sum('own'), whole: sum('whole'), words }
}

test('the first analysis of 1,000 photos stays within the memory limit', async ({
  started,
}, info) => {
  test.setTimeout(900_000)
  const { app, home } = started
  const size = { pages: 440, photos: 1000, long: 1600, analysed: false }
  const path = await writeLargeBook(info.outputPath('made'), size)
  await answerDialogs(app, [path])
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await page.getByRole('button', { name: 'End the tour' }).click()
  await page.getByRole('application').focus()
  const left = () =>
    page.evaluate(async () => {
      const { book } = (await window.books.current())!
      return Object.values(book.photos).filter(({ analysis }) => !analysis).length
    })
  expect(await left()).toBeGreaterThan(900)
  const start = Date.now()
  const seen = [await inUse(started)]
  while ((await left()) > 0) {
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press('PageDown')
      await page.waitForTimeout(150)
    }
    seen.push(await inUse(started))
  }
  const most = seen.toSorted((a, b) => b.own - a.own)[0]!
  const words = [
    `first analysis ${Math.round((Date.now() - start) / 1000)} s`,
    `at most ${most.own} MB in use: ${most.words}`,
    `shared parts counted for every process ${Math.max(...seen.map(({ whole }) => whole))} MB`,
  ].join('; ')
  writeFileSync('dist/first-analysis.txt', `${words}\n`)
  info.annotations.push({ type: 'first analysis', description: words })
  expect(most.own).toBeLessThan(1536)
})
