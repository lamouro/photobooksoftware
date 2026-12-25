import {
  applyCommands,
  createBook,
  type Paragraph,
  type Run,
  type Story,
  type TextLook,
  type TextStyle,
} from '@photobook/core'
import { expect, test } from 'vitest'
import { randomFrom, type Random } from '../../core/tests/random-edits.ts'
import { pageId, spec, textBox } from '../../core/tests/sample-book.ts'
import {
  changeLook,
  changeParagraphs,
  clearLook,
  findText,
  isEmptyRange,
  lookBefore,
  paragraphText,
  placeIn,
  plainText,
  rangeOf,
  replaceMatches,
  replaceText,
  setStyle,
  sharedLook,
  stepFrom,
  textIn,
  wholeRange,
  wordAt,
} from './index.ts'

const { styles } = createBook(spec)
const body = styles.body!
const story = (...paragraphs: Run[][]): Story => ({
  id: 'story',
  paragraphs: paragraphs.map((runs) => ({ styleId: 'body', runs })),
})
const at = (paragraph: number, offset: number) => ({ paragraph, offset })
const lines = ({ paragraphs }: Story) => paragraphs.map(paragraphText)

type Letter = { unit: string; look: string }
const flat = ({ paragraphs }: Story): Letter[][] =>
  paragraphs.map(({ runs }) =>
    runs.flatMap((run) => {
      const look = JSON.stringify(run.look ?? {})
      return 'text' in run
        ? run.text.split('').map((unit) => ({ unit, look }))
        : [{ unit: run.field, look }]
    }),
  )

const looks: Partial<TextLook>[] = [
  { italic: true },
  { weight: 700 },
  { size: 20 },
  { size: body.text.size },
  { color: { space: 'rgb', r: 1, g: 2, b: 3 }, underline: true },
]

function randomRuns(random: Random): Run[] {
  const whole = (limit: number) => Math.floor(random() * limit)
  return Array.from({ length: whole(4) }, () => {
    const look = random() < 0.4 ? looks[whole(3)] : undefined
    const run: Run =
      random() < 0.2
        ? { field: 'author' }
        : { text: 'one two, three'.slice(whole(6), 6 + whole(8)) }
    return look ? { ...run, look } : run
  })
}

function isTidy({ paragraphs }: Story): boolean {
  return paragraphs.every(({ runs, look }) => {
    const empty = runs.filter((run) => 'text' in run && !run.text).length
    const isAlone = empty <= 1 && (!empty || runs.length === 1)
    const isJoined = runs.every((run, index) => {
      const next = runs[index + 1]
      const isBoth = next && 'text' in run && 'text' in next
      return !isBoth || JSON.stringify(run.look) !== JSON.stringify(next.look)
    })
    return isAlone && isJoined && (!look || Object.keys(look).length > 0)
  })
}

test.each([1, 2, 3, 4])('1,000 random edits match a plain list of letters, set %i', (seed) => {
  const random = randomFrom(seed)
  const whole = (limit: number) => Math.floor(random() * limit)
  let now = story([])
  const place = () => {
    const paragraph = whole(now.paragraphs.length)
    return at(paragraph, whole(paragraphText(now.paragraphs[paragraph]!).length + 1))
  }
  for (let count = 0; count < 1000; count += 1) {
    const range = rangeOf(place(), place())
    const { from, to } = range
    const before = flat(now)
    if (random() < 0.65) {
      const isBig = now.paragraphs.length > 12
      const added = isBig ? [[]] : Array.from({ length: 1 + whole(3) }, () => randomRuns(random))
      const { story: next, end } = replaceText(now, range, added)
      const [head, tail] = [
        before[from.paragraph]!.slice(0, from.offset),
        before[to.paragraph]!.slice(to.offset),
      ]
      const middle = flat(story(...added))
      middle[0] = [...head, ...middle[0]!]
      const expectedEnd = at(from.paragraph + middle.length - 1, middle.at(-1)!.length)
      middle[middle.length - 1] = [...middle.at(-1)!, ...tail]
      expect(flat(next)).toEqual(
        before.toSpliced(from.paragraph, to.paragraph - from.paragraph + 1, ...middle),
      )
      expect(end).toEqual(expectedEnd)
      expect(placeIn(next, end)).toEqual(end)
      now = next
    } else {
      const values = looks[whole(looks.length)]!
      const next = changeLook(now, styles, range, values)
      flat(next).forEach((letters, paragraph) =>
        letters.forEach(({ unit, look }, offset) => {
          const old = before[paragraph]![offset]!
          expect(unit).toBe(old.unit)
          const isInside =
            !isEmptyRange(rangeOf(from, at(paragraph, offset + 1))) &&
            paragraph * 1e6 + offset >= from.paragraph * 1e6 + from.offset &&
            paragraph * 1e6 + offset < to.paragraph * 1e6 + to.offset
          const wanted = { ...body.text, ...JSON.parse(old.look), ...(isInside && values) }
          expect({ ...body.text, ...JSON.parse(look) }).toEqual(wanted)
          expect(JSON.parse(look)).not.toHaveProperty('size', body.text.size)
        }),
      )
      now = next
    }
    expect(isTidy(now)).toBe(true)
    expect(now.paragraphs.length).toBeGreaterThan(0)
  }
})

