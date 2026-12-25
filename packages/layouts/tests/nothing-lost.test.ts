import { readFile } from 'node:fs/promises'
import {
  addSpread,
  allPages,
  applyCommands,
  type Book,
  bookSizes,
  type Command,
  edit,
  facingPages,
  fitChoices,
  type History,
  type Id,
  isBook,
  isChange,
  jump,
  newId,
  type PageObject,
  redo,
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
  applyTheme,
  autoflow,
  changeSpec,
  contentsPage,
  draftBook,
  fillEmpty,
  layoutFromPage,
  layouts,
  layOut,
  mirrorPage,
  recolorTheme,
  redoSpread,
  resizeBook,
  respace,
  shrinkToFit,
  shufflePhotos,
  spineText,
  themes,
  usualChoices,
  withCover,
  withTray,
} from '../src/index.ts'
import { lostBetween } from '../src/lost.ts'
import { sampleBook, samplePhoto, shapes } from './samples.ts'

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

type Listed = { commands: Command[]; photoIds?: Id[]; words?: string[] }
const listed = ({ commands, leftOut, words: gone }: ReturnType<typeof draftBook>): Listed => ({
  commands,
  photoIds: leftOut.map(({ photoId }) => photoId),
  words: gone,
})

type Action = [name: string, act: () => Command[] | Listed]

const photos = Array.from({ length: 48 }, (_, index) =>
  samplePhoto(index, {
    takenAt: `2024-06-${String(1 + Math.floor(index / 12) * 6).padStart(2, '0')}T09:${String(index).padStart(2, '0')}:00`,
    dateFrom: 'photo',
    caption: index % 3 ? '' : `Photo ${index}`,
    hidden: index % 11 === 10,
  }),
)

function actionsOn(book: Book, random: () => number): Action[] {
  const whole = (limit: number) => Math.floor(random() * limit)
  const one = <T>(items: T[]): T => items[whole(items.length)]!
  const inside = one(book.pages.filter(({ locked }) => !locked))
  const page = random() < 0.2 && !book.cover.locked ? book.cover : inside
  const spread = facingPages(book, inside.id) ?? [inside]
  const ids = spread.map(({ id }) => id)
  const all = [...layouts, ...(book.layouts ?? [])]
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
        density: one(['airy', 'balanced', 'full']),
        seed: whole(100),
      }),
    )
  return [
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
        const { cover, paper } = book.spec
        const resized = resizeBook(book, fitChoices({ size: one(bookSizes).id, cover, paper }), all)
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
        const box = boxes[whole(boxes.length)]
        const isList = book.stories[box?.storyId ?? '']?.paragraphs.some(({ runs }) =>
          runs.some((run) => 'field' in run && run.field === 'contents'),
        )
        return box && !isList
          ? { commands: [story(box.storyId)], words: [wordsOf(book, box.storyId)] }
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
}

const wordsOf = (book: Book, id: Id) =>
  (book.stories[id]?.paragraphs ?? [])
    .map(({ runs }) => runs.map((run) => ('text' in run ? run.text : '')).join(''))
    .join('\n')

const settled = (book: Book) =>
  JSON.parse(
    JSON.stringify({ ...book, header: null, endpapers: null, layouts: book.layouts ?? [] }),
  ) as unknown

test.each(Array.from({ length: 40 }, (_, index) => index + 1))(
  'random actions %i lose no word and no photo, and undo restores the book',
  (seed) => {
    const random = randomFrom(seed)
    const shape = Object.values(shapes)[seed % 3]!
    const start = sampleBook(shape, photos)
    let history: History = startHistory(
      seed % 2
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
          const all = Array.isArray(result) ? { commands: result } : result
          return { all, next: all.commands.length ? edit(history, all.commands, { name }) : null }
        } catch (error) {
          throw new Error(label, { cause: error })
        }
      }
      const { all, next } = attempt()
      if (!next) continue
      history = next
      const { photoIds = [], words = [] } = all
      const lost = lostBetween(book, history.book)
      expect(
        lost.photoIds.filter((id) => !photoIds.includes(id)),
        label,
      ).toEqual([])
      expect(
        lost.words.filter((text) => !words.includes(text)),
        label,
      ).toEqual([])
      expect(isBook(history.book), label).toBe(true)
      expect(isChange(history.steps.at(-1)?.reverse), label).toBe(true)
      const back = undo(history)
      expect(settled(back.book), label).toEqual(settled(book))
      expect(settled(redo(back).book), label).toEqual(settled(history.book))
    }
    expect(settled(jump(history, 0).book)).toEqual(settled(first))
  },
)
