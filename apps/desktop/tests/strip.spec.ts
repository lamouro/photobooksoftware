import { expect } from '@playwright/test'
import { applyCommands, blankPage, newId } from '@photobook/core'
import { findLayout, layOut, layouts } from '@photobook/layouts'
import { capture } from './app.ts'
import { bookOf, test } from './editor/desk.ts'

test('a strip of 200 pages scrolls smoothly and shows finished pictures', async ({
  desk,
}, info) => {
  test.setTimeout(120_000)
  const { page } = await desk.open(
    ({ book, photoIds }) => {
      const pages = Array.from({ length: 180 }, () => ({ ...blankPage(), id: newId() }))
      const commands = [{ type: 'addPages' as const, at: 1, pages }]
      const start = applyCommands(book, commands)
      const layout = findLayout(layouts, 'four-grid')!
      return [
        ...commands,
        ...start.pages.flatMap(({ id }, index) =>
          layOut(start, id, layout, {
            photoIds: [0, 1, 2, 3].map((offset) => photoIds[(index + offset) % 24]!),
          }),
        ),
      ]
    },
    { photos: 24, spread: 3 },
  )
  const strip = page.getByRole('navigation', { name: 'Pages' })
  await expect(strip.getByRole('button')).toHaveCount(101)
  const frames = await strip.evaluate(async (element) => {
    const times: number[] = []
    let last = performance.now()
    const steps = 180
    for (let step = 1; step <= steps; step += 1) {
      element.scrollTop = ((element.scrollHeight - element.clientHeight) * step) / steps
      await new Promise(requestAnimationFrame)
      const now = performance.now()
      times.push(now - last)
      last = now
    }
    return times.toSorted((a, b) => a - b)
  })
  const [middle = 0, slow = 0, worst = 0] = [0.5, 0.95, 1].map(
    (share) => frames[Math.min(frames.length - 1, Math.floor(frames.length * share))],
  )
  info.annotations.push({
    type: 'frames',
    description: `${middle.toFixed(0)}, ${slow.toFixed(0)} and ${worst.toFixed(0)} ms`,
  })
  console.log(`Strip frames: ${middle.toFixed(1)}, ${slow.toFixed(1)}, ${worst.toFixed(1)} ms`)
  expect(slow).toBeLessThan(50)
  await expect
    .poll(() =>
      strip
        .getByRole('button')
        .last()
        .locator('canvas')
        .evaluate((canvas) => (canvas as HTMLCanvasElement).width),
    )
    .toBeGreaterThan(20)
  await strip.getByRole('button', { name: 'Pages 6 and 7' }).click()
  await page.getByRole('tab', { name: 'Layouts' }).click()
  await page.waitForTimeout(1500)
  const took = await page.evaluate(async () => {
    const start = performance.now()
    const card = document.querySelector<HTMLElement>('.design-card:not([aria-pressed=true])')
    card?.click()
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    return performance.now() - start
  })
  console.log(`Applying a layout in 200 pages: ${took.toFixed(0)} ms`)
  expect(took).toBeLessThan(1000)
  expect((await bookOf(page)).pages).toHaveLength(200)
  await page.waitForTimeout(1000)
  await capture(page, 'panels-200-pages')
})
