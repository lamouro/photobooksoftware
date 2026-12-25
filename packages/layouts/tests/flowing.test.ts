import {
  applyCommands,
  type Book,
  type Id,
  isBook,
  linkedBoxes,
  pageLimits,
  type Paragraph,
  textArea,
} from '@photobook/core'
import { boxHolding, flowOf } from '@photobook/render'
import { paragraphText } from '@photobook/text'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import {
  addPagesUntilItFits,
  continueOnNextPage,
  keepInStep,
  linkBoxes,
  unlinkBox,
} from '../src/index.ts'
import {
  drawnLetters,
  fonts,
  inStep,
  linesIn,
  prose,
  storyLetters,
  storyOf,
  textBook,
  tradeBook,
  withBoxes,
} from './long-text.ts'

vi.setConfig({ testTimeout: 60_000 })

const small = { width: 200, height: 160 }
const heading = (text: string): Paragraph => ({
  styleId: 'chapter',
  look: { newPage: true },
  runs: [{ text }],
})
const styled = (styleId: string, text: string): Paragraph => ({ styleId, runs: [{ text }] })
const boxesOf = (book: Book, storyId: Id) => linkedBoxes(book, storyId)
const onlyStory = (book: Book): Id =>
  book.pages.flatMap(({ objects }) => objects).find((object) => object.kind === 'text')!.storyId
const edited = (book: Book, change: (paragraphs: Paragraph[]) => Paragraph[]) => {
  const story = storyOf(book)
  return inStep(
    applyCommands(book, [
      { type: 'putStories', stories: [{ ...story, paragraphs: change(story.paragraphs) }] },
    ]),
  )
}
const words = (book: Book, storyId: Id) =>
  book.stories[storyId]!.paragraphs.map(paragraphText).join('')
const lines = (book: Book, storyId: Id) =>
  linesIn(book, storyId).flatMap((box) => box.lines.map(({ text }) => text.trim()))
const named = (from: Book) =>
  from.chapters.map(({ name, startPageId }) => [
    name,
    from.pages.findIndex((page) => page.id === startPageId),
  ])
let blank: Book
beforeAll(async () => {
  blank = await tradeBook()
})

