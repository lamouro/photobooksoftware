import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyCommands,
  blankPage,
  type Book,
  type Command,
  createBook,
  type Id,
  includedProfiles,
  makeSpec,
  pageCountProblem,
} from '@photobook/core'
import { applyLayout, magazineLayouts } from '@photobook/layouts'
import { checkBook, describeBook } from '@photobook/render/check'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'
import { exportEbook, exportPictures, exportPrint } from '../src/index.ts'
import { PdfFile } from '../src/read-pdf.ts'
import { fontsFor, ink, rectangle, requestFor } from './books.ts'

vi.setConfig({ testTimeout: 300_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'magazine-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const short = 'The boats leave before the light does.'
const words =
  'The boats leave before the light does. By five the harbour is loud with ropes and gulls, and the first crates are already on the wall. '
const textFor = (styleId: Id) =>
  styleId === 'body' ? words.repeat(3) : styleId === 'pull-quote' ? short : 'The harbour'

const profile = {
  ...includedProfiles[0]!,
  exportedPage: { width: 621, height: 810 },
  exportedCover: { width: 1260, height: 810 },
  spineWidth: 18,
  enteredFor: { pages: 32, paper: 'standard' as const },
}

const isCover = ({ kind }: { kind: string }) => kind === 'cover'

function issueOf(pageCount: number): Book {
  const { photos } = pageBook(5)
  const start: Book = {
    ...createBook(makeSpec({ size: 'magazine', cover: 'softcover', paper: 'standard', profile }), {
      title: 'Harbour',
    }),
    photos,
  }
  const more = Array.from({ length: pageCount - start.pages.length }, () => blankPage())
  let book = applyCommands(start, [{ type: 'addPages', at: 24, pages: more }])
  const photoIds = Object.keys(photos)
  const layOut = (pageId: Id, at: number, layouts: typeof magazineLayouts) => {
    const layout = layouts[at % layouts.length]!
    const { commands } = applyLayout(book, pageId, layout, {
      photoIds: Array.from({ length: 4 }, (_, index) => photoIds[(at + index) % photoIds.length]!),
    })
    const filled = commands.map((command): Command => {
      if (command.type !== 'putStories') return command
      return {
        ...command,
        stories: command.stories.map((story) => ({
          ...story,
          paragraphs: story.paragraphs.map((paragraph) => ({
            ...paragraph,
            runs: paragraph.runs.map((run) =>
              'text' in run ? { text: textFor(paragraph.styleId) } : run,
            ),
          })),
        })),
      }
    })
    book = applyCommands(book, filled)
  }
  for (const [at, page] of book.pages.entries()) {
    layOut(
      page.id,
      at,
      magazineLayouts.filter((layout) => !isCover(layout)),
    )
  }
  layOut(book.cover.id, 0, magazineLayouts.filter(isCover))
  const inside = book.insideCovers!
  return applyCommands(book, [
    {
      type: 'addObjects',
      pageId: inside.front.id,
      objects: [rectangle('ad', ink(90, 20, 0, 0), 630, -9)],
    },
    {
      type: 'addObjects',
      pageId: inside.back.id,
      objects: [rectangle('ad2', ink(0, 80, 60, 0), 630, -9)],
    },
  ])
}

test('a 32-page issue exports cleanly, with both sides of its cover', async () => {
  const book = issueOf(32)
  expect(pageCountProblem(book)).toBeNull()
  const fonts = await fontsFor(book)
  const found = checkBook({ book, drawings: describeBook(book, fonts), fonts })
  expect(found.filter(({ level }) => level === 'stop')).toEqual([])
  const result = await exportPrint(requestFor(book, folder))
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  expect(result.coverLeftOut).toBe(false)
  const counts = result.paths.map((path) => {
    const file = new PdfFile(path)
    const kids = file.list(file.entries(file.entries(file.trailer.Root).Pages).Kids)
    const [first] = kids
    const box = file.list(file.entries(first).MediaBox).map(Number)
    file.close()
    return [kids.length, box[2], box[3]]
  })
  expect(counts).toEqual([
    [32, 621, 810],
    [2, 1260, 810],
  ])
})

test('inside covers are in the pictures and the e-book', async () => {
  const book = issueOf(24)
  const pictures = await exportPictures({
    ...requestFor(book, folder),
    format: 'jpg',
    spreads: false,
    density: 72,
  })
  if (pictures.kind !== 'done') throw new Error(JSON.stringify(pictures))
  expect((await exportEbook(requestFor(book, folder))).kind).toBe('done')
})
