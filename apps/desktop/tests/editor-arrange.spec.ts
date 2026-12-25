import { expect, type Page } from '@playwright/test'
import { addObject, type Command, spreadsOf } from '@photobook/core'
import {
  at,
  bookOf,
  click,
  type Desk,
  drag,
  frameOn,
  objects,
  photosOf,
  test,
} from './editor/desk.ts'

const boxes = async (page: Page) =>
  (await objects(page)).map(({ x, y, width, height }) => [x, y, width, height].map(Math.round))
const names = (page: Page) => page.evaluate(() => harness.steps().names)
const chosen = (page: Page) =>
  page
    .getByRole('list', { name: 'On this page' })
    .getByRole('button', { pressed: true })
    .allTextContents()
const ctrlDrag = async (page: Page, key: string, from: [number, number], to: [number, number]) => {
  await drag(page, from, to, { drop: false })
  await page.keyboard.down(key)
  const end = await at(page, ...to)
  await page.mouse.move(end.x + 1, end.y)
  await page.mouse.move(end.x, end.y)
  await page.mouse.up()
  await page.keyboard.up(key)
}

test('ARR-1: click, Shift-click, a selection box and Alt-click', async ({ desk }) => {
  const { page } = await desk.open(({ book }) => [
    ...frameOn(book, null, { x: 40, y: 40, width: 200, height: 200 }),
    ...frameOn(book, null, { x: 100, y: 100, width: 200, height: 200 }),
    ...frameOn(book, null, { x: 40, y: 400, width: 100, height: 100 }),
  ])
  await click(page, -426, 150)
  expect(await chosen(page)).toEqual([expect.stringMatching(/^Photo 2 of 3/)])
  await page.keyboard.down('Alt')
  await click(page, -426, 150)
  await page.keyboard.up('Alt')
  expect(await chosen(page)).toEqual([expect.stringMatching(/^Photo 1 of 3/)])
  await page.keyboard.down('Shift')
  await click(page, -500, 450)
  await page.keyboard.up('Shift')
  expect(await chosen(page)).toHaveLength(2)
  await drag(page, [-600, 0], [-250, 320])
  expect(await chosen(page)).toHaveLength(2)
  await click(page, 300, 600)
  expect(await chosen(page)).toEqual([])
  expect(await names(page)).toEqual([])
})

test('ARR-2: drag moves, Shift keeps it straight, Alt copies, and across the fold', async ({
  desk,
}) => {
  const { page } = await desk.open(({ book }) =>
    frameOn(book, null, { x: 140, y: 140, width: 100, height: 100 }),
  )
  await ctrlDrag(page, 'Control', [-400, 180], [-340, 230])
  const [first] = await boxes(page)
  expect(Math.abs(first![0]! + 376)).toBeLessThanOrEqual(3)
  expect(Math.abs(first![1]! - 190)).toBeLessThanOrEqual(3)
  await ctrlDrag(page, 'Shift', [-340, 230], [-200, 250])
  const [straight] = await boxes(page)
  expect(straight![1]).toBe(first![1])
  expect(straight![0]).toBeGreaterThan(first![0]! + 100)
  await ctrlDrag(page, 'Alt', [-200, 230], [200, 500])
  expect(await objects(page)).toHaveLength(2)
  expect((await bookOf(page)).pages.slice(1, 3).map(({ objects: on }) => on.length)).toEqual([1, 1])
  expect(await names(page)).toEqual(['Move', 'Move', 'Copy'])
  await drag(page, [-200, 230], [300, 200])
  expect((await bookOf(page)).pages.slice(1, 3).map(({ objects: on }) => on.length)).toEqual([0, 2])
})

test('ARR-3: resizing by handle, in proportion and from the center', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 140, y: 140, width: 120, height: 100 }),
  )
  await click(page, -430, 150)
  await ctrlDrag(page, 'Control', [-316, 240], [-256, 330])
  const [free] = await boxes(page)
  expect(free!.slice(0, 2)).toEqual([-436, 140])
  expect(Math.abs(free![2]! - 180)).toBeLessThanOrEqual(3)
  expect(Math.abs(free![3]! - 190)).toBeLessThanOrEqual(3)
  await page.keyboard.press('Control+z')
  await ctrlDrag(page, 'Shift', [-316, 240], [-196, 260])
  const [, , width, height] = (await boxes(page))[0]!
  expect(width! / height!).toBeCloseTo(1.2, 1)
  expect(width).toBeGreaterThan(200)
  await page.keyboard.press('Control+z')
  await ctrlDrag(page, 'Alt', [-316, 190], [-256, 190])
  const [x = 0, , wide = 0] = (await boxes(page))[0]!
  expect(x + wide / 2).toBeCloseTo(-376, -0.5)
  expect(wide).toBeGreaterThan(230)
  expect(await names(page)).toEqual(['Resize'])
})

