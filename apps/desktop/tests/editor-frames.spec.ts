import { expect, type Page } from '@playwright/test'
import { type Command, includedProfiles, type makeSpec, type PhotoFrame } from '@photobook/core'
import {
  at,
  type Desk,
  bookOf,
  click,
  drag,
  frameOn,
  objects,
  photosOf,
  test,
} from './editor/desk.ts'

const setSlider = async (page: Page, name: string, value: number) => {
  await page.getByRole('slider', { name, exact: true }).fill(String(value))
}
const undoAll = (page: Page) =>
  page.evaluate(() => {
    while (harness.undo());
  })
const names = (page: Page) => page.evaluate(() => harness.steps().names)

async function drop(page: Page, name: string, x: number, y: number) {
  const box = (await page.getByRole('application').boundingBox())!
  const point = await at(page, x, y)
  await page.getByRole('button', { name }).dragTo(page.getByRole('application'), {
    targetPosition: { x: point.x - box.x, y: point.y - box.y },
  })
}

test('FRM-1 and FRM-11: photos dropped from the library fill, replace and make frames', async ({
  desk,
}) => {
  const { page, photoIds } = await desk.open(({ book }) =>
    frameOn(book, null, { x: 60, y: 60, width: 220, height: 160 }),
  )
  await drop(page, 'sample-1', -450, 100)
  expect(await photosOf(page)).toMatchObject([{ photoId: photoIds[0] }])
  await drop(page, 'sample-2', -450, 100)
  expect(await photosOf(page)).toMatchObject([{ photoId: photoIds[1] }])
  await drop(page, 'sample-3', 300, 300)
  const [, made] = await photosOf(page)
  expect(made).toMatchObject({ photoId: photoIds[2], width: expect.closeTo(216), height: 288 })
  expect((await bookOf(page)).pages[2]!.objects).toHaveLength(1)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'sample-4' }).click()
  expect(await photosOf(page)).toHaveLength(3)
  expect(await names(page)).toEqual(['Place photo', 'Place photo', 'Place photo', 'Place photo'])
  await undoAll(page)
  expect(await photosOf(page)).toMatchObject([{ photoId: null }])
})

test('FRM-2: dragging the photo of one frame onto another swaps them', async ({ desk }) => {
  const { page, photoIds } = await desk.open(({ book, photoIds: ids }) => [
    ...frameOn(book, ids[0]!, { x: 40, y: 60, width: 240, height: 240 }),
    ...frameOn(book, ids[2]!, { x: 300, y: 300, width: 220, height: 300 }),
  ])
  await click(page, -500, 100)
  await drag(page, [-416, 180], [-166, 450])
  expect(await photosOf(page)).toMatchObject([
    { photoId: photoIds[2], x: -536, width: 240 },
    { photoId: photoIds[0], x: -276, width: 220 },
  ])
  expect(await names(page)).toEqual(['Swap photos'])
})

test('FRM-3 and FRM-5: cropping by pointer, wheel, handle and keys', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 100, y: 150, width: 300, height: 300 }),
  )
  const start = (await photosOf(page))[0]!
  const enter = async () => {
    const point = await at(page, -400, 200)
    await page.mouse.dblclick(point.x, point.y)
    await expect(page.getByRole('button', { name: 'Accept crop' })).toBeVisible()
  }
  await enter()
  const center = await at(page, -326, 300)
  await page.mouse.move(center.x, center.y)
  await page.mouse.wheel(0, -400)
  await expect(page.getByRole('slider', { name: 'Zoom' })).not.toHaveValue('1')
  await drag(page, [-326, 300], [-290, 320])
  await drag(page, [-326, 90], [-280, 95])
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'dist/screens/editor-crop-light.png' })
  await page.keyboard.press('Escape')
  expect((await photosOf(page))[0]).toEqual(start)
  expect(await names(page)).toEqual([])

  await enter()
  await page.mouse.wheel(0, -400)
  await drag(page, [-326, 300], [-290, 320])
  await page.keyboard.press('Enter')
  const cropped = (await photosOf(page))[0]!.crop
  expect(cropped.zoom).toBeGreaterThan(1.5)
  expect(cropped.x).toBeLessThan(0.5)
  expect(cropped.y).toBeLessThan(0.5)
  expect(await names(page)).toEqual(['Crop'])

  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('Enter')
  expect((await photosOf(page))[0]!.crop.x).toBeGreaterThan(cropped.x)
  await setSlider(page, 'Zoom', 4)
  expect((await photosOf(page))[0]!.crop.zoom).toBe(4)
  await expect(page.getByText(/DPI/)).toHaveText(/180 DPI, may look a little soft/)
})

