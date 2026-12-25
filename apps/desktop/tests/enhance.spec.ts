import { type Command, countLostFaces, type Photo, plainCrop, usualEnhance } from '@photobook/core'
import { expect } from '@playwright/test'
import { at, click, type Desk, frameOn, photosOf, test } from './editor/desk.ts'

const analysis = {
  sharpness: 80,
  brightness: 90,
  lookalike: '0',
  faces: [{ x: 0.8, y: 0.3, width: 0.12, height: 0.18 }],
  tones: { low: 45, high: 200, middle: 90, red: 1.05, blue: 0.95 },
}
const box = { x: 60, y: 100, width: 220, height: 220 }

const placed =
  (ready: boolean) =>
  ({ book, photoIds }: Pick<Desk, 'book' | 'photoIds'>): Command[] => {
    const photo = book.photos[photoIds[0]!]!
    return [
      { type: 'putPhotos', photos: [ready ? { ...photo, analysis } : photo] },
      ...frameOn(book, photo.id, box),
    ]
  }

test('FRM-9 and SMA-3: Enhance shows before and after, changes the page and undoes', async ({
  desk,
}) => {
  const { page } = await desk.open(placed(true))
  await click(page, -500, 150)
  await expect(page.getByRole('button', { name: 'Enhance photo' })).toBeVisible()
  const spot = await at(page, -500, 110)
  const shade = async () =>
    (await page.screenshot({ clip: { ...spot, width: 8, height: 8 } })).toString('base64')
  const before = await shade()
  await page.screenshot({ path: 'dist/screens/editor-enhance-off-light.png' })
  await page.getByRole('button', { name: 'Enhance photo' }).click()
  expect((await photosOf(page))[0]!.look.enhance).toBe(usualEnhance)
  await expect(page.getByRole('img', { name: 'Before' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'After' })).toBeVisible()
  await expect.poll(shade).not.toBe(before)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.waitForTimeout(300)
    await page.screenshot({ path: `dist/screens/editor-enhance-${colorScheme}.png` })
  }
  await page.emulateMedia({ colorScheme: 'light' })
  await page.getByRole('slider', { name: 'Enhance', exact: true }).fill('0.3')
  expect((await photosOf(page))[0]!.look.enhance).toBe(0.3)
  await page.getByRole('button', { name: 'Stop enhancing' }).click()
  expect((await photosOf(page))[0]!.look.enhance).toBe(0)
  await expect.poll(shade).toBe(before)
})

test('SMA-4: a photo placed in a narrow frame keeps its face in view', async ({ desk }) => {
  const { page, photoIds } = await desk.open(({ book, photoIds: ids }) => [
    placed(true)({ book, photoIds: ids })[0]!,
    ...frameOn(book, null, { x: 60, y: 60, width: 140, height: 400 }),
  ])
  await click(page, -480, 200)
  await page.getByRole('button', { name: 'sample-1' }).click()
  const [frame] = await photosOf(page)
  expect(frame!.photoId).toBe(photoIds[0])
  const photo = { width: 4000, height: 3000, analysis } as Photo
  expect(countLostFaces(photo, frame!, plainCrop)).toBe(1)
  expect(countLostFaces(photo, frame!, frame!.crop)).toBe(0)
  await page.screenshot({ path: 'dist/screens/editor-face-kept-light.png' })
})

test('a photo that was not looked at yet says so', async ({ desk }) => {
  const { page } = await desk.open(placed(false))
  await click(page, -500, 150)
  await expect(page.getByRole('slider', { name: 'Brightness' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Enhance', exact: true })).toHaveCount(0)
})