test('ARR-4 and ARR-5: snapping shows its lines and Ctrl turns it off', async ({ desk }) => {
  const { page } = await desk.open(({ book }) => [
    ...frameOn(book, null, { x: 100, y: 100, width: 150, height: 100 }),
    ...frameOn(book, null, { x: 300, y: 340, width: 150, height: 100 }),
  ])
  await drag(page, [-250, 360], [-448, 400], { drop: false })
  await page.waitForTimeout(150)
  await page.screenshot({ path: 'dist/screens/editor-snap-light.png' })
  await page.mouse.up()
  expect((await objects(page))[1]!.x).toBe(-476)
  await ctrlDrag(page, 'Control', [-400, 430], [-388, 430])
  expect(Math.abs((await objects(page))[1]!.x + 464)).toBeLessThanOrEqual(3)
})

test('ARR-6 and ARR-7: align, distribute and match sizes', async ({ desk }) => {
  const { page } = await desk.open(({ book }) => [
    ...frameOn(book, null, { x: 40, y: 40, width: 100, height: 50 }),
    ...frameOn(book, null, { x: 160, y: 140, width: 60, height: 80 }),
    ...frameOn(book, null, { x: 300, y: 300, width: 80, height: 60 }),
  ])
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.keyboard.press('Control+a')
  await page.getByLabel('Line up with').selectOption('selection')
  await press('Align left')
  expect((await boxes(page)).map(([x]) => x)).toEqual([-536, -536, -536])
  await page.keyboard.press('Control+z')
  await page.getByLabel('Line up with').selectOption('safe')
  await press('Align bottom')
  expect((await boxes(page)).map(([, y = 0, , height = 0]) => y + height)).toEqual([702, 702, 702])
  await page.keyboard.press('Control+z')
  await press('Distribute across')
  expect((await boxes(page)).map(([x]) => x)).toEqual([-536, -386, -276])
  await page.getByLabel('Exact gap').fill('0.5in')
  await page.getByLabel('Exact gap').press('Enter')
  await press('Distribute down')
  expect((await boxes(page)).map(([, y]) => y)).toEqual([40, 126, 242])
  await press('Same size')
  expect((await boxes(page)).map((box) => box.slice(2))).toEqual([
    [100, 50],
    [100, 50],
    [100, 50],
  ])
})

test('ARR-8: groups select, move and undo as one, and open on a double-click', async ({ desk }) => {
  const { page } = await desk.open(({ book }) => [
    ...frameOn(book, null, { x: 40, y: 40, width: 100, height: 100 }),
    ...frameOn(book, null, { x: 200, y: 40, width: 100, height: 100 }),
    ...frameOn(book, null, { x: 40, y: 400, width: 100, height: 100 }),
  ])
  await drag(page, [-560, 10], [-250, 200])
  await page.keyboard.press('Control+g')
  await page.keyboard.press('Escape')
  await click(page, -500, 90)
  expect(await chosen(page)).toHaveLength(2)
  const before = await bookOf(page)
  await page.keyboard.press('Shift+ArrowRight')
  expect((await boxes(page)).map(([x]) => x)).toEqual([-526, -366, -536])
  await page.keyboard.press('Control+z')
  expect(await bookOf(page)).toEqual(before)
  const inside = await at(page, -500, 90)
  await page.mouse.dblclick(inside.x, inside.y)
  expect(await chosen(page)).toHaveLength(1)
  await page.keyboard.press('ArrowDown')
  expect((await boxes(page)).map(([, y]) => y)).toEqual([41, 40, 400])
  await page.keyboard.press('Escape')
  expect(await chosen(page)).toHaveLength(2)
  await page.keyboard.press('Control+Shift+G')
  expect((await objects(page)).every(({ groupId }) => groupId === null)).toBe(true)
})

