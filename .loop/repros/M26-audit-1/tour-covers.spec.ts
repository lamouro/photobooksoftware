import { expect } from '@playwright/test'
import { makeInWindow, test } from './app.ts'

test('the line about dropping photos can be read in an empty book', async ({ started }) => {
  const page = await makeInWindow(started, 'Our summer')
  const line = page.locator('.start-card p')
  await expect(line).toBeVisible()
  await page.waitForTimeout(2000)
  const next = page.getByRole('button', { name: 'Next tip' })
  const tour = (await next.count())
    ? await next.evaluate((button) => {
        let box: Element = button
        while (
          box.parentElement &&
          !box.parentElement.contains(document.querySelector('.start-card'))
        )
          box = box.parentElement
        const { left, right, top, bottom } = (
          button.closest('[popover], dialog, [role]') ?? box
        ).getBoundingClientRect()
        return { left, right, top, bottom }
      })
    : { left: 0, right: 0, top: 0, bottom: 0 }
  const text = await line.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const { left, right, top, bottom } = range.getBoundingClientRect()
    return { left, right, top, bottom }
  })
  const across = Math.min(tour.right, text.right) - Math.max(tour.left, text.left)
  const down = Math.min(tour.bottom, text.bottom) - Math.max(tour.top, text.top)
  expect(Math.min(across, down)).toBeLessThanOrEqual(0)
})
