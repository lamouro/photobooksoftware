import { expect, test } from 'vitest'
import {
  type Book,
  type Command,
  createEditor,
  newId,
  type Paragraph,
  type Story,
} from '@photobook/core'
import {
  pageId,
  photoFrame,
  photoRecord,
  sampleBook,
  textBox,
} from '../../core/tests/sample-book.ts'
import {
  acceptCaptions,
  acceptChapters,
  acceptTitle,
  changesBetween,
  changeSelection,
  chapterScopes,
  forNaming,
  isTask,
  keyPhotos,
  photosOnPages,
  placeIntro,
  selectedText,
} from '../src/index.ts'
import { paragraphText } from '../src/changes.ts'

function oneUndo(book: Book, commands: Command[]): Book {
  const editor = createEditor(book, () => Promise.resolve({ saved: true, lowSpace: false }))
  expect(editor.edit(commands, { name: 'Accept' })).toBe(true)
  const after = editor.state().history.book
  editor.undo()
  const { aiTexts, ...undone } = editor.state().history.book
  expect(aiTexts ?? {}).toEqual({})
  expect(undone).toEqual(book)
  return after
}

test('accepting every caption is one undo and fills empty caption boxes', () => {
  const book = sampleBook()
  const photo = photoRecord('a'.repeat(64))
  const story: Story = { id: newId(), paragraphs: [{ styleId: 'quote', runs: [] }] }
  const box = textBox(story.id)
  const start = oneUndoStart(book, photo, story, box)
  const captions = new Map(Object.keys(start.photos).map((id) => [id, `Caption ${id}`]))
  const after = oneUndo(start, acceptCaptions(start, captions, new Set([photo.id])))
  captions.delete(photo.id)
  expect(after.aiTexts).toEqual(Object.fromEntries(captions))
  expect(Object.values(after.photos).every(({ id, caption }) => caption === `Caption ${id}`)).toBe(
    true,
  )
  expect(after.stories[story.id]?.paragraphs).toEqual([
    { styleId: 'quote', runs: [{ field: 'photoCaption' }] },
  ])
  const typed = Object.values(book.stories)
  expect(typed.every(({ id }) => after.stories[id] === start.stories[id])).toBe(true)
})

function oneUndoStart(
  book: Book,
  photo: ReturnType<typeof photoRecord>,
  story: Story,
  box: ReturnType<typeof textBox>,
): Book {
  return oneUndo(book, [
    { type: 'putPhotos', photos: [photo] },
    { type: 'putStories', stories: [story] },
    {
      type: 'addObjects',
      pageId: pageId(book, 3),
      objects: [photoFrame(photo.id, { captionId: box.id }), box],
    },
  ])
}

test('chapter names, the title and the introduction are each one undo', () => {
  const book = sampleBook()
  const [chapter] = book.chapters
  const named = oneUndo(book, acceptChapters(book, new Map([[chapter!.id, 'By the sea']])))
  expect(named.chapters[0]?.name).toBe('By the sea')
  const titled = oneUndo(book, acceptTitle({ title: 'Sea', subtitle: 'Summer' }))
  expect([titled.title, titled.subtitle]).toEqual(['Sea', 'Summer'])
  const page = pageId(book, 5)
  const placed = oneUndo(book, placeIntro(book, page, 'Hello'))
  expect(placed.pages[5]?.objects).toHaveLength(1)
})

const apply = (before: string, after: string) =>
  changesBetween(before, after).reduceRight(
    (text, { from, to, text: added }) => text.slice(0, from) + added + text.slice(to),
    before,
  )

test.each([
  ['Teh sea was calm', 'The sea was calm'],
  ['', 'Added'],
  ['Gone', ''],
  ['The 🙂 sea , calm', 'The 🙂 sea, very calm indeed'],
  ['Page \ufffc of teh book', 'Page \ufffc of the book'],
  ['a b c d e f', 'b a c e d f g'],
])('changes turn %j into %j', (before, after) => {
  expect(apply(before, after)).toBe(after)
})

const long = (word: string) => Array.from({ length: 1500 }, (_, i) => `${word}${i}`).join(' ')

test('a very long rewrite is still one correct change', () => {
  expect(apply(long('a'), long('b'))).toBe(long('b'))
})

test('accepted changes keep the look of the text around them and touch only the selection', () => {
  const bold = { weight: 700 }
  const paragraphs: Paragraph[] = [
    { styleId: 'body', runs: [{ text: 'Teh first' }] },
    {
      styleId: 'body',
      runs: [{ text: 'Page ' }, { field: 'pageNumber' }, { text: ' of teh', look: bold }],
    },
  ]
  const story: Story = { id: 's', paragraphs }
  const selection = {
    storyId: 's',
    from: { paragraph: 0, offset: 4 },
    to: { paragraph: 1, offset: 13 },
  }
  const text = selectedText(story, selection)
  expect(text).toEqual(['first', 'Page \ufffc of teh'])
  const wanted = ['First', 'Page \ufffc of the']
  const next = changeSelection(
    story,
    selection,
    text.map((before, index) => changesBetween(before, wanted[index]!)),
  )
  expect(next.paragraphs.map(paragraphText)).toEqual(['Teh First', 'Page \ufffc of the'])
  expect(next.paragraphs[1]?.runs.at(-1)).toEqual({ text: 'the', look: bold })
  expect(next.paragraphs[1]?.runs).toContainEqual({ field: 'pageNumber' })
})

test('photos and dates come from the pages of each chapter', () => {
  const book = sampleBook()
  const [first, second] = Object.keys(book.photos)
  expect(photosOnPages([book.pages[0]!])).toEqual([first])
  expect(chapterScopes(book)).toMatchObject([
    { name: 'One', from: '2024-07-01', to: '2024-07-01', photoIds: [second] },
  ])
  const many = { id: 'c', name: '', from: null, to: null, photoIds: 'abcdefghij'.split('') }
  expect(forNaming([many])[0]?.photoIds).toEqual(['a', 'd', 'g', 'j'])
  expect(keyPhotos(book)).toEqual([first, second])
})

test('a request of another shape or size is refused', () => {
  expect(isTask({ kind: 'tidy', paragraphs: ['a'] })).toBe(true)
  expect(isTask({ kind: 'tidy', paragraphs: ['a'.repeat(20_001)] })).toBe(false)
  expect(isTask({ kind: 'tidy', paragraphs: ['a'], system: 'x' })).toBe(false)
  const photoIds = Array.from({ length: 201 }, (_, index) => `p${index}`)
  expect(isTask({ kind: 'choose', photoIds, amount: 5 })).toBe(false)
  expect(isTask({ kind: 'choose', photoIds: photoIds.slice(1), amount: 5 })).toBe(true)
})