test('FRM-4 to FRM-9: every setting of a frame', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 100, y: 150, width: 300, height: 200 }),
  )
  await click(page, -400, 200)
  const frame = async () => (await photosOf(page))[0]!
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click()

  await page.getByRole('switch', { name: 'Fit whole photo' }).click()
  await page.getByLabel('Color around the photo').fill('#336699')
  expect(await frame()).toMatchObject({
    crop: { fit: 'whole' },
    background: { space: 'rgb', r: 0x33, g: 0x66, b: 0x99 },
  })
  await page.getByRole('switch', { name: 'Fit whole photo' }).click()

  await press('Rotate right 90°')
  expect((await frame()).crop.quarterTurns).toBe(1)
  await press('Rotate left 90°')
  await press('Rotate left 90°')
  expect((await frame()).crop.quarterTurns).toBe(3)
  await setSlider(page, 'Straighten', 12)
  await press('Flip across')
  await press('Flip down')
  expect((await frame()).crop).toMatchObject({ angle: 12, flipX: true, flipY: true })
  await press('Reset crop')
  expect((await frame()).crop).toMatchObject({ angle: 0, flipX: false, quarterTurns: 0 })

  await setSlider(page, 'Border', 36)
  await page.getByLabel('Border color').fill('#ffffff')
  await page.getByLabel('Border position').selectOption('outside')
  await page.getByLabel('Shape', { exact: true }).selectOption('rounded')
  await setSlider(page, 'Corners', 50)
  await page.getByLabel('Shadow', { exact: true }).selectOption('strong')
  await setSlider(page, 'Shadow opacity', 0.1)
  expect(await frame()).toMatchObject({
    border: { width: 36, color: { r: 255, g: 255, b: 255 }, position: 'outside' },
    shape: 'rounded',
    cornerRadius: 50,
    shadow: { kind: 'strong', opacity: 0.1 },
  })
  await page.getByLabel('Shape', { exact: true }).selectOption('oval')
  await page.getByLabel('Shadow', { exact: true }).selectOption('off')
  await setSlider(page, 'Border', 0)
  expect(await frame()).toMatchObject({ shape: 'oval', shadow: null, border: null })

  await page.getByLabel('Filter').selectOption('mono')
  for (const name of ['Brightness', 'Contrast', 'Warmth', 'Saturation']) {
    await setSlider(page, name, 0.25)
  }
  expect((await frame()).look).toEqual({
    filter: 'mono',
    brightness: 0.25,
    contrast: 0.25,
    warmth: 0.25,
    saturation: 0.25,
    enhance: 0,
  })
})

test('moving a slider is one step', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 100, y: 150, width: 300, height: 200 }),
  )
  await click(page, -400, 200)
  const slider = (await page.getByRole('slider', { name: 'Zoom' }).boundingBox())!
  await page.mouse.move(slider.x + 8, slider.y + slider.height / 2)
  await page.mouse.down()
  await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect.poll(async () => (await photosOf(page))[0]?.crop.zoom).toBeGreaterThan(2)
  expect(await names(page)).toEqual(['Crop'])
})

test('FRM-10 and FRM-12: a photo fills the page or the spread, with the fold marked', async ({
  desk,
}) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 100, y: 150, width: 300, height: 200 }, 2),
  )
  await click(page, 150, 200)
  await page.getByRole('button', { name: 'Fill page' }).click()
  expect(await photosOf(page)).toMatchObject([{ x: 0, y: -9, width: 585, height: 738 }])
  await page.getByRole('button', { name: 'Fill spread' }).click()
  expect(await photosOf(page)).toMatchObject([{ x: -585, y: -9, width: 1170, height: 738 }])
  await expect(page.getByText('The shaded band is lost in the binding.')).toBeVisible()
  expect(await page.evaluate(() => harness.lines('binding'))).toHaveLength(1)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'dist/screens/editor-fold-light.png' })
  const color = async (x: number, y: number) => {
    const point = await page.evaluate(
      ([px, py]) => {
        const view = harness.view()
        const pixels = document.querySelectorAll('canvas')[0]!.getContext('2d')!
        return [
          ...pixels.getImageData(px! * view.scale + view.x, py! * view.scale + view.y, 1, 1).data,
        ]
      },
      [x, y],
    )
    return point.slice(0, 3)
  }
  expect(await color(-3, 20)).toEqual(await color(3, 20))
  expect(await color(300, 20)).not.toEqual([255, 255, 255])
})

test('FRM-13: a linked caption moves with its photo', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 40, y: 40, width: 200, height: 150 }),
  )
  await page.keyboard.press('t')
  const text = (await objects(page)).find(({ kind }) => kind === 'text')!
  await click(page, -480, 60)
  await page.keyboard.down('Shift')
  await click(page, text.x + 20, text.y + 20)
  await page.keyboard.up('Shift')
  await page.getByRole('button', { name: 'Link caption', exact: true }).click()
  expect((await photosOf(page))[0]!.captionId).toBe(text.id)
  await page.keyboard.press('Escape')
  await click(page, -480, 60)
  await page.keyboard.press('Shift+ArrowDown')
  const captionTop = async () => (await objects(page)).find(({ id }) => id === text.id)?.y
  await expect.poll(captionTop).toBeCloseTo(text.y + 10)
  const moved = await objects(page)
  expect((moved.find(({ kind }) => kind === 'photo') as PhotoFrame).y).toBeCloseTo(50)
  await page.getByRole('button', { name: 'Unlink caption', exact: true }).click()
  expect((await photosOf(page))[0]!.captionId).toBeNull()
})

const analysis = {
  sharpness: 1,
  brightness: 0.5,
  lookalike: '0',
  faces: [{ x: 0.45, y: 0.4, width: 0.1, height: 0.2 }],
}
const withFace = ({ book, photoIds }: Pick<Desk, 'book' | 'photoIds'>): Command[] => {
  const photo = book.photos[photoIds[0]!]!
  return [
    { type: 'putPhotos', photos: [{ ...photo, analysis }] },
    ...frameOn(book, photo.id, { x: 376, y: 100, width: 400, height: 300 }),
  ]
}

test('FRM-12: a face at the fold gives a warning, except in a layflat book', async ({ desk }) => {
  const { page } = await desk.open(withFace)
  await click(page, -150, 120)
  const warning = page.getByText(/face/i)
  await expect(warning).toBeVisible()
  const spec = { size: '8x10', cover: 'layflat', paper: 'layflat', profile: includedProfiles[0]! }
  await desk.open(withFace, { name: 'Layflat', spec: spec as Parameters<typeof makeSpec>[0] })
  await click(page, -150, 120)
  await expect(page.getByRole('button', { name: 'Fill spread' })).toBeVisible()
  await expect(warning).toHaveCount(0)
})
