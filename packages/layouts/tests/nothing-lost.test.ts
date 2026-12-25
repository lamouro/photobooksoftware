import { readFile } from 'node:fs/promises'
import {
  addSpread,
  allPages,
  applyCommands,
  type Book,
  canResize,
  type Command,
  drawBarcode,
  duplicateSpread,
  edit,
  facingPages,
  fillYear,
  fitChoices,
  type History,
  type Id,
  insidesOf,
  isBook,
  type Isbn,
  isChange,
  linkedBoxes,
  makeSpec,
  jump,
  newId,
  type PageObject,
  pageCountProblem,
  pageLimits,
  readIsbn,
  redo,
  removeBarcode,
  resizableSizes,
  type SizeId,
  sizeOf,
  spreadPages,
  spreadsOf,
  startHistory,
  swapSides,
  undo,
} from '@photobook/core'
import { Fonts } from '@photobook/text'
import { expect, test, vi } from 'vitest'
import { photoFrame, textBox } from '../../core/tests/sample-book.ts'
import { randomFrom } from '../../core/tests/random-edits.ts'
import {
  addPagesUntilItFits,
  applyTheme,
  autoflow,
  changeSpec,
  changeWall,
  contentsPage,
  continueOnNextPage,
  draftBook,
  fillEmpty,
  keepInStep,
  layoutFromPage,
  layouts,
  layOut,
  linkBoxes,
  magazineLayouts,
  mirrorPage,
  placeText,
  recolorTheme,
  redoSpread,
  resizeBook,
  respace,
  shrinkToFit,
  shufflePhotos,
  spineText,
  themes,
  unlinkBox,
  usualChoices,
  withCover,
  withTray,
} from '../src/index.ts'
import { lostBetween } from '../src/lost.ts'
import { prose } from './long-text.ts'
import { profile, sampleBook, samplePhoto, shapes } from './samples.ts'

vi.setConfig({ testTimeout: 180_000 })

const fonts = new Fonts()
await fonts.load(
  Object.fromEntries(
    [...Object.values(sampleBook().styles), ...themes.flatMap(({ styles = [] }) => styles)].map(
      (style, index) => [String(index), style],
    ),
  ),
  [],
  (file) => readFile(`packages/text/fonts/${file}`),
)

type Listed = { commands: Command[]; photoIds?: Id[]; words?: string[]; isMoved?: true }
const listed = ({ commands, leftOut, words: gone }: ReturnType<typeof draftBook>): Listed => ({
  commands,
  photoIds: leftOut.map(({ photoId }) => photoId),
  words: gone,
})

const isbn = readIsbn('9783161484100') as Isbn

type Action = [name: string, act: () => Command[] | Listed]

const photos = Array.from({ length: 48 }, (_, index) =>
  samplePhoto(index, {
    takenAt: `2024-06-${String(1 + Math.floor(index / 12) * 6).padStart(2, '0')}T09:${String(index).padStart(2, '0')}:00`,
    dateFrom: 'photo',
    caption: index % 3 ? '' : `Photo ${index}`,
    hidden: index % 11 === 10,
  }),
)

const kinds = [
  ...Object.values(shapes),
  ...(['trade-6x9', 'magazine', 'notebook-6x9', 'wall'] satisfies SizeId[]).map((size) =>
    makeSpec({ size, cover: 'softcover', paper: 'standard', profile }),
  ),
]
const notForWall = new Set([
  'add pages',
  'add pages until it fits',
  'contents',
  'copy spread',
  'cover type',
  'draft at the end',
  'draft instead',
  'draft some instead',
  'flow',
  'go on',
  'lock pages',
  'place text',
  'spine',
  'swap sides',
])

