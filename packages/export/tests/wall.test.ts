import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyCommands,
  type Book,
  createBook,
  includedProfiles,
  isBook,
  makeSpec,
  type Wall,
  wallSheet,
  wallSizes,
} from '@photobook/core'
import { applyLayout, changeWall, layouts } from '@photobook/layouts'
import { checkBook, describeBook } from '@photobook/render/check'
import { printedItems } from '@photobook/render'
import sharp from 'sharp'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'
import { exportWall } from '../src/index.ts'
import { Inks } from '../src/inks.ts'
import { blankRaster, drawItems } from '../src/raster.ts'
import { wallLeaves } from '../src/wall.ts'
import { fontsFor, photoFile, requestFor } from './books.ts'

vi.setConfig({ testTimeout: 300_000 })

const inch = 72
const density = 24
const profileOf = (id: string) => includedProfiles.find((each) => each.id === id)!
let inks: Inks
beforeAll(async () => {
  inks = await Inks.open('rgb', fileURLToPath(new URL('../assets/srgb.icc', import.meta.url)))
})
let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'wall-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

function wallArt(
  [width, height]: readonly [number, number],
  values: Partial<Wall>,
  { layoutId = 'one-full', profile = 'generic', sharper = 1 } = {},
): Book {
  const photos = Object.fromEntries(
    Object.values(pageBook(5).photos).map((photo) => [
      photo.id,
      { ...photo, width: photo.width * sharper, height: photo.height * sharper },
    ]),
  )
  const trim = { width: width * inch, height: height * inch }
  const spec = makeSpec({
    size: 'wall',
    cover: 'softcover',
    paper: 'standard',
    profile: profileOf(profile),
    trim,
  })
  const start = { ...createBook(spec, { title: 'Harbour' }), photos }
  const [page] = start.pages
  const layout = layouts.find(({ id }) => id === layoutId)!
  const filled = applyCommands(
    start,
    applyLayout(start, page!.id, layout, { photoIds: Object.keys(photos) }).commands,
  )
  return applyCommands(filled, changeWall(filled, filled.pages[0]!, { ...filled.wall!, ...values }))
}

async function picture(book: Book) {
  const fonts = await fontsFor(book)
  const output = {
    inks,
    fonts,
    original: async (id: string) => {
      const photo = book.photos[id]!
      return { bytes: photoFile(photo), width: photo.width, height: photo.height }
    },
  }
  const { width, height, parts, trim } = wallLeaves(book, fonts).at(0)
  const sheet = blankRaster({ x: 0, y: 0, width, height }, density, 3)
  for (const { drawing, area, x, y } of parts) {
    const raster = blankRaster(area, density, 3)
    await drawItems(raster, area, printedItems(drawing), output)
    const [left, top] = [x + area.x, y + area.y].map((at) => Math.round((at * density) / inch))
    for (let row = 0; row < raster.height && row + top! < sheet.height; row++) {
      const columns = Math.min(raster.width, sheet.width - left!)
      const from = row * raster.width * 3
      sheet.data.set(
        raster.data.subarray(from, from + columns * 3),
        ((row + top!) * sheet.width + left!) * 3,
      )
    }
  }
  const at = (x: number, y: number) => {
    const from = (Math.floor(y * density) * sheet.width + Math.floor(x * density)) * 3
    return [...sheet.data.subarray(from, from + 3)]
  }
  return { at, trim, width, height }
}

const far = (a: number[], b: number[]) =>
  Math.max(...a.map((value, index) => Math.abs(value - (b[index] ?? 0))))

const shapes = wallSizes.flatMap(([width, height]) => [
  [width, height] as const,
  [height, width] as const,
])
const depths = [0.75, 1.5]
const every = [...shapes, [10, 10] as const, [6, 60] as const].flatMap((size) =>
  depths.map((depth) => [...size, depth] as const),
)