test('ARR-9 and ARR-10: layers and exact fields', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) => [
    ...frameOn(book, photoIds[0]!, { x: 40, y: 40, width: 100, height: 100 }),
    ...frameOn(book, null, { x: 60, y: 60, width: 100, height: 100 }),
  ])
  await page.getByRole('switch', { name: 'Precise' }).click()
  const layers = page.getByRole('list', { name: 'Page 2' })
  const rename = layers.getByRole('textbox').last()
  await expect(rename).toHaveValue('sample-1')
  await rename.fill('Harbour')
  await rename.press('Enter')
  await layers.getByRole('button', { name: /^Bring forward.*Harbour/ }).click()
  expect((await objects(page)).map(({ name }) => name)).toEqual([null, 'Harbour'])
  await layers.getByRole('button', { name: 'Hide: Harbour' }).click()
  expect((await objects(page))[1]!.hidden).toBe(true)
  await layers.getByRole('button', { name: 'Show: Harbour' }).click()
  await layers.getByRole('button', { name: /^Lock.*Harbour/ }).click()
  await drag(page, [-480, 100], [-300, 300])
  expect((await objects(page))[1]).toMatchObject({ x: -536, locked: true })
  await layers.getByRole('button', { name: /^Unlock.*Harbour/ }).click()

  await click(page, -500, 50)
  const type = async (label: string, words: string) => {
    await page.getByLabel(label, { exact: true }).fill(words)
    await page.getByLabel(label, { exact: true }).press('Enter')
  }
  await type('X', '3in + 5mm')
  await type('Y', '2')
  await type('Width', '10 cm')
  await type('Height', '1in * 3')
  await type('Angle', '-15')
  const [, exact] = await objects(page)
  expect(exact!.x + 576).toBeCloseTo(216 + (5 * 72) / 25.4)
  expect(exact!).toMatchObject({ y: 144, height: 216, angle: -15 })
  expect(exact!.width).toBeCloseTo((10 * 72) / 2.54)
  await type('Width', 'wide')
  await expect(page.getByLabel('Width', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await page.waitForTimeout(200)
  await page.screenshot({ path: 'dist/screens/editor-exact-light.png' })
})

test('ARR-11: copy, cut, paste, paste in place and duplicate', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 40, y: 40, width: 100, height: 100 }),
  )
  await click(page, -500, 50)
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await boxes(page)).length).toBe(2)
  expect((await boxes(page))[1]).toEqual([-524, 52, 100, 100])
  await page.keyboard.press('Control+Shift+V')
  await expect.poll(async () => (await boxes(page)).length).toBe(3)
  expect((await boxes(page))[2]).toEqual([-536, 40, 100, 100])
  await page.keyboard.press('Control+d')
  expect(await boxes(page)).toHaveLength(4)
  await page.keyboard.press('Control+x')
  expect(await boxes(page)).toHaveLength(3)
  await page.keyboard.press('PageDown')
  await page.getByRole('button', { name: 'Photo frame' }).count()
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await objects(page, 2)).length).toBe(1)
  expect((await objects(page, 2))[0]).toMatchObject({ x: -524, y: 52 })
  expect(await names(page)).toEqual(['Paste', 'Paste', 'Duplicate', 'Cut', 'Paste'])
})

test('ARR-11: photos come along to another book', async ({ desk }) => {
  const from = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 40, y: 40, width: 100, height: 100 }),
  )
  const { page } = from
  await click(page, -500, 50)
  await page.keyboard.press('Control+c')
  await desk.open(() => [], { name: 'Other', photos: 0 })
  await page.getByRole('application').focus()
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await photosOf(page)).length).toBe(1)
  const book = await bookOf(page)
  const [frame] = await photosOf(page)
  const photo = book.photos[frame!.photoId!]!
  expect(photo.fingerprint).toBe(from.book.photos[from.photoIds[0]!]!.fingerprint)
  const sessionId = await page.evaluate(() => harness.sessionId())
  const sizes = await page.evaluate(
    (addresses) =>
      Promise.all(
        addresses.map(async (address) => {
          const image = new Image()
          image.src = address
          await image.decode()
          return image.naturalWidth
        }),
      ),
    ['thumbnail', 'preview'].map((kind) => `/photos/${sessionId}/${photo.fingerprint}/${kind}`),
  )
  expect(sizes).toEqual([320, 1600])
})

