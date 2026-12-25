import { expect, test } from 'vitest'
import {
  addSpread,
  applyChange,
  applyCommands,
  type Book,
  bookProblem,
  type Command,
  coverMeasurements,
  createBook,
  difference,
  edit,
  includedProfiles,
  isBook,
  makeSpec,
  pageLimits,
  type PrinterProfile,
  redo,
  type SizeId,
  startHistory,
  undo,
} from '../src/index.ts'
import { black, photoRecord, textBox } from './sample-book.ts'

const make = (size: SizeId, profile: PrinterProfile = includedProfiles[0]!): Book =>
  createBook(makeSpec({ size, cover: 'softcover', paper: 'standard', profile }))
const kinds: SizeId[] = ['trade-6x9', 'magazine', 'notebook-6x9', 'wall']

const photo = photoRecord('a'.repeat(64))
const linked: Command[] = [
  { type: 'putPhotos', photos: [photo] },
  {
    type: 'putStories',
    stories: [
      {
        id: 'long',
        addsPages: true,
        paragraphs: [
          { styleId: 'chapter', look: { newPage: true }, runs: [{ text: 'One' }] },
          { styleId: 'body', runs: [], photoId: photo.id },
        ],
      },
    ],
  },
]
const longText = ({ pages }: Book): Command[] => [
  ...linked,
  { type: 'addObjects', pageId: pages[0]!.id, objects: [textBox('long')] },
  {
    type: 'changeBook',
    values: { chapters: [{ id: 'one', name: 'One', startPageId: pages[0]!.id, storyId: 'long' }] },
  },
]
const inBlackAndWhite = ({ spec }: Book): Command[] => [
  { type: 'changeBook', values: { spec: { ...spec, inside: 'mono' } } },
]
const byEight = ({ spec }: Book): Command[] => [
  {
    type: 'changeBook',
    values: { spec: { ...spec, profile: { ...spec.profile, magazineStep: 8 } } },
  },
]
const issue = ({ insideCovers }: Book): Command[] => [
  { type: 'changeBook', values: { issue: { number: 'No. 9', date: 'May' } } },
  {
    type: 'changePage',
    pageId: insideCovers!.back.id,
    values: { background: { kind: 'color', color: black } },
  },
]
const planner = ({ notebook }: Book): Command[] => [
  {
    type: 'changeBook',
    values: { notebook: { ...notebook!, design: 'week', startsOn: '2028-01-01' } },
  },
]
const edge = ({ wall }: Book): Command[] => [
  { type: 'changeBook', values: { wall: { ...wall!, edge: 'mirror', depth: 90, turn: 0 } } },
]

test.each([
  ['long text', 'trade-6x9', longText],
  ['black and white', 'trade-6x9', inBlackAndWhite],
  ['a printer step', 'magazine', byEight],
  ['an issue and an inside cover', 'magazine', issue],
  ['a planner', 'notebook-6x9', planner],
  ['an edge', 'wall', edge],
] satisfies [string, SizeId, (book: Book) => Command[]][])(
  '%s is saved, undone and redone exactly',
  (_name, size, change) => {
    const book = make(size)
    const history = edit(startHistory(book), change(book))
    const next = history.book
    expect(next).not.toEqual(book)
    expect(isBook(JSON.parse(JSON.stringify(next)))).toBe(true)
    expect(applyChange(book, difference(book, next))).toStrictEqual(next)
    expect(undo(history).book).toStrictEqual(book)
    expect(redo(undo(history)).book).toStrictEqual(next)
  },
)

test('what belongs to one kind of book cannot end up in another', () => {
  for (const size of kinds) {
    expect(bookProblem(make(size))).toBeNull()
    for (const other of kinds.filter((each) => each !== size)) {
      const { spec } = make(other)
      expect(bookProblem({ ...make(size), spec }), `${size} as ${other}`).not.toBeNull()
    }
  }
})

test.each(kinds)('measurements entered for a %s are for that size and page count', (size) => {
  const { least } = pageLimits(make(size).spec)
  const measured: PrinterProfile = {
    ...includedProfiles[0]!,
    exportedPage: { width: 500, height: 700 },
    exportedCover: { width: 1300, height: 760 },
    spineWidth: 20,
    enteredFor: { pages: least, paper: 'standard' },
    measuredFor: { size, cover: 'softcover' },
  }
  const book = make(size, measured)
  expect(book.spec.profile).toEqual(measured)
  expect(coverMeasurements(book)).toBe('current')
  if (size !== 'wall') {
    expect(coverMeasurements(applyCommands(book, addSpread(book, 1)))).toBe('outOfDate')
  }
  for (const other of [...kinds, '8x10' as const].filter((each) => each !== size)) {
    const moved = make(other, book.spec.profile)
    expect(moved.spec.profile.exportedPage).toBeNull()
    expect(coverMeasurements(moved)).toBe('missing')
  }
})