function actionsOn(book: Book, random: () => number): Action[] {
  const whole = (limit: number) => Math.floor(random() * limit)
  const one = <T>(items: T[]): T => items[whole(items.length)]!
  const inside = one(book.pages.filter(({ locked }) => !locked))
  const covers = [book.cover, ...insidesOf(book)].filter(({ locked }) => !locked)
  const page = random() < 0.2 && covers.length ? one(covers) : inside
  const spread = facingPages(book, inside.id) ?? [inside]
  const ids = spread.map(({ id }) => id)
  const all = [...layouts, ...(book.issue ? magazineLayouts : []), ...(book.layouts ?? [])]
  const words = `Typed ${newId()}`
  const boxes = allPages(book).flatMap(({ objects }) =>
    objects.filter((object) => object.kind === 'text'),
  )
  const kind = page.kind === 'cover' ? 'cover' : 'page'
  const put = (id: Id, object: PageObject): Command => ({
    type: 'addObjects',
    pageId: id,
    objects: [{ ...object, x: random() * 500, y: random() * 600 }],
  })
  const story = (id: Id): Command => ({
    type: 'putStories',
    stories: [
      { id, paragraphs: [{ styleId: one(Object.keys(book.styles)), runs: [{ text: words }] }] },
    ],
  })
  const draft = (into: 'end' | 'replace', photoIds: Id[] | null = null) =>
    listed(
      draftBook(book, {
        ...usualChoices,
        into,
        photoIds,
        theme: random() < 0.5 ? one(themes) : null,
        captions: one(['none', 'date', 'caption']),
        perPage: one([[1], [3], [6], [1, 2, 4, 6], [2, 5]]),
        seed: whole(100),
      }),
    )
  const linked = one(boxes.filter(({ storyId }) => linkedBoxes(book, storyId).length > 1))
  const visible = allPages(book).flatMap((on) =>
    on.objects.flatMap((box) => (box.kind === 'text' && !box.hidden ? [{ page: on, box }] : [])),
  )
  const box = one(visible)
  const isList = (storyId: Id) =>
    book.stories[storyId]?.paragraphs.some(({ runs }) =>
      runs.some((run) => 'field' in run && run.field === 'contents'),
    )
  const actions: Action[] = [
    ['place text', () => placeText(book, prose(1 + whole(6), 90), inside.id, fonts).commands],
    [
      'go on',
      () => (box && box.page.kind === 'page' ? continueOnNextPage(book, box.box.storyId) : []),
    ],
    [
      'add pages until it fits',
      () => (box ? addPagesUntilItFits(book, box.box.storyId, fonts) : []),
    ],
    [
      'link',
      () => {
        const other = one(visible)
        return box && other ? { commands: linkBoxes(book, box, other), isMoved: true as const } : []
      },
    ],
    [
      'unlink',
      () => (linked ? { commands: unlinkBox(book, linked, fonts), isMoved: true as const } : []),
    ],
    [
      'delete a linked box',
      () => {
        const home = allPages(book).find(({ objects }) => linked && objects.includes(linked))
        return home && linked
          ? [{ type: 'deleteObjects', pageId: home.id, objectIds: [linked.id] }]
          : []
      },
    ],
    ['copy spread', () => withCover(book, duplicateSpread(book, one(spreadsOf(book))))],
    [
      'issue',
      () =>
        book.issue
          ? [{ type: 'changeBook', values: { issue: { ...book.issue, number: words } } }]
          : [],
    ],
    [
      'planner',
      () => {
        if (!book.notebook) return []
        const design = one(['lined', 'week', 'diary'] as const)
        const notebook = { ...book.notebook, design, startsOn: one([null, '2028-01-01']) }
        return [{ type: 'changeBook', values: { notebook } }, ...fillYear(book, notebook)]
      },
    ],
    [
      'wall edge',
      () =>
        book.wall
          ? changeWall(book, book.pages[0]!, {
              ...book.wall,
              edge: one(['wrap', 'mirror', 'color', 'none']),
              depth: 36 + whole(72),
            })
          : [],
    ],
    [
      'barcode',
      () => {
        const removed = removeBarcode(book)
        const gone = removed.flatMap((each) =>
          each.type === 'deleteObjects' ? each.objectIds : [],
        )
        return {
          commands: random() < 0.7 ? drawBarcode(book, isbn) : removed,
          words: boxes
            .filter(({ id }) => gone.includes(id))
            .map((each) => wordsOf(book, each.storyId)),
        }
      },
    ],
    ['layout', () => layOut(book, page.id, one(all.filter((item) => item.kind === kind)))],
    ['layout', () => layOut(book, page.id, one(all.filter((item) => item.kind === kind)))],
    [
      'spread layout',
      () =>
        spread.length === 2 && spread.every(({ locked }) => !locked)
          ? layOut(book, inside.id, one(all.filter((item) => item.kind === 'spread')))
          : [],
    ],
    ['theme', () => applyTheme(book, one(themes), all, { reset: random() < 0.3 })],
    [
      'colors',
      () => {
        if (!book.theme) return []
        const { colors } = book.theme
        const next = colors.with(whole(colors.length), one(colors))
        return applyTheme(book, recolorTheme(book.theme, next), all)
      },
    ],
    [
      'cover type',
      () => changeSpec(book, { cover: one(sizeOf(book.spec.size).covers), paper: 'standard' }),
    ],
    [
      'size',
      () => {
        if (!canResize(book.spec)) return []
        const { cover, paper } = book.spec
        const resized = resizeBook(
          book,
          fitChoices({ size: one(resizableSizes).id, cover, paper }),
          all,
        )
        return 'commands' in resized ? resized.commands : []
      },
    ],
    ['redo', () => redoSpread(book, inside.id, whole(5))],
    ['redo', () => redoSpread(book, inside.id, whole(5))],
    ['shuffle', () => shufflePhotos(book, inside.id, random)],
    ['shuffle', () => shufflePhotos(book, inside.id, random)],
    ['mirror', () => withTray(book, ids, mirrorPage(book, inside.id, all))],
    [
      'spacing',
      () => withTray(book, ids, respace(book, inside.id, { gap: random() * 36, margin: 60 }, all)),
    ],
    ['contents', () => contentsPage(book, inside.id, 'Contents')],
    ['fill', () => fillEmpty(book, inside.id)],
    ['draft at the end', () => draft('end')],
    ['draft instead', () => (random() < 0.3 ? draft('replace') : [])],
    ['draft some instead', () => (random() < 0.3 ? draft('replace', ['photo-1', 'photo-2']) : [])],
    [
      'flow',
      () =>
        listed(
          autoflow(book, one(all.filter(({ id }) => id === 'two-columns')), {
            photoIds: null,
            order: 'date',
            into: 'end',
          }),
        ),
    ],
    ['spine', () => spineText(book, fonts).commands],
    ['fit', () => shrinkToFit(book, page.id, fonts)],
    ['add pages', () => withCover(book, addSpread(book, 1 + whole(9)))],
    ['swap sides', () => withCover(book, swapSides(book, spreadsOf(book)[1 + whole(9)]!))],
    [
      'save layout',
      () => [
        {
          type: 'changeBook',
          values: { layouts: [...(book.layouts ?? []), layoutFromPage(book, inside, 'Mine')] },
        },
      ],
    ],
    [
      'type',
      () => {
        const typed = one(boxes)
        return typed && !isList(typed.storyId)
          ? { commands: [story(typed.storyId)], words: [wordsOf(book, typed.storyId)] }
          : []
      },
    ],
    [
      'add text',
      () => {
        const id = newId()
        return [story(id), put(page.id, textBox(id))]
      },
    ],
    ['add photo', () => [put(page.id, photoFrame(one(photos).id))]],
    [
      'lock or hide',
      () => {
        const object = one(page.objects)
        const values = random() < 0.5 ? { locked: !object?.locked } : { hidden: !object?.hidden }
        return object
          ? [{ type: 'changeObjects', pageId: page.id, objects: { [object.id]: values } }]
          : []
      },
    ],
    [
      'group',
      () => [
        {
          type: 'groupObjects',
          pageId: page.id,
          objectIds: page.objects.filter(() => random() < 0.5).map(({ id }) => id),
          groupId: newId(),
        },
      ],
    ],
    [
      'lock pages',
      () =>
        spreadPages(one(spreadsOf(book))).map(({ id }) => ({
          type: 'changePage' as const,
          pageId: id,
          values: { locked: random() < 0.3 },
        })),
    ],
  ]
  return book.wall ? actions.filter(([name]) => !notForWall.has(name)) : actions
}