test('ARR-12: copy a style to another frame', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) => [
    ...frameOn(book, photoIds[0]!, { x: 40, y: 40, width: 100, height: 100, shape: 'oval' }),
    ...frameOn(book, photoIds[1]!, { x: 240, y: 240, width: 100, height: 100 }),
  ])
  await click(page, -490, 90)
  await page.getByRole('button', { name: 'Copy style' }).click()
  await click(page, -290, 270)
  await page.getByRole('button', { name: 'Paste style' }).click()
  expect((await photosOf(page)).map(({ shape }) => shape)).toEqual(['oval', 'oval'])
})

test('guides are dragged from the rulers, moved, locked and cleared', async ({ desk }) => {
  const { page } = await desk.open()
  await page.getByRole('switch', { name: 'Precise' }).click()
  const box = (await page.getByRole('application').boundingBox())!
  const pull = async (from: { x: number; y: number }, x: number, y: number) => {
    const end = await at(page, x, y)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 5 })
    await page.mouse.up()
  }
  await pull({ x: box.x + 10, y: box.y + 200 }, 200, 300)
  expect((await bookOf(page)).pages[2]!.guides).toHaveLength(1)
  const guide = (await bookOf(page)).pages[2]!.guides![0]!
  expect(Math.abs(guide.at - 200)).toBeLessThan(3)
  await pull({ x: box.x + 200, y: box.y + 10 }, -300, 250)
  expect((await bookOf(page)).pages[1]!.guides).toHaveLength(1)
  await page.waitForTimeout(100)
  const shownIn = await at(page, guide.at, 600)
  await pull(shownIn, 400, 600)
  const moved = (await bookOf(page)).pages[2]!.guides!.find(({ axis }) => axis === 'x')!
  expect(Math.abs(moved.at - 400)).toBeLessThan(3)
  await page.getByRole('switch', { name: 'Layout grid' }).click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: 'dist/screens/editor-grid-light.png' })
  await page.getByRole('switch', { name: 'New guides on all pages' }).click()
  await pull({ x: box.x + 10, y: box.y + 200 }, 100, 300)
  expect((await bookOf(page)).guides?.all).toHaveLength(1)
  await page.getByRole('button', { name: 'Clear guides' }).click()
  const cleared = await bookOf(page)
  expect(cleared.guides?.all).toEqual([])
  expect(cleared.pages.flatMap(({ guides = [] }) => guides)).toEqual([])
  await page.getByRole('switch', { name: 'Lock guides' }).click()
  await pull({ x: box.x + 10, y: box.y + 200 }, 100, 300)
  expect((await bookOf(page)).guides?.all).toEqual([])
})

test('keys zoom, pan, turn pages and hide the guides', async ({ desk }) => {
  const { page } = await desk.open(({ book }) =>
    frameOn(book, null, { x: 40, y: 40, width: 100, height: 100 }),
  )
  await page.keyboard.press('Control+1')
  expect((await page.evaluate(() => harness.view())).scale).toBeCloseTo(96 / 72)
  const before = await page.evaluate(() => harness.view())
  await page.keyboard.down('Space')
  await drag(page, [0, 300], [40, 340])
  await page.keyboard.up('Space')
  const after = await page.evaluate(() => harness.view())
  expect(after.x - before.x).toBeCloseTo((40 * 96) / 72, 0)
  await page.keyboard.press('Control+;')
  expect(await page.evaluate(() => harness.lines('trim'))).toEqual([])
  await page.keyboard.press('Control+0')
  await page.keyboard.press('w')
  await page.waitForTimeout(200)
  await page.screenshot({ path: 'dist/screens/editor-trimmed-light.png' })
  await page.keyboard.press('PageDown')
  await expect(page.getByText('Pages 4 and 5', { exact: true })).toBeVisible()
  await page.keyboard.press('PageUp')
  await page.keyboard.press('p')
  expect(await objects(page)).toHaveLength(2)
  await page.keyboard.press('Delete')
  expect(await objects(page)).toHaveLength(1)
})

