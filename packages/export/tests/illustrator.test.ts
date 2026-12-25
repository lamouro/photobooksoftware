import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bleedBox, type Book, multiply } from '@photobook/core'
import { bounds, describePage, type PhotoItem, printedItems } from '@photobook/render'
import { parse } from 'acorn'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'
import { apply } from '@photobook/render'
import { scriptData } from '../src/script-data.ts'
import { exportForIllustrator, type ExportRequest } from '../src/index.ts'
import {
  black,
  bookWith,
  fontsFor,
  frame,
  rectangle,
  requestFor,
  textBox,
  withProfile,
} from './books.ts'
import { type Item, runScript, type StandIn } from './illustrator-standin.ts'

vi.setConfig({ testTimeout: 180_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'illustrator-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const scriptFile = 'Build in Illustrator.jsx'
const cover = { exportedCover: { width: 1100, height: 440 } }

type Package = { path: string; script: string; links: string[] }

async function build(
  book: Book,
  change: Partial<ExportRequest> & { embedPhotos?: boolean } = {},
): Promise<Package> {
  const result = await exportForIllustrator({ ...requestFor(book, folder), ...change })
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  const [path = ''] = result.paths
  const links = readdirSync(join(path, 'photos')).map((name) => `/package/photos/${name}`)
  return { path, script: readFileSync(join(path, scriptFile), 'latin1'), links }
}

async function allLines(book: Book): Promise<string[][]> {
  const fonts = await fontsFor(book)
  return book.pages.flatMap((page) =>
    printedItems(describePage(book, page, fonts)).flatMap((item) =>
      item.kind === 'text' ? [item.lines.filter(({ fits }) => fits).map(({ text }) => text)] : [],
    ),
  )
}

const letters = (text: string) => text.replaceAll(/[\s\p{Cc}\u200b\u00ad]/gu, '')

async function run(
  book: Book,
  { script, links }: Package,
  change: { version?: string; fonts?: string[]; files?: string[]; broken?: boolean } = {},
): Promise<StandIn> {
  const { version, fonts, files = [], broken } = change
  const known = (await allLines(book)).toSorted((a, b) => b.join('').length - a.join('').length)
  const loaded = await fontsFor(book)
  return runScript(script, {
    ...(version ? { version } : {}),
    fonts:
      fonts ??
      loaded.faces.flatMap((face) => {
        try {
          return [loaded.font(face).postscriptName ?? '']
        } catch {
          return []
        }
      }),
    files: [...links, ...files],
    linesOf: (contents) => {
      if (broken) return [contents]
      const paragraphs = contents.split('\r').map((part) => /^(•|\d+\.)\t/.exec(part)?.[1] ?? '')
      const without = letters(contents.replaceAll(/(^|\r)(•|\d+\.)\t/g, '$1'))
      const lines = known.find((list) => without.startsWith(letters(list.join('')))) ?? [contents]
      const starts = new Map<number, string>()
      let start = 0
      for (const [index, part] of contents.split('\r').entries()) {
        starts.set(start, paragraphs[index] ?? '')
        start += letters(part.replace(/^(•|\d+\.)\t/, '')).length
      }
      let at = 0
      return lines.map((line) => {
        const marker = starts.get(at) ?? ''
        starts.delete(at)
        at += letters(line).length
        return marker + line
      })
    },
  })
}

function uncut(item: Item): Item {
  const [, inside] = (item.items ?? []) as Item[]
  const isCut = item.clipped && inside && (inside.kind !== 'placed' || inside.name === 'Shadow')
  return isCut ? inside : item
}

const layerOf = ({ documents }: StandIn, name: string, index = 0): Item[] =>
  (documents[index]?.layers.find((layer) => layer.name === name)?.items ?? []).map(uncut)

const masksIn = (items: Item[]): Item[] =>
  items.flatMap((item) => [
    ...(item.clipping ? [item] : []),
    ...masksIn((item.items ?? []) as Item[]),
  ])
const reachOf = (points: unknown) => {
  const xs = (points as { anchor: [number, number] }[]).map(({ anchor }) => anchor[0])
  return [Math.min(...xs), Math.max(...xs)] as const
}

function cornersOf({ position, width, height, angle }: Item): [number, number][] {
  const [left = 0, top = 0] = position as number[]
  const [w, h] = [Number(width), Number(height)]
  const turn = (Number(angle) * Math.PI) / 180
  const [x, y] = [left + w / 2, top - h / 2]
  return [
    [-w / 2, h / 2],
    [w / 2, h / 2],
    [w / 2, -h / 2],
    [-w / 2, -h / 2],
  ].map(([dx = 0, dy = 0]) => [
    x + dx * Math.cos(turn) - dy * Math.sin(turn),
    y + dx * Math.sin(turn) + dy * Math.cos(turn),
  ])
}

test('every object is built in the right place, on the right layer', async () => {
  const book = pageBook(12)
  const made = await build(book)
  const seen = await run(book, made)
  expect(seen.error).toBeNull()
  expect(seen.alerts).toEqual([expect.stringContaining('Pages built: 12')])
  expect(seen.alerts[0]).not.toContain('To check')
  expect(seen.calls).toEqual(['addDocument Print false'])
  const [document] = seen.documents
  expect(document?.savedAs).toBe('/package/A week by the sea.ai')
  expect(document?.layers.map(({ name }) => name)).toEqual([
    'Text',
    'Photos',
    'Background',
    'Guides',
  ])
  expect(document?.layers.at(-1)).toMatchObject({ locked: true, printable: false })
  expect(document?.preset).toMatchObject({
    colorMode: 'DocumentColorSpace.CMYK',
    documentBleedOffsetRect: [9, 9, 9, 9],
  })
  expect(document?.artboards.map(({ name }) => name)).toEqual(
    book.pages.map((_, index) => `Page ${index + 1}`),
  )
  const boards = document?.artboards.map(({ artboardRect }) => artboardRect) ?? []
  for (const [index, [left = 0, top = 0, right = 0, bottom = 0]] of boards.entries()) {
    expect([right - left, top - bottom]).toEqual([500, 420])
    for (const [x = 0, y = 0] of boards.slice(index + 1)) {
      expect(Math.abs(x - left) >= 518 || Math.abs(y - top) >= 438).toBe(true)
    }
  }

  const fonts = await fontsFor(book)
  const groups = layerOf(seen, 'Photos')
    .filter(({ kind }) => kind === 'group')
    .toReversed()
  const backgrounds = layerOf(seen, 'Background').filter(
    ({ kind, clipped }) => kind === 'group' && clipped,
  )
  const texts = layerOf(seen, 'Text').toReversed()
  const shadows = layerOf(seen, 'Photos').filter(({ kind }) => kind === 'placed')
  const drawings = book.pages.map((page) => printedItems(describePage(book, page, fonts)))
  const count = (kind: string) => drawings.flat().filter((item) => item.kind === kind).length
  expect(groups.length + backgrounds.length).toBe(count('photo'))
  expect(shadows).toHaveLength(count('shadow'))

  let textAt = 0
  let photoAt = 0
  for (const [index, items] of drawings.entries()) {
    const [left = 0, top = 0] = boards[index] ?? []
    const photos = items.filter(
      (item): item is PhotoItem => item.kind === 'photo' && item.objectId !== null,
    )
    for (const item of photos) {
      const group = groups[photoAt++]
      const [mask, placed] = (group?.items ?? []) as Item[]
      if (!mask || !placed) throw new Error('A photo was not built')
      expect(mask).toMatchObject({ kind: 'path', clipping: true, closed: true })
      expect(group?.clipped).toBe(true)
      const matrix = multiply(item.matrix, item.picture)
      const corners = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([x = 0, y = 0]) => apply(matrix, x, y))
      for (const [x, y] of cornersOf(placed)) {
        const gaps = corners.map(([cx, cy]) => Math.hypot(left + cx - x, top - cy - y))
        expect(Math.min(...gaps)).toBeLessThan(0.01)
      }
      const points = mask.points as { anchor: [number, number] }[]
      const shown = bounds(item.clip, item.matrix)
      const area = bleedBox(describePage(book, book.pages[index]!, fonts))
      const isInside =
        shown.x >= area.x &&
        shown.y >= area.y &&
        shown.x + shown.width <= area.x + area.width &&
        shown.y + shown.height <= area.y + area.height
      for (const {
        anchor: [x, y],
      } of points) {
        expect(x - left).toBeGreaterThan(area.x - 0.02)
        expect(x - left).toBeLessThan(area.x + area.width + 0.02)
        expect(top - y).toBeGreaterThan(area.y - 0.02)
        expect(top - y).toBeLessThan(area.y + area.height + 0.02)
      }
      if (!isInside) continue
      const [, first = 0, second = 0] = item.clip[0] ?? []
      const [x, y] = apply(item.matrix, first, second)
      expect(points[0]?.anchor[0]).toBeCloseTo(left + x, 5)
      expect(points[0]?.anchor[1]).toBeCloseTo(top - y, 5)
    }
    for (const item of items) {
      if (item.kind !== 'text') continue
      const built = texts[textAt++]
      const wanted = item.paragraphs
        .map(({ marker, spans }) =>
          [marker ? `${marker}\t` : '', ...spans.map(({ text }) => text)].join(''),
        )
        .join('\r')
      expect(built?.contents).toBe(wanted)
      const sizes = ((built?.characters ?? []) as { start: number; end: number }[]).map(
        ({ start, end }) => end - start,
      )
      expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(wanted.length)
      const area = built?.area as { top: number; left: number; width: number; height: number }
      const { frame: box, matrix } = item
      const middle = apply(matrix, box.width / 2, box.height / 2)
      const across = Math.abs(area.left + area.width / 2 - left - middle[0])
      const down = Math.abs(top - (area.top - area.height / 2) - middle[1])
      expect(Math.hypot(across, down)).toBeLessThan(box.height)
      expect(built?.angle).toBeCloseTo((-Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI, 8)
      expect(area.width).toBeCloseTo(box.width - 2 * box.inset, 8)
    }
  }
  expect(textAt).toBe(texts.length)
})

test('text keeps its font, size, color, spacing and alignment', async () => {
  const book = bookWith([[textBox({ x: 100, y: 200, width: 300, height: 100, inset: 10 })]])
  const [body] = Object.values(book.styles)
  if (!body) throw new Error('No style')
  const text = { ...body.text, letterSpacing: 40, underline: true, baseline: 'raised' as const }
  const paragraph = { ...body.paragraph, align: 'justify' as const, list: 'bullet' as const }
  const styled = { ...book, styles: { body: { ...body, text, paragraph } } }
  const seen = await run(styled, await build(styled))
  const [, item] = layerOf(seen, 'Text')
  expect(item?.contents).toBe('•\tLow tide at the harbour')
  expect(item?.characters).toEqual([
    expect.objectContaining({
      start: 0,
      end: 25,
      textFont: { name: 'Lato-Regular' },
      size: 11 * 0.62,
      leading: 11 * 1.4,
      autoLeading: false,
      tracking: 40,
      baselineShift: 11 * 0.34,
      underline: true,
      fillColor: expect.objectContaining({ cyan: 0, magenta: 0, yellow: 0, black: 100 }),
    }),
  ])
  const [layout] = (item?.paragraphs ?? []) as Record<string, unknown>[]
  expect(layout).toMatchObject({
    justification: 'Justification.FULLJUSTIFYLASTLINELEFT',
    hyphenation: false,
    leftIndent: 16.5,
    firstLineIndent: -16.5,
    tabStops: [{ position: 16.5 }],
  })
})

test('the script is plain old JavaScript in plain characters', async () => {
  const { script } = await build(bookWith([[textBox()]], 'Łódź “tide” 🌊'))
  expect(() => parse(script, { ecmaVersion: 3, allowReserved: 'never' })).not.toThrow()
  expect(script).toMatch(/^[\n -~]*$/)
  expect(() => parse('var a = { b: 1, }; f(a,)', { ecmaVersion: 3 })).toThrow()
})

const hostile = [
  `"+app.quit()+"`,
  `'); app.quit(); //`,
  '\\"); app.quit(); (\\"',
  '*/ app.quit() /*',
  '\u2028app.quit()\u2029',
  '</script>${app.quit()}`',
  '#include "other.jsx"',
  'é “quoted” 🌊 \u0000\u0003\ud800',
].join(' ')

test('text and names from a book can never run and never leave the folder', async () => {
  const plain = bookWith([[frame({}), textBox({ height: 200 })]], hostile)
  const [photo] = Object.values(plain.photos)
  if (!photo) throw new Error('No photo')
  const names = [hostile, '..\\..\\con.jpg', '../../up%2F%00.png', '   .jpg', 'x'.repeat(400)]
  const photos = names.map((name, index) => ({ ...photo, id: `photo${index}`, name }))
  const frames = photos.map(({ id }, index) =>
    frame({ id, photoId: id, width: 60, height: 45, x: index * 70 }),
  )
  const book: Book = {
    ...plain,
    title: `../..\\${hostile}`,
    author: hostile,
    photos: Object.fromEntries(photos.map((each) => [each.id, each])),
    pages: plain.pages.map((page) => ({ ...page, objects: [...frames, textBox({ height: 200 })] })),
  }
  const made = await build(book)
  expect(readdirSync(folder)).toHaveLength(1)
  expect(() => parse(made.script, { ecmaVersion: 3 })).not.toThrow()
  expect(made.links).toHaveLength(names.length)
  for (const link of made.links)
    expect(link).toMatch(/^\/package\/photos\/\d{4}[\p{L}\p{N} _-]*\.jpg$/u)
  const seen = await run(book, made)
  expect(seen.error).toBeNull()
  expect(seen.calls).toEqual(['addDocument Print false'])
  expect(layerOf(seen, 'Photos')).toHaveLength(names.length)
  expect(layerOf(seen, 'Text').at(-1)?.contents).toContain(`"+app.quit()+"`)
  expect(seen.documents[0]?.savedAs).toMatch(/^\/package\/[^/\\]+\.ai$/)
})

test('any value written into the script reads back the same', () => {
  const every = Array.from({ length: 0x3000 }, (_, code) => String.fromCharCode(code)).join('')
  const written = scriptData({ every })
  expect(written).toMatch(/^[ -~]*$/)
  expect(JSON.parse(written)).toEqual({ every })
})

test('what crosses the fold is cut at each page', async () => {
  const wide = { x: 40, width: 920, height: 300 }
  const border = { width: 4, color: black, position: 'inside' as const }
  const crossing = [
    frame({ ...wide, id: 'plain', shadow: { kind: 'soft', opacity: 0.5 } }),
    frame({ ...wide, id: 'oval', shape: 'oval' }),
    frame({ ...wide, id: 'turned', angle: 20, shape: 'rounded', cornerRadius: 30, border }),
    rectangle('block', black, 300, 350),
    textBox({ ...wide, y: 100 }),
  ]
  const book = bookWith([[], crossing, []], 'Low tide at the harbour '.repeat(12).trim())
  const seen = await run(book, await build(book))
  const [document] = seen.documents
  const [, left, right] = document?.artboards.map(({ artboardRect }) => artboardRect) ?? []
  const masks = masksIn(document?.layers.flatMap(({ items }) => items) ?? [])
  const cuts = masks.map(({ points }) => reachOf(points))
  const on = (board: number[] | undefined) =>
    cuts.filter(([from, to]) => from >= board![0]! - 9.01 && to <= board![2]! + 9.01)
  const onEach = crossing.length + 2
  expect(cuts).toHaveLength(2 * onEach)
  expect(on(left)).toHaveLength(onEach)
  expect(on(right)).toHaveLength(onEach)
  const inside = book.spec.profile.bleed.inside
  expect(on(left).every(([, to]) => Math.abs(to - left![2]! - inside) < 0.02)).toBe(true)
  expect(on(right).every(([from]) => Math.abs(right![0]! - inside - from) < 0.02)).toBe(true)
  const ovals = masks.filter(({ points }) => (points as unknown[]).length === 4)
  expect(ovals.length).toBeGreaterThan(0)
})

test('long names are never cut inside a character', async () => {
  const book = bookWith([[frame({})]])
  const photo = book.photos.photo0!
  for (const start of [59, 60]) {
    const name = `${'a'.repeat(start)}\u{20BB7}\u{20BB7}.jpg`
    const title = `${'b'.repeat(start + 20)}\u{20BB7}\u{20BB7}`
    const named = { ...book, title, photos: { ...book.photos, photo0: { ...photo, name } } }
    const seen = await run(named, await build(named))
    expect(seen.error).toBeNull()
    expect(seen.alerts[0]).not.toContain('To check')
    expect(seen.documents[0]?.savedAs).toBe(`/package/${'b'.repeat(start + 20)}.ai`)
  }
})

test('a missing font, a missing photo and other line breaks are listed at the end', async () => {
  const book = bookWith([[frame({}), textBox()], [textBox()]])
  const made = await build(book)
  const without = await run(book, made, { fonts: [] })
  expect(without.alerts[0]).toContain('Pages built: 2')
  expect(without.alerts[0]).toContain('Fonts replaced:\nLato 400')
  expect(layerOf(without, 'Text')).toHaveLength(4)
  const unlinked = await run(book, { ...made, links: [] })
  expect(unlinked.alerts[0]).toMatch(/To check: 1\nPage 1: no file/)
  const differently = await run(bookWith([]), made, { broken: true })
  expect(differently.error).toBeNull()
  const long = bookWith([[textBox({ width: 80 })]])
  const other = await run(long, await build(long), { broken: true })
  expect(other.alerts[0]).toContain('break differently')
  expect(layerOf(other, 'Text').at(-1)?.name).toBe('Check line breaks')
})

test('an older Illustrator gets a message and nothing is built', async () => {
  const book = bookWith([[]])
  const made = await build(book)
  const seen = await run(book, made, { version: '23.1.1' })
  expect(seen.alerts).toEqual([expect.stringContaining('Illustrator 2020 or newer')])
  expect(seen.documents).toEqual([])
  expect((await run(book, made, { version: '30.0' })).documents).toHaveLength(1)
})

test('a long book becomes numbered files, and the cover is its own', async () => {
  const book = withProfile(bookWith(Array.from({ length: 102 }, () => [])), cover)
  const made = await build({
    ...book,
    cover: { ...book.cover, objects: [rectangle('spine', black, 100)] },
  })
  const seen = await run(book, made, { files: ['/package/A week by the sea 2.ai'] })
  expect(seen.calls.filter((call) => call.startsWith('overwrote'))).toEqual([])
  expect(seen.documents.map(({ savedAs }) => savedAs)).toEqual([
    '/package/A week by the sea 1.ai',
    '/package/A week by the sea 2 (2).ai',
    '/package/A week by the sea cover.ai',
  ])
  expect(seen.documents.map(({ artboards }) => artboards.length)).toEqual([100, 2, 1])
  const reach = seen.documents[0]?.artboards.flatMap(({ artboardRect }) => artboardRect) ?? []
  expect(Math.max(...reach.map(Math.abs))).toBeLessThan(8000)
  expect(seen.documents[1]?.artboards.map(({ name }) => name)).toEqual(['Page 101', 'Page 102'])
  const [wrap] = seen.documents[2]?.artboards ?? []
  expect(wrap?.name).toBe('Cover')
  expect(Array.from(wrap?.artboardRect ?? [])).toEqual([0, 0, 1082, -422])
  expect(existsSync(join(made.path, 'cover.pdf'))).toBe(true)
})

test('photos are whole copies in the print colors, linked or embedded', async () => {
  const crop = { ...frame({}).crop, zoom: 3 }
  const book = bookWith([
    [frame({ crop, width: 60, height: 45, shadow: { kind: 'soft', opacity: 0.5 } })],
  ])
  const made = await build(book)
  expect(readdirSync(made.path).toSorted()).toEqual([
    'Build in Illustrator.jsx',
    'HOW TO OPEN.txt',
    'book.pdf',
    'fonts.txt',
    'photos',
  ])
  expect(readFileSync(join(made.path, 'fonts.txt'), 'utf8')).toContain('Lato 400 (Lato-Regular)')
  const [shadow = '', photo = ''] = made.links.map((link) =>
    join(made.path, link.replace('/package/', '')),
  )
  expect(await sharp(photo).metadata()).toMatchObject({ space: 'cmyk', width: 400, height: 300 })
  expect(await sharp(shadow).metadata()).toMatchObject({ hasAlpha: true, format: 'png' })
  const linked = await run(book, made)
  const [group, under] = layerOf(linked, 'Photos')
  expect(((group?.items ?? []) as Item[])[1]?.embedded).toBe(false)
  expect(under).toMatchObject({ kind: 'placed', name: 'Shadow' })
  const embedded = await run(book, await build(book, { embedPhotos: true }))
  const [second] = layerOf(embedded, 'Photos')
  expect(((second?.items ?? []) as Item[])[1]?.embedded).toBe(true)
})

test('an existing package is kept', async () => {
  const book = bookWith([[]])
  const first = await build(book)
  writeFileSync(join(first.path, 'mine.txt'), 'mine')
  const second = await build(book)
  expect(second.path).toBe(`${first.path} (2)`)
  expect(readFileSync(join(first.path, 'mine.txt'), 'utf8')).toBe('mine')
})