const lettersIn = (book: Book) =>
  [
    ...new Set(
      allPages(book).flatMap(({ objects }) =>
        objects.flatMap((object) =>
          object.kind === 'text' && !object.hidden ? [object.storyId] : [],
        ),
      ),
    ),
  ]
    .flatMap((id) => Array.from(wordsOf(book, id).replaceAll(/\s/g, '')))
    .toSorted()
    .join('')

const wordsOf = (book: Book, id: Id) =>
  (book.stories[id]?.paragraphs ?? [])
    .map(({ runs }) => runs.map((run) => ('text' in run ? run.text : '')).join(''))
    .join('\n')

const settled = (book: Book) =>
  JSON.parse(
    JSON.stringify({ ...book, header: null, endpapers: null, layouts: book.layouts ?? [] }),
  ) as unknown

test.each([...Array.from({ length: 70 }, (_, index) => index + 1), 140])(
  'random actions %i lose no word and no photo, and undo restores the book',
  (seed) => {
    const random = randomFrom(seed)
    const shape = kinds[seed % kinds.length]!
    const start = sampleBook(shape, photos)
    let history: History = startHistory(
      seed % 2 && !start.wall
        ? applyCommands(start, draftBook(start, { ...usualChoices, into: 'replace' }).commands)
        : start,
    )
    const first = history.book
    const done: string[] = []
    for (let step = 0; step < 60; step += 1) {
      const { book } = history
      const actions = actionsOn(book, random)
      const [name, act] = actions[Math.floor(random() * actions.length)]!
      done.push(name)
      const label = `seed ${seed}: ${done.slice(-6).join(', ')}`
      const attempt = () => {
        try {
          const result = act()
          const all: Listed = Array.isArray(result) ? { commands: result } : result
          const { commands } = all
          if (!commands.length) return { all, next: null }
          const followed = keepInStep(applyCommands(book, commands), fonts)
          return { all, next: edit(history, [...commands, ...followed], { name }) }
        } catch (error) {
          if (error instanceof Error && error.message === pageLimits(book.spec).reason)
            return { all: { commands: [] }, next: null }
          throw new Error(label, { cause: error })
        }
      }
      const { all, next } = attempt()
      if (!next) continue
      history = next
      const { photoIds = [], words = [], isMoved } = all
      const lost = lostBetween(book, history.book)
      expect(
        lost.photoIds.filter((id) => !photoIds.includes(id)),
        label,
      ).toEqual([])
      if (isMoved) expect(lettersIn(history.book), label).toBe(lettersIn(book))
      else
        expect(
          lost.words.filter((text) => !words.includes(text)),
          label,
        ).toEqual([])
      if (!pageCountProblem(book)) expect(pageCountProblem(history.book), label).toBeNull()
      expect(isBook(history.book), label).toBe(true)
      expect(isChange(history.steps.at(-1)?.reverse), label).toBe(true)
      const back = undo(history)
      expect(settled(back.book), label).toEqual(settled(book))
      expect(settled(redo(back).book), label).toEqual(settled(history.book))
    }
    expect(settled(jump(history, 0).book)).toEqual(settled(first))
  },
)