test('splitting keeps the style, and a new line keeps the look being typed', () => {
  const look = { italic: true }
  const { story: split, end } = replaceText(
    story([{ text: 'plain' }, { text: 'slanted', look }]),
    { from: at(0, 12), to: at(0, 12) },
    [[], []],
  )
  expect(end).toEqual(at(1, 0))
  expect(lookBefore(split, end)).toEqual(look)
  expect(split.paragraphs[1]).toEqual({ styleId: 'body', runs: [{ text: '', look }] })
})

test('joining an empty line to the next one keeps the format of the text', () => {
  const titled: Story = {
    id: 'story',
    paragraphs: [
      { styleId: 'body', runs: [] },
      { styleId: 'title', runs: [{ text: 'Summer' }] },
    ],
  }
  const { story: joined } = replaceText(titled, { from: at(0, 0), to: at(1, 0) }, [[]])
  expect(joined.paragraphs).toEqual([titled.paragraphs[1]])
  const { story: typed } = replaceText(titled, wholeRange(titled), [[{ text: 'New' }]])
  expect(typed.paragraphs).toEqual([{ styleId: 'body', runs: [{ text: 'New' }] }])
})

test('a style change reaches every use and keeps changes made by hand', () => {
  const range = { from: at(0, 4), to: at(0, 8) }
  const changed = changeLook(story([{ text: 'one two three' }]), styles, range, { size: 30 })
  const bigger: TextStyle = { ...body, text: { ...body.text, size: 14, family: 'Alice' } }
  const { text } = sharedLook({ body: bigger }, [{ story: changed, range }])
  expect(text).toMatchObject({ size: 30, family: 'Alice' })
  const rest = sharedLook({ body: bigger }, [{ story: changed, range: wholeRange(changed) }])
  expect(rest.text.size).toBeUndefined()
  expect(rest.isChanged).toBe(true)
  const cleared = clearLook(changed, wholeRange(changed))
  expect(cleared).toEqual(story([{ text: 'one two three' }]))
})

test('paragraph settings, styles and shared values', () => {
  const two = story([{ text: 'a' }], [{ text: 'b' }])
  const first = { from: at(0, 0), to: at(0, 1) }
  const centered = changeParagraphs(two, styles, first, { align: 'center' })
  expect(centered.paragraphs.map(({ look }) => look)).toEqual([{ align: 'center' }, undefined])
  expect(changeParagraphs(centered, styles, first, { align: 'left' })).toEqual(two)
  const parts = [{ story: centered, range: wholeRange(centered) }]
  expect(sharedLook(styles, parts).paragraph).not.toHaveProperty('align')
  expect(sharedLook(styles, parts).styleId).toBe('body')
  const titled = setStyle(two, first, 'title')
  expect(sharedLook(styles, [{ story: titled, range: wholeRange(titled) }]).styleId).toBeNull()
})

