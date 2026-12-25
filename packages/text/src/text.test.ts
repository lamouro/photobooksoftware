import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Paragraph, ParagraphLook, Story, TextLook, TextStyle } from '@photobook/core'
import { expect, test } from 'vitest'
import { bundledFaces, caretAt, Fonts, layoutText, positionAt, type TextFrame } from './index.ts'

const folder = new URL('../fonts/', import.meta.url)
const fonts = new Fonts()
for (const face of bundledFaces) fonts.add(face, readFileSync(new URL(face.file, folder)))

const look: TextLook = {
  family: 'Lato',
  weight: 400,
  italic: false,
  size: 10,
  color: { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 },
  underline: false,
  capitals: false,
  baseline: 'normal',
  letterSpacing: 0,
}
const paragraph: ParagraphLook = {
  align: 'left',
  lineSpacing: 1.5,
  spaceBefore: 0,
  spaceAfter: 0,
  firstLineIndent: 0,
  list: 'none',
}
const styles: Record<string, TextStyle> = {
  body: { id: 'body', name: 'Body', text: look, paragraph },
}
const box: TextFrame = {
  width: 100,
  height: 200,
  inset: 0,
  columns: 1,
  columnGap: 0,
  verticalAlign: 'top',
}
const words = 'The quiet harbour office opened late, and we waited outside for a while.'
const say = (text: string, own: Partial<TextLook> = {}, whole: Partial<ParagraphLook> = {}) =>
  ({ styleId: 'body', look: whole, runs: [{ text, look: own }] }) satisfies Paragraph
const lay = (paragraphs: Paragraph[], frame: Partial<TextFrame> = {}, fields = {}) => {
  const story: Story = { id: 'story', paragraphs }
  return layoutText(story, styles, { ...box, ...frame }, fonts, fields)
}
const texts = (paragraphs: Paragraph[], frame: Partial<TextFrame> = {}) =>
  lay(paragraphs, frame).lines.map(({ text }) => text)
const one = (text: string, own: Partial<TextLook> = {}, whole: Partial<ParagraphLook> = {}) => {
  const [line] = lay([say(text, own, whole)], { width: 1000 }).lines
  if (!line) throw new Error('No line')
  return line
}

test('every bundled font loads, may be embedded and has its license beside it', () => {
  expect(new Set(bundledFaces.map(({ family }) => family)).size).toBe(15)
  for (const face of bundledFaces) {
    const font = fonts.font(face)
    expect(font['OS/2'].fsType.noEmbedding, face.file).toBe(false)
    const license = face.family === 'Homemade Apple' ? 'LICENSE.txt' : 'OFL.txt'
    expect(
      readFileSync(new URL(`${dirname(face.file)}/${license}`, folder)).length,
    ).toBeGreaterThan(1000)
  }
})

const chosen = (weight: number, italic: boolean, family = 'Lato') =>
  fonts.choices({ family, weight, italic })[0]?.file

test('the nearest weight and slant of a family is used', () => {
  expect(chosen(400, false)).toBe('lato/Lato-Regular.ttf')
  expect(chosen(700, true)).toBe('lato/Lato-BoldItalic.ttf')
  expect(chosen(600, false, 'PT Serif')).toBe('ptserif/PT_Serif-Web-Bold.ttf')
  expect(chosen(400, true, 'Prata')).toBe('prata/Prata-Regular.ttf')
})

test('only the fonts a story needs are read', async () => {
  const lazy = new Fonts()
  const read: string[] = []
  await lazy.load(styles, [{ id: 's', paragraphs: [say('a', { family: 'Alice' })] }], (file) => {
    read.push(file)
    return Promise.resolve(readFileSync(new URL(file, folder)))
  })
  expect(read.toSorted()).toEqual([
    'alice/Alice-Regular.ttf',
    'cardo/Cardo-Regular.ttf',
    'ibmplexmono/IBMPlexMono-Regular.ttf',
    'lato/Lato-Regular.ttf',
  ])
})

test('lines fit the width, break after spaces and keep every character', () => {
  const { lines } = lay([say(words)])
  expect(lines.length).toBeGreaterThan(2)
  expect(lines.map(({ text }) => text).join('')).toBe(words)
  for (const { text, width } of lines.slice(0, -1)) {
    expect(text.endsWith(' ')).toBe(true)
    expect(width).toBeLessThanOrEqual(100)
  }
})

test.each([
  ['Μια μέρα στη θάλασσα με όλους τους φίλους μας'],
  ['Однажды мы поехали к морю вместе со всеми друзьями'],
])('%s breaks only between words', (text) => {
  const lines = texts([say(text)])
  expect(lines.length).toBeGreaterThan(1)
  expect(lines.join('')).toBe(text)
  expect(lines.slice(0, -1).every((line) => line.endsWith(' '))).toBe(true)
})

