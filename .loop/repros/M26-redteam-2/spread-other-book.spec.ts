import { expect, type Page } from '@playwright/test'
import { makeInWindow, test } from './app.ts'

const thumbnail = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name })
const order = (page: Page) =>
  page
    .locator('[data-page-ids]')
    .evaluateAll((all) => all.map((each) => each.getAttribute('data-page-ids')))

test('pages dragged from another book do not move pages of this book', async ({ started }) => {
  const other = await makeInWindow(started, 'Other')
  const mine = await makeInWindow(started, 'Mine')
  await expect(thumbnail(mine, 'Pages 6 and 7')).toBeVisible()
  const before = await order(mine)
  const carried = await thumbnail(other, 'Pages 2 and 3').evaluate((button) => {
    const dataTransfer = new DataTransfer()
    button.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }))
    return dataTransfer.types.map((type) => [type, dataTransfer.getData(type)] as const)
  })
  expect(carried.length).toBeGreaterThan(0)
  await thumbnail(mine, 'Pages 6 and 7').evaluate((button, data) => {
    const dataTransfer = new DataTransfer()
    for (const [type, value] of data) dataTransfer.setData(type, value)
    const { left, bottom } = button.getBoundingClientRect()
    for (const type of ['dragover', 'drop'])
      button.dispatchEvent(
        new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          dataTransfer,
          clientX: left + 5,
          clientY: bottom - 5,
        }),
      )
  }, carried)
  await mine.waitForTimeout(1000)
  expect(await order(mine)).toEqual(before)
})