describe('linked boxes', () => {
  test('text runs on from box to box and every letter is drawn once', () => {
    const book = withBoxes(
      prose(3, 30),
      [1, 2, 3, 4, 5].map((page) => ({ width: 200, height: 260, page })),
      blank,
    )
    const id = onlyStory(book)
    expect(drawnLetters(book, id)).toBe(storyLetters(book, id))
    expect(linesIn(book, id).every(({ overflow }) => !overflow)).toBe(true)
  })

  test('a heading never ends a box', () => {
    const story = prose(24, 30).flatMap((paragraph, index) => [
      ...(index % 4 ? [] : [styled('chapter', `Part ${index}`)]),
      styled('heading', `Heading ${index}`),
      { ...paragraph, runs: [{ text: `${index} ${'word '.repeat(5 + 9 * (index % 7))}` }] },
    ])
    for (const height of [150, 190, 230, 270, 310]) {
      const book = withBoxes(
        story,
        Array.from({ length: 60 }, (_, at) => ({ width: 200, height, page: at % 20 })),
        blank,
      )
      const id = onlyStory(book)
      const ends = linesIn(book, id).flatMap((box) => box.lines.at(-1)?.text ?? [])
      expect(ends.length).toBeGreaterThan(8)
      expect(ends.filter((text) => /^(Part|Heading) /.test(text))).toEqual([])
      expect(drawnLetters(book, id)).toBe(storyLetters(book, id))
    }
  })

  test('deleting a box moves its text along', () => {
    const book = withBoxes(
      prose(2),
      [1, 2, 3, 4, 5].map((page) => ({ width: 200, height: 260, page })),
      blank,
    )
    const id = onlyStory(book)
    const { page, box } = boxesOf(book, id)[1]!
    const next = applyCommands(book, [
      { type: 'deleteObjects', pageId: page.id, objectIds: [box.id] },
    ])
    expect(boxesOf(next, id)).toHaveLength(4)
    expect(drawnLetters(next, id)).toBe(storyLetters(book, id))
  })

  test('text past the last box is marked there and nowhere else', () => {
    const book = withBoxes(
      prose(9),
      [1, 2].map((page) => ({ ...small, page })),
      blank,
    )
    const [first, last] = linesIn(book, onlyStory(book))
    expect(first?.overflow).toBeNull()
    expect(last?.overflow?.lines).toBeGreaterThan(0)
  })

  test('no first or last line of a paragraph stands alone', () => {
    for (let height = 90; height < 190; height += 7) {
      const pages = Array.from({ length: 20 }, (_, page) => ({ width: 200, height, page }))
      const book = withBoxes(prose(6, 41), pages, blank)
      const id = onlyStory(book)
      const boxes = linesIn(book, id).map((box) => box.lines)
      const counts = new Map<number, number>()
      for (const { paragraph } of boxes.flat())
        counts.set(paragraph, (counts.get(paragraph) ?? 0) + 1)
      for (const inBox of boxes) {
        for (const at of new Set(inBox.map(({ paragraph }) => paragraph))) {
          const here = inBox.filter(({ paragraph }) => paragraph === at).length
          if (counts.get(at)! > 1) expect(here).toBeGreaterThan(1)
        }
      }
      expect(drawnLetters(book, id)).toBe(storyLetters(book, id))
    }
  })

  test('justified text hyphenates and other text does not', () => {
    const long = 'extraordinary circumstances notwithstanding, responsibilities increasingly '
    const drawn = (align: 'justify' | 'left') => {
      const text = long.repeat(12)
      const book = withBoxes(
        [{ styleId: 'body', look: { align }, runs: [{ text }] }],
        [{ width: 130, height: 500, page: 1 }],
        blank,
      )
      const [box] = linesIn(book, onlyStory(book))
      return box!.lines.map(({ runs }) =>
        runs
          .map((run) => run.text)
          .join('')
          .trimEnd(),
      )
    }
    const ends = drawn('justify').filter((line) => line.endsWith('-'))
    expect(ends.length).toBeGreaterThan(0)
    expect(drawn('left').some((line) => line.endsWith('-'))).toBe(false)
  })

  test('linking joins the text in page order and unlinking leaves every word in place', () => {
    const one = withBoxes(prose(1, 20), [{ ...small, page: 1 }], blank)
    const two = withBoxes(prose(2, 30), [{ ...small, page: 3 }], one)
    const [a, b] = two.pages.flatMap((page) =>
      page.objects.flatMap((box) => (box.kind === 'text' ? [{ page, box }] : [])),
    )
    const joined = applyCommands(two, linkBoxes(two, b!, a!))
    const story = joined.stories[a!.box.storyId]!
    expect(story.paragraphs).toHaveLength(3)
    expect(joined.stories[b!.box.storyId]).toBeUndefined()
    expect(boxesOf(joined, story.id)).toHaveLength(2)

    const wide = withBoxes(
      prose(2),
      [1, 2, 3].map((page) => ({ ...small, page })),
      blank,
    )
    const id = onlyStory(wide)
    const second = boxesOf(wide, id)[1]!
    const split = applyCommands(wide, unlinkBox(wide, second.box, fonts))
    const own = split.pages[2]!.objects[0]
    const newId = own?.kind === 'text' ? own.storyId : ''
    expect(newId).not.toBe(id)
    expect(words(split, id) + words(split, newId)).toBe(words(wide, id))
    expect(lines(split, id)[0]).toBe(lines(wide, id)[0])
    expect(linesIn(split, newId)[0]!.lines[0]!.text).toBe(linesIn(wide, id)[1]!.lines[0]!.text)
  })
})