test('breaks follow existing hyphens, never soft hyphens or no-break spaces', () => {
  expect(texts([say('well-known')], { width: 35 })).toEqual(['well-', 'known'])
  expect(texts([say('aaaa bb\u00a0cc')], { width: 38 })).toEqual(['aaaa ', 'bb\u00a0cc'])
  expect(texts([say('aa extra\u00adordinary')], { width: 64 })).toEqual([
    'aa ',
    'extra\u00adordinary',
  ])
})

test('a word wider than the box is split, never cut', () => {
  const word = 'Donaudampfschifffahrt'
  const lines = texts([say(word)], { width: 40 })
  expect(lines.length).toBeGreaterThan(1)
  expect(lines.join('')).toBe(word)
  expect(texts([say('abc')], { width: 0 })).toEqual(['a', 'b', 'c'])
})

test('line breaks inside a paragraph and at its end make lines', () => {
  expect(texts([say('one\ntwo\r\n')])).toEqual(['one\n', 'two\r\n', ''])
  expect(texts([say('')])).toEqual([''])
})

test('alignment places the ink', () => {
  const width = one('Hello').width
  const start = (align: ParagraphLook['align']) => one('Hello ', {}, { align })
  expect(start('left').x).toBe(0)
  expect(start('center').x).toBeCloseTo((1000 - width) / 2)
  expect(start('right').x).toBeCloseTo(1000 - width)
})

test('justified lines reach both edges except the last', () => {
  const { lines } = lay([say(words, {}, { align: 'justify' })])
  for (const { x, width } of lines.slice(0, -1)) {
    expect(x).toBe(0)
    expect(width).toBeCloseTo(100)
  }
  expect(lines.at(-1)?.width).toBeLessThan(100)
})

test('line spacing, paragraph spacing and first-line indent are in points', () => {
  const { lines } = lay([
    say('one', {}, { spaceBefore: 50, spaceAfter: 7, firstLineIndent: 12 }),
    say('two', {}, { spaceBefore: 5 }),
  ])
  expect(lines.map(({ top }) => top)).toEqual([0, 27])
  expect(lines.map(({ height }) => height)).toEqual([15, 15])
  expect(lines[0]?.x).toBe(12)
})

test('lists hang, count up and start again after other text', () => {
  const number = say('a', {}, { list: 'number' })
  const { lines, paragraphs } = lay([
    number,
    number,
    say('b'),
    number,
    say('c', {}, { list: 'bullet' }),
  ])
  expect(paragraphs.map(({ marker }) => marker)).toEqual(['1.', '2.', null, '1.', '•'])
  expect(lines[0]?.runs[0]).toMatchObject({ x: 0, text: '1.' })
  expect(lines[0]?.x).toBe(20)
  expect(lines[4]?.x).toBe(15)
})

test('capitals, letter spacing, raised text and underline', () => {
  expect(one('straße', { capitals: true }).runs[0]?.text).toBe('STRASSE')
  expect(one('abcd', { letterSpacing: 100 }).width).toBeCloseTo(one('abcd').width + 3)
  expect(one('office').runs[0]?.glyphs.length).toBeLessThan(6)
  expect(one('office', { letterSpacing: 100 }).runs[0]?.glyphs).toHaveLength(6)
  const raised = one('a', { baseline: 'raised' })
  expect(raised.runs[0]?.size).toBeLessThan(10)
  expect(raised.runs[0]?.y).toBeLessThan(raised.baseline)
  expect(raised.height).toBe(15)
  expect(one('a', { baseline: 'lowered' }).runs[0]?.y).toBeGreaterThan(raised.baseline)
  const [line, ...more] = one('two words ', { underline: true }).underlines
  expect(more).toEqual([])
  expect(line?.width).toBeCloseTo(one('two words').width)
})

test('fields fill in, and an empty one prints nothing', () => {
  const runs: Paragraph['runs'] = [{ field: 'author' }, { text: '|' }, { field: 'photoDate' }]
  const { lines } = lay([{ styleId: 'body', runs }], {}, { author: 'Ann' })
  expect(lines[0]?.text).toBe('Ann|')
  expect(lines[0]?.stops.map(({ offset }) => offset)).toEqual([0, 1, 2, 3])
})