test('keys lock and reorder, and History goes back and forth exactly', async ({ desk }) => {
  const { page } = await desk.open((setUp) => [
    ...frameOn(setUp.book, null, { x: 40, y: 40, width: 100, height: 100, name: 'A' }),
    ...frameOn(setUp.book, null, { x: 240, y: 240, width: 100, height: 100, name: 'B' }),
  ])
  const start = await bookOf(page)
  const order = async () => (await objects(page)).map(({ name }) => name)
  await click(page, -500, 60)
  await page.keyboard.press('Control+]')
  expect(await order()).toEqual(['B', 'A'])
  await page.keyboard.press('Control+[')
  expect(await order()).toEqual(['A', 'B'])
  await page.keyboard.press('Control+l')
  expect((await objects(page))[0]!.locked).toBe(true)
  await page.keyboard.press('Delete')
  expect(await objects(page)).toHaveLength(2)
  const last = await bookOf(page)
  const jump = async (name: string | RegExp) => {
    await page.getByRole('button', { name: 'History' }).click()
    await page.getByRole('menuitem', { name }).click()
  }
  await jump(/Start/)
  expect(await bookOf(page)).toEqual(start)
  await jump(/^3\./)
  expect(await bookOf(page)).toEqual(last)
})

test('Delete or Undo during a drag ends it, and the editor stays', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 220, height: 160 }),
  )
  const move = async (key: string) => {
    await page.keyboard.press(key)
    await page.mouse.move(700, 400)
    await page.mouse.up()
    await expect(page.getByRole('application')).toBeVisible()
    await expect(page.locator('.banner-bad')).toHaveCount(0)
  }
  await drag(page, [-450, 100], [-400, 200], { drop: false })
  await move('Delete')
  expect(await objects(page)).toHaveLength(0)
  await page.keyboard.press('p')
  const [frame] = await objects(page)
  const middle = [frame!.x + frame!.width / 2, frame!.y + 20] as [number, number]
  await drag(page, middle, [middle[0] + 30, middle[1] + 60], { drop: false })
  await move('Control+z')
  expect(await objects(page)).toHaveLength(0)
  expect(await names(page)).not.toContain('Move')
})

const withCaption = ({ book, photoIds }: Pick<Desk, 'book' | 'photoIds'>): Command[] => {
  const text = addObject(book, spreadsOf(book)[1]!, 'text', { x: -400, y: 300 })
  const captionId = text.ids[0]!
  const box = { x: 60, y: 60, width: 220, height: 160, captionId }
  return [...text.commands, ...frameOn(book, photoIds[0]!, box)]
}

test('a linked caption goes along when its photo is aligned, placed or cut', async ({ desk }) => {
  const { page } = await desk.open(withCaption)
  const gap = async () => {
    const all = await objects(page)
    const [photo, words] = ['photo', 'text'].map((kind) => all.find((item) => item.kind === kind)!)
    return { at: photo!.x, x: words!.x - photo!.x, y: words!.y - photo!.y }
  }
  const before = await gap()
  await click(page, -450, 80)
  await page.getByRole('button', { name: 'Align right' }).click()
  const aligned = await gap()
  expect(aligned.at).not.toBeCloseTo(before.at)
  expect(aligned.x).toBeCloseTo(before.x)
  await page.getByRole('switch', { name: 'Precise' }).click()
  await page.getByLabel('X', { exact: true }).fill('1in')
  await page.keyboard.press('Enter')
  const placed = await gap()
  expect(placed.at).toBeCloseTo(72 - 576)
  expect(placed.x).toBeCloseTo(before.x)
  expect(placed.y).toBeCloseTo(before.y)
  await page.getByRole('application').focus()
  await page.keyboard.press('Control+x')
  await expect.poll(async () => (await objects(page)).length).toBe(0)
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await objects(page)).length).toBe(2)
})

test('exact position and size leave locked objects alone', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) => [
    ...frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 150, height: 100, locked: true }),
    ...frameOn(book, photoIds[1]!, { x: 60, y: 300, width: 150, height: 100 }),
  ])
  await page.getByRole('switch', { name: 'Precise' }).click()
  await click(page, -500, 80)
  const point = await at(page, -500, 320)
  await page.keyboard.down('Shift')
  await page.mouse.click(point.x, point.y)
  await page.keyboard.up('Shift')
  await page.getByLabel('X', { exact: true }).fill('2in')
  await page.keyboard.press('Enter')
  await page.getByLabel('Width', { exact: true }).fill('3in')
  await page.keyboard.press('Enter')
  expect(await boxes(page)).toEqual([
    [60 - 576, 60, 150, 100],
    [144 - 576, 300, 216, 100],
  ])
})