describe('pages in step with the text', () => {
  test('continuing on the next page uses a blank page, or adds a pair', () => {
    const book = withBoxes(prose(4), [{ ...small, page: 1 }], blank)
    const id = onlyStory(book)
    const next = applyCommands(book, continueOnNextPage(book, id))
    expect(next.pages).toHaveLength(book.pages.length)
    expect(boxesOf(next, id).map(({ page }) => next.pages.indexOf(page))).toEqual([1, 2])
    const last = withBoxes(prose(4), [{ ...small, page: book.pages.length - 1 }], blank)
    const longer = applyCommands(last, continueOnNextPage(last, onlyStory(last)))
    expect(longer.pages).toHaveLength(last.pages.length + 2)
    expect(boxesOf(longer, onlyStory(last))).toHaveLength(2)
  })

  test('pages are added until the text fits and follow it when it grows or shrinks', async () => {
    const book = await textBook(prose(90))
    const { id } = storyOf(book)
    expect(flowOf(book, id, fonts).isOver).toBe(false)
    expect(book.pages.length).toBeGreaterThan(24)
    expect(isBook(book)).toBe(true)
    expect(keepInStep(book, fonts)).toEqual([])
    const longer = edited(book, (paragraphs) => [...paragraphs, ...prose(30)])
    expect(longer.pages.length).toBeGreaterThan(book.pages.length)
    expect(drawnLetters(longer, id)).toBe(storyLetters(longer, id))
    const shorter = edited(longer, (paragraphs) => paragraphs.slice(0, 90))
    expect(shorter.pages.length).toBe(book.pages.length)
    expect(edited(longer, () => prose(1)).pages).toHaveLength(pageLimits(book.spec).least)
  })

  test('a story starts following its pages only when asked', () => {
    const book = withBoxes(prose(9), [{ ...small, page: 1 }], blank)
    const id = onlyStory(book)
    expect(keepInStep(book, fonts)).toEqual([])
    const next = applyCommands(book, addPagesUntilItFits(book, id, fonts))
    expect(next.stories[id]?.addsPages).toBe(true)
    expect(drawnLetters(next, id)).toBe(storyLetters(next, id))
  })

  test('a hidden box and a page with photos waiting are left alone', async () => {
    const book = await textBook(prose(20))
    const { id } = storyOf(book)
    const links = linkedBoxes(book, id)
    const hidden = applyCommands(
      book,
      links.map(({ page, box }) => ({
        type: 'changeObjects',
        pageId: page.id,
        objects: { [box.id]: { hidden: true } },
      })),
    )
    expect(keepInStep(hidden, fonts)).toEqual([])
    const last = links.at(-1)!.page
    const waiting = applyCommands(book, [
      { type: 'changePage', pageId: last.id, values: { tray: ['photo'] } },
    ])
    const short = edited(waiting, () => prose(1))
    expect(short.pages.some(({ tray }) => tray?.includes('photo'))).toBe(true)
  })

  test('a book at its longest keeps the rest of the text and marks it', async () => {
    const book = await textBook(prose(900), 'trade-5x8')
    const { id } = storyOf(book)
    expect(book.pages).toHaveLength(480)
    expect(flowOf(book, id, fonts).isOver).toBe(true)
    expect(book.stories[id]!.paragraphs).toHaveLength(900)
  }, 60_000)

  test('headings become chapters and keep pointing at their page', async () => {
    const book = await textBook([
      heading('Arrival'),
      ...prose(6),
      heading('Harbour'),
      ...prose(6),
      heading('Home'),
    ])
    const starts = named(book)
    expect(starts.map(([name]) => name)).toEqual(['Arrival', 'Harbour', 'Home'])
    expect(starts[0]).toEqual(['Arrival', 0])
    const { id } = storyOf(book)
    expect(boxHolding(book, id, { paragraph: 7, offset: 0 }, fonts)?.page.id).toBe(
      book.chapters[1]?.startPageId,
    )
    const next = edited(book, ([first, ...rest]) => [first!, ...prose(12), ...rest])
    expect(named(next)[1]![1]).toBeGreaterThan(starts[1]![1] as number)
    expect(next.chapters.map((chapter) => chapter.id)).toEqual(
      book.chapters.map((chapter) => chapter.id),
    )
    const fewer = edited(next, (paragraphs) => paragraphs.filter((_, at) => at !== 19))
    expect(fewer.chapters.map(({ name }) => name)).toEqual(['Arrival', 'Home'])
  })

  test('the text area moves outward when the book grows past a margin step', async () => {
    const book = await textBook(prose(560))
    expect(book.pages.length).toBeGreaterThan(150)
    for (const { page, box } of boxesOf(book, storyOf(book).id)) {
      const { x, width } = textArea(book, page)
      expect([box.x, box.width]).toEqual([x, width])
    }
  }, 60_000)
})

test('a 300 page text book reflows in under 2 seconds after an edit', async () => {
  const book = await textBook(prose(650))
  expect(book.pages.length).toBeGreaterThanOrEqual(300)
  const times = [0, 1, 2].map((turn) => {
    const start = performance.now()
    const next = edited(book, (paragraphs) =>
      paragraphs.with(turn, { ...paragraphs[turn]!, runs: prose(5)[turn + 1]!.runs }),
    )
    expect(flowOf(next, storyOf(next).id, fonts).isOver).toBe(false)
    return performance.now() - start
  })
  console.log(book.pages.length, times.map(Math.round))
  expect(Math.min(...times)).toBeLessThan(2000)
  expect(drawnLetters(book, storyOf(book).id)).toBe(storyLetters(book, storyOf(book).id))
}, 60_000)