test('a missing character uses a bundled font and is reported', () => {
  const { lines, problems } = lay([
    say('aЖ', { family: 'Alice' }),
    say('aЖ', { family: 'Poppins' }),
  ])
  expect(lines[1]?.runs.map(({ face }) => face.family)).toEqual(['Poppins', 'Lato'])
  expect(problems).toEqual([{ kind: 'substituted', character: 'Ж' }])
  expect(lay([say('😀')]).problems).toEqual([{ kind: 'missing', character: '😀' }])
  expect(lay([say('日')]).problems).toEqual([{ kind: 'unsupported', character: '日' }])
  expect(lay([say('a', { family: 'Gone' })]).problems).toEqual([{ kind: 'family', family: 'Gone' }])
})

test('a separate accent uses the letter of the chosen font', () => {
  for (const family of ['Poppins', 'PT Serif', 'Abril Fatface', 'Caveat Brush', 'Italiana']) {
    const text = 'caf\u00e8'
    const apart = one(text.normalize('NFD'), { family })
    const joined = one(text, { family })
    expect(apart.runs.map(({ face }) => face.family)).toEqual([family])
    expect(apart.runs[0]?.glyphs).toEqual(joined.runs[0]?.glyphs)
    expect(apart.stops.map(({ offset }) => offset)).toEqual([0, 1, 2, 3, 5])
  }
  expect(lay([say('cafe\u0300', { family: 'Poppins' })]).problems).toEqual([])
})

test.each([
  '\u05e9\u05dc\u05d5\u05dd',
  '\ufb2a\ufb4b',
  '\u0661\u0662',
  '\u{10900}\u{10901}',
  '日本',
])('text in the unsupported script of %s is never drawn with letters', (text) => {
  const { lines, problems } = lay([say(`of ${text} to`, { family: 'Cardo' })])
  const glyphs = lines.flatMap(({ runs }) => runs.flatMap((run) => run.glyphs))
  const letters = Array.from(text)
  expect(glyphs.filter(({ id }) => id === 0).map((glyph) => glyph.text)).toEqual(letters)
  expect(
    glyphs
      .filter(({ id }) => id > 0)
      .map((glyph) => glyph.text)
      .join(''),
  ).toBe('of  to')
  expect(problems).toEqual(letters.map((character) => ({ kind: 'unsupported', character })))
})

test('a character that cannot be drawn always shows a box', () => {
  for (const family of new Set(bundledFaces.map((face) => face.family))) {
    for (const character of ['\u05e9', '😀']) {
      const [run] = one(character, { family }).runs
      const shape = run && fonts.font(run.face).getGlyph(run.glyphs[0]?.id ?? -1)
      expect(shape?.path.commands.length, family).toBeGreaterThan(0)
    }
  }
})

test('letters with separate accents keep their caret together', () => {
  const { stops } = one('e\u0301x')
  expect(stops.map(({ offset }) => offset)).toEqual([0, 2, 3])
})

test('columns fill in order and vertical alignment moves the text', () => {
  const lines = lay([say('a\nb\nc')], { columns: 2, columnGap: 10, height: 30 }).lines
  expect(lines.map(({ column, x, top }) => [column, x, top])).toEqual([
    [0, 0, 0],
    [0, 0, 15],
    [1, 55, 0],
  ])
  const top = (verticalAlign: TextFrame['verticalAlign']) =>
    lay([say('a')], { verticalAlign, inset: 10 }).lines[0]?.top
  expect([top('top'), top('middle'), top('bottom')]).toEqual([10, 92.5, 175])
})

test('text that does not fit is kept and reported', () => {
  expect(lay([say('a\nb')], { height: 30 }).overflow).toBeNull()
  const { lines, overflow } = lay([say('a\nb'), say('c')], { height: 29, verticalAlign: 'bottom' })
  expect(lines.map(({ fits }) => fits)).toEqual([true, false, false])
  expect(overflow).toEqual({ lines: 2, height: 16, paragraph: 0, offset: 2 })
  expect(lines[0]?.top).toBe(0)
})

test('every caret position is found again from its own place', () => {
  const frame = { ...box, columns: 2, columnGap: 12, height: 60, width: 240 }
  const story = [say(words, {}, { align: 'justify' }), say('ofﬁce ends\n')]
  const layout = lay(story, frame)
  for (const [index, { runs }] of story.entries()) {
    const text = runs.map((run) => run.text).join('')
    for (let offset = 0; offset <= text.length; offset++) {
      const caret = caretAt(layout, { paragraph: index, offset })
      expect(caret, `${index}:${offset}`).not.toBeNull()
      if (!caret) continue
      const found = positionAt(layout, frame, { x: caret.x, y: caret.top + caret.height / 2 })
      expect(found).toEqual({ paragraph: index, offset })
    }
  }
})
