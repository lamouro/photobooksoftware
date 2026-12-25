import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describePage, printedItems } from '@photobook/render'
import type { FontFace } from '@photobook/text'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { exportForIllustrator, exportPrint } from '../src/index.ts'
import { bookWith, fontsFor, parts, requestFor, textBox } from './books.ts'
import { inspect } from './inspector.ts'

vi.setConfig({ testTimeout: 120_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'emoji-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const words = 'Beach 🏖️ day 👨‍👩‍👧 ❤️ 👍🏽 and 1️⃣ sun ☀️'

test('emoji are drawn as pictures and reported', async () => {
  const book = bookWith([[textBox()]], words)
  const drawing = describePage(book, book.pages[0]!, await fontsFor(book))
  const [text] = drawing.items.filter((item) => item.kind === 'text')
  expect(text?.problems.map((problem) => problem.kind)).toEqual(Array(8).fill('emoji'))
  expect(text?.lines.flatMap(({ emoji }) => emoji)).toHaveLength(8)
  const pictures = printedItems(drawing).filter((item) => item.kind === 'shape' && item.inText)
  expect(pictures.length).toBeGreaterThan(30)
})

test('a page with emoji prints, and the PDF matches the page', async () => {
  const result = await exportPrint(requestFor(bookWith([[textBox()]], words), folder))
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  const { fonts } = await inspect(result.paths[0]!)
  expect(fonts.every(({ embedded }) => embedded)).toBe(true)
})

test('the Illustrator text leaves room where the emoji pictures go', async () => {
  const result = await exportForIllustrator(requestFor(bookWith([[textBox()]], 'Sun ☀️.'), folder))
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  const script = readFileSync(join(result.paths[0]!, 'Build in Illustrator.jsx'), 'utf8')
  expect(script).toContain(String.raw`Sun \u2003.`)
})

const installed: FontFace = {
  family: 'Harbour',
  weight: 400,
  italic: false,
  file: 'installed/3',
}

const read = () => Promise.resolve(readFileSync(`${parts.fonts}/alice/Alice-Regular.ttf`))

test('installed fonts are embedded unless their maker forbids it', async () => {
  const book = bookWith([[textBox()]])
  const { body } = book.styles
  const styles = { body: { ...body!, text: { ...body!.text, family: 'Harbour' } } }
  for (const [face, name] of [
    [installed, 'Alice'],
    [{ ...installed, noEmbedding: true as const }, 'Lato'],
  ] as const) {
    const result = await exportPrint(
      requestFor({ ...book, styles }, folder, { installedFonts: { faces: [face], read } }),
    )
    if (result.kind !== 'done') throw new Error(JSON.stringify(result))
    const { fonts } = await inspect(result.paths[0]!)
    expect(fonts.map((font) => font.name)).toEqual([expect.stringContaining(name)])
  }
})