test.each(every)(
  'every edge is right on %s x %s in with bars of %s in',
  async (width, height, depth) => {
    const reach = depth + 0.5
    const spots = [0.2, 0.5, 0.8].flatMap((share) =>
      [0.15, reach / 2, reach - 0.15].flatMap((out) => [
        {
          edge: [reach - out, reach + share * height],
          front: [reach + out, reach + share * height],
        },
        {
          edge: [reach + width + out, reach + share * height],
          front: [reach + width - out, reach + share * height],
        },
        { edge: [reach + share * width, reach - out], front: [reach + share * width, reach + out] },
        {
          edge: [reach + share * width, reach + height + out],
          front: [reach + share * width, reach + height - out],
        },
      ]),
    )
    const corner = { edge: [reach - 0.3, reach - 0.4], front: [reach + 0.3, reach + 0.4] }
    const values = { depth: depth * inch, turn: 0.5 * inch }

    const mirror = await picture(wallArt([width, height], { ...values, edge: 'mirror' }))
    expect([mirror.width, mirror.height]).toEqual([
      (width + 2 * reach) * inch,
      (height + 2 * reach) * inch,
    ])
    expect(mirror.trim).toEqual({
      x: reach * inch,
      y: reach * inch,
      width: width * inch,
      height: height * inch,
    })
    for (const { edge, front } of [...spots, corner]) {
      expect(far(mirror.at(edge[0]!, edge[1]!), mirror.at(front[0]!, front[1]!))).toBeLessThan(40)
    }

    const fill = { space: 'rgb', r: 12, g: 200, b: 90 } as const
    const plain = await picture(wallArt([width, height], { ...values, edge: 'color', color: fill }))
    for (const { edge, front } of [...spots, corner]) {
      expect(plain.at(edge[0]!, edge[1]!)).toEqual([12, 200, 90])
      expect(far(plain.at(front[0]!, front[1]!), mirror.at(front[0]!, front[1]!))).toBeLessThan(4)
    }

    const wrap = wallArt([width, height], { ...values, edge: 'wrap' })
    const [photo] = wrap.pages[0]!.objects
    expect(photo).toMatchObject({
      x: -reach * inch,
      y: -reach * inch,
      width: (width + 2 * reach) * inch,
      height: (height + 2 * reach) * inch,
    })
    const wrapped = await picture(wrap)
    for (const { edge } of [...spots, corner]) {
      expect(far(wrapped.at(edge[0]!, edge[1]!), [255, 255, 255])).toBeGreaterThan(20)
    }

    const none = wallArt([width, height], { ...values, edge: 'none' })
    expect(wallSheet(none, none.wall!).bleed.left).toBe(9)
    expect(none.pages[0]!.objects[0]).toMatchObject({ x: -9, width: width * inch + 18 })
  },
)

const box = ({ pages: [first] }: Book) =>
  first!.objects.map(({ x, y, width, height }) => [x, y, width, height])

test('changing the edge and back leaves the picture where it was', () => {
  const book = wallArt([16, 20], { edge: 'wrap' })
  const page = book.pages[0]!
  const there = applyCommands(book, changeWall(book, page, { ...book.wall!, edge: 'mirror' }))
  const back = applyCommands(there, changeWall(there, there.pages[0]!, book.wall!))
  expect(box(there)).toEqual([[0, 0, 1152, 1440]])
  expect(box(back)).toEqual(box(book))
})

const grid = (edge: Wall['edge']) =>
  wallArt([24, 36], { edge }, { layoutId: 'four-grid' }).pages[0]!.objects.map(
    ({ x, y, width, height }) => [x, y, width, height],
  )

test('several pictures keep their places on the front', () => {
  expect(grid('mirror')).toHaveLength(4)
  expect(grid('mirror')).toEqual(grid('wrap'))
})

test.each([
  ['cmyk', 'generic'],
  ['srgb', 'home'],
])('the files are the full size and carry the %s profile', async (space, profile) => {
  const book = wallArt([8, 10], { edge: 'mirror' }, { profile })
  expect(isBook(JSON.parse(JSON.stringify(book)))).toBe(true)
  for (const format of ['jpg', 'tiff', 'pdf'] as const) {
    const result = await exportWall({ ...requestFor(book, folder), format })
    if (result.kind !== 'done') throw new Error(JSON.stringify(result))
    expect(result.paths).toEqual([join(folder, `Harbour.${format}`)])
    if (format === 'pdf') continue
    const about = await sharp(result.paths[0]).metadata()
    expect(about).toMatchObject({ space, width: 3600, height: 4200, density: 300 })
    expect(about.icc?.length).toBeGreaterThan(300)
  }
})

test('the largest usual size exports in every format', async () => {
  const book = wallArt([24, 36], { edge: 'mirror' }, { sharper: 3 })
  for (const format of ['jpg', 'tiff', 'pdf'] as const) {
    const result = await exportWall({ ...requestFor(book, folder), format })
    if (result.kind !== 'done') throw new Error(JSON.stringify(result))
    if (format === 'pdf') continue
    const {
      width,
      height,
      density: dots = 0,
    } = await sharp(result.paths[0], {
      limitInputPixels: false,
    }).metadata()
    expect(dots).toBeGreaterThanOrEqual(150)
    expect([width / dots, height / dots].map((side) => Math.round(side * 10) / 10)).toEqual([
      28, 40,
    ])
  }
})

const levelFor = async (size: readonly [number, number], dots: number) => {
  const book = wallArt(size, { edge: 'mirror' })
  const pixels = { width: size[0] * dots, height: size[1] * dots }
  const photos = Object.fromEntries(
    Object.values(book.photos).map((photo) => [photo.id, { ...photo, ...pixels }]),
  )
  const next = { ...book, photos }
  const fonts = await fontsFor(next)
  return checkBook({ book: next, drawings: describeBook(next, fonts), fonts }).flatMap(
    ({ check }) => (['CHK-7', 'CHK-8'].includes(check) ? [check] : []),
  )
}

test('150 DPI is good, and 100 will do above 16 x 20 in', async () => {
  expect(await levelFor([16, 20], 150)).toEqual([])
  expect(await levelFor([16, 20], 149)).toEqual(['CHK-7'])
  expect(await levelFor([18, 24], 150)).toEqual([])
  expect(await levelFor([18, 24], 149)).toEqual(['CHK-8'])
  expect(await levelFor([18, 24], 100)).toEqual(['CHK-8'])
  expect(await levelFor([24, 36], 99)).toEqual(['CHK-7'])
})