test('the caret steps over whole letters, words, fields and lines', () => {
  const text = story([{ text: 'e\u0301👍🏽 to-day' }, { field: 'author' }], [{ text: 'next' }])
  const steps = [at(0, 0)]
  for (let count = 0; count < 4; count += 1) {
    steps.push(stepFrom(text, steps.at(-1)!, 1, 'character'))
  }
  expect(steps.map(({ offset }) => offset)).toEqual([0, 2, 6, 7, 8])
  expect(stepFrom(text, at(0, 14), 1, 'character')).toEqual(at(1, 0))
  expect(stepFrom(text, at(1, 0), -1, 'character')).toEqual(at(0, 14))
  expect(stepFrom(text, at(1, 4), 1, 'word')).toEqual(at(1, 4))
  expect(stepFrom(text, at(0, 0), -1, 'word')).toEqual(at(0, 0))
  expect(wordAt(text, at(1, 2))).toEqual({ from: at(1, 0), to: at(1, 4) })
  expect(wordAt(story([]), at(0, 0))).toEqual({ from: at(0, 0), to: at(0, 0) })
})

test('copied text keeps its lines and fills in fields', () => {
  const text = story([{ text: 'By ' }, { field: 'author' }], [{ text: 'end' }])
  const part = textIn(text, { from: at(0, 1), to: at(1, 2) })
  expect(plainText(part, { author: 'Ann' })).toBe('y Ann\nen')
})

function bookWith(text: Paragraph[][], locked = false) {
  const book = createBook(spec)
  const stories = text.map((paragraphs, index) => ({ id: `s${index}`, paragraphs }))
  return applyCommands(book, [
    { type: 'putStories', stories },
    ...stories.map(({ id }, index) => ({
      type: 'addObjects' as const,
      pageId: pageId(book, index),
      objects: [{ ...textBox(id), locked }],
    })),
  ])
}
const loose = { matchCase: false, wholeWords: false }

test('find lists matches by page and replace changes all of them in one step', () => {
  const look = { italic: true }
  const book = bookWith([
    [
      { styleId: 'body', runs: [{ text: 'The sea, the ' }, { text: 'Sea', look }] },
      { styleId: 'body', runs: [{ text: 'seaside (sea.)' }] },
    ],
    [{ styleId: 'body', runs: [{ text: 'It’s the SEA' }] }],
  ])
  const found = findText(book, 'sea', loose)
  expect(found.map((match) => match.found)).toEqual(['sea', 'Sea', 'sea', 'sea', 'SEA'])
  expect(found.map((match) => match.pageId)).toEqual(
    [0, 0, 0, 0, 1].map((page) => pageId(book, page)),
  )
  expect(findText(book, 'sea', { matchCase: true, wholeWords: true })).toHaveLength(2)
  expect(findText(book, "it's", loose)).toHaveLength(1)
  expect(findText(book, '(sea.)', loose)).toHaveLength(1)
  expect(findText(book, '', loose)).toEqual([])
  const commands = replaceMatches(book, found, 'ocean')
  expect(commands).toHaveLength(1)
  const next = applyCommands(book, commands)
  expect(lines(next.stories.s0!)).toEqual(['The ocean, the ocean', 'oceanside (ocean.)'])
  expect(next.stories.s0!.paragraphs[0]!.runs).toEqual([
    { text: 'The ocean, the ' },
    { text: 'ocean', look },
  ])
  expect(lines(next.stories.s1!)).toEqual(['It’s the ocean'])
})

test('find sees an accent stored as its own character', () => {
  const words = 'We met at the cafe\u0301 again'
  const book = bookWith([[{ styleId: 'body', runs: [{ text: words }] }]])
  const [match, ...others] = findText(book, 'caf\u00E9', loose)
  expect(others).toEqual([])
  expect(match).toMatchObject({ found: 'cafe\u0301', after: ' again' })
  const next = applyCommands(book, replaceMatches(book, [match!], 'lake'))
  expect(lines(next.stories.s0!)).toEqual(['We met at the lake again'])
})

test('replace leaves locked text alone', () => {
  const book = bookWith([[{ styleId: 'body', runs: [{ text: 'sea' }] }]], true)
  expect(replaceMatches(book, findText(book, 'sea', loose), 'ocean')).toEqual([])
})
