import { writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { _electron, expect, test as base, type Page } from '@playwright/test'
import type { Book } from '@photobook/core'
import { pagesPdf } from '@photobook/export'
import { applyLook, describePage, type PageDrawing } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { build, type Rolldown } from 'vite'
import type { compare } from './drawing/harness.ts'
import { pageBook, paragraphBook, png, samplePixels } from './drawing/samples.ts'

declare global {
  var drawingHarness: { compare: typeof compare }
}

const readFont = (file: string) => readFile(`packages/text/fonts/${file}`)

const test = base.extend<{ home: Page }>({
  home: async ({ playwright: _playwright }, use, info) => {
    const [bundle] = (await build({
      configFile: false,
      logLevel: 'error',
      build: {
        write: false,
        minify: false,
        target: 'chrome156',
        lib: {
          entry: 'apps/desktop/tests/drawing/harness.ts',
          formats: ['iife'],
          name: 'drawingHarness',
        },
      },
    })) as Rolldown.RolldownOutput[]
    const app = await _electron.launch({
      args: [
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
        `--user-data-dir=${info.outputPath('data')}`,
        'dist/app',
      ],
    })
    const page = await app.firstWindow()
    await page.evaluate(`${bundle?.output[0].code};globalThis.drawingHarness = drawingHarness`)
    await use(page)
    await app.close()
  },
})

async function drawBoth(home: Page, book: Book, scale: number, wantInk: boolean) {
  const fonts = new Fonts()
  await fonts.load(book.styles, Object.values(book.stories), readFont)
  const drawings = book.pages.map((page) => describePage(book, page, fonts))
  const photos = Object.values(book.photos)
  const pdf = await pagesPdf(drawings, {
    fonts,
    picture: async ({ photoId, look }) => {
      const photo = photos.find(({ id }) => id === photoId)
      if (!photo) throw new Error(`There is no photo ${photoId}`)
      const pixels = samplePixels(photo)
      applyLook(pixels, 3, look, photo.width)
      return png(photo.width, photo.height, pixels)
    },
  })
  const pictures = Object.fromEntries(
    photos.map((photo) => [
      photo.id,
      png(photo.width, photo.height, samplePixels(photo)).toString('base64'),
    ]),
  )
  const result = await home.evaluate(
    ([sample, bytes, images, pixels, ink]) =>
      globalThis.drawingHarness.compare(sample, bytes, images, pixels, ink),
    [book, Buffer.from(pdf).toString('base64'), pictures, scale, wantInk] as const,
  )
  return { ...result, drawings, onScreen: result.drawings, pdf }
}

const textLines = (drawing: PageDrawing) =>
  drawing.items.flatMap((item) => (item.kind === 'text' ? item.lines : []))
const letters = (text: string) => text.normalize('NFKC').replaceAll(/\s/g, '')

test('30 pages look the same on screen and in the PDF', async ({ home }, info) => {
  test.setTimeout(300_000)
  const { drawings, onScreen, compared, pdf } = await drawBoth(home, pageBook(30), 2, false)
  writeFileSync(info.outputPath('pages.pdf'), pdf)
  expect(onScreen).toEqual(drawings)
  expect(compared).toHaveLength(30)
  const shares = compared.map(({ share }) => share)
  expect(Math.max(...shares)).toBeLessThan(0.01)
})

test('200 paragraphs break the same on screen, in the PDF and in the script data', async ({
  home,
}) => {
  test.setTimeout(300_000)
  const scale = 3
  const { drawings, onScreen, compared, texts } = await drawBoth(home, paragraphBook(200), 3, true)
  const script = JSON.parse(JSON.stringify(drawings)) as PageDrawing[]
  expect(onScreen).toEqual(script)
  let farthest = 0
  let measured = 0
  for (const [index, drawing] of script.entries()) {
    const lines = textLines(drawing)
    expect(lines.length).toBeGreaterThan(0)
    const read = lines.map(() => '')
    for (const { text, x, y } of texts[index] ?? []) {
      const distances = lines.map(({ runs }) =>
        Math.min(
          ...runs.flatMap(({ glyphs }) =>
            glyphs.map((glyph) => Math.hypot(glyph.x - x, glyph.y - y)),
          ),
        ),
      )
      const distance = Math.min(...distances)
      read[distances.indexOf(distance)] += text
      farthest = Math.max(farthest, distance)
    }
    expect(read.map(letters)).toEqual(
      lines.map(({ runs }) => letters(runs.map(({ text }) => text).join(''))),
    )
    for (const { screen, pdf } of compared[index]?.ink ?? []) {
      if (Math.max(screen.amount, pdf.amount) < 1) continue
      measured++
      const distance = Math.hypot(screen.x - pdf.x, screen.y - pdf.y) / scale
      farthest = Math.max(farthest, distance)
    }
  }
  expect(measured).toBeGreaterThan(5000)
  expect(farthest).toBeLessThan(0.5)
})
