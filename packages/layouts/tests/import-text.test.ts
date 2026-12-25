import type { Paragraph, Run } from '@photobook/core'
import { readText, type TextFile } from '@photobook/text'
import { describe, expect, test } from 'vitest'
import { placeText } from '../src/index.ts'
import { picture, samples, word } from './import-samples.ts'
import { fonts, tradeBook } from './long-text.ts'

const wrap = (text: string, mark: string | false | undefined, end = mark) =>
  mark ? `${mark}${text}${end}` : text

function marked(run: Run): string {
  const { weight, italic, underline, capitals, baseline } = run.look ?? {}
  const [raised, lowered] = [baseline === 'raised' && '^', baseline === 'lowered' && '~']
  const text = wrap('text' in run ? run.text : '', capitals && '{', '}')
  const shifted = wrap(wrap(text, raised), lowered)
  return wrap(wrap(wrap(shifted, underline && '_'), weight === 700 && '*'), italic && '/')
}

const written = ({ styleId, look = {}, runs, photoId }: Paragraph) => {
  const { align, list, newPage } = look
  const about = [styleId, align, list, newPage && 'newPage', photoId && `picture${photoId}`]
  return `${about.filter(Boolean).join(' ')}| ${runs.map(marked).join('')}`
}

describe('imported text', () => {
  test('there are 15 samples', () => expect(samples).toHaveLength(15))

  test.each(samples)('$name', ({ file, text, leftOut = {}, pictures = 0 }) => {
    const found = readText(file)
    expect(found.paragraphs.map(written)).toEqual(text)
    expect(found.leftOut).toEqual(leftOut)
    expect(found.pictures).toHaveLength(pictures)
    if (pictures) expect([...found.pictures[0]!]).toEqual([...picture])
  })
})

const plain = (text: string): TextFile => ({ kind: 'plain', bytes: new TextEncoder().encode(text) })
const rtf = (text: string): TextFile => ({ kind: 'rtf', bytes: new TextEncoder().encode(text) })
const words = (file: TextFile) => {
  const { paragraphs, leftOut, pictures } = readText(file)
  return { text: paragraphs.map(written), leftOut, pictures: pictures.length }
}
const symbol = (font: string, code: string) =>
  `<w:r><w:sym w:font="${font}" w:char="${code}"/></w:r>`
const xml = (content: string): TextFile => word('', { 'word/document.xml': content })

const png = Array.from(picture, (byte) => byte.toString(16).padStart(2, '0')).join('')
const shape = (inside: string) =>
  rtf(
    `{\\rtf1 Before\\par\\pard\\qc{\\shp{\\*\\shpinst\\shpleft0{\\sp{\\sn shapeType}{\\sv 1}}${inside}}{\\shprslt\\pard Copy {\\pict\\wmetafile8 00}}}After\\par}`,
  )

describe('words and pictures that are easy to lose', () => {
  test.each<[string, string, ReturnType<typeof words>['leftOut'], number]>([
    ['a text box', '{\\shptxt \\pard\\intbl Inside\\par}', { textBoxes: 1 }, 0],
    ['a floating picture', `{\\sp{\\sn pib}{\\sv {\\pict\\pngblip ${png}}}}`, {}, 1],
    ['a picture that can’t be read', '{\\sp{\\sv {\\pict\\wmetafile8 00}}}', { pictures: 1 }, 0],
    ['a drawn shape', '', { drawings: 1 }, 0],
  ])('rtf: %s is kept or listed, once', (_name, inside, leftOut, pictures) => {
    expect(words(shape(inside))).toEqual({
      text: ['body| Before', `body center${pictures ? ' picture0' : ''}| After`],
      leftOut,
      pictures,
    })
  })

  test('rtf: a font with western letters is not read with the alphabet of the document', () => {
    const file = rtf(
      "{\\rtf1\\ansi\\ansicpg1251{\\fonttbl{\\f0\\fcharset0 A;}{\\f1\\fcharset204 B;}}\\f0 caf\\'e9 \\f1\\'e9\\par}",
    )
    expect(words(file).text).toEqual(['body| café й'])
  })

  test('word: symbols, words with a reading above them and margin tabs', () => {
    const file = word(
      `<w:p>${symbol('Symbol', 'F061')}${symbol('Symbol', 'F0A3')}${symbol('Arial', '2192')}${symbol('Wingdings', 'F04A')}<w:r><w:ptab/><w:ruby><w:rt><w:r><w:t>up</w:t></w:r></w:rt><w:rubyBase><w:r><w:t>base</w:t></w:r></w:rubyBase></w:ruby></w:r></w:p>`,
    )
    expect(words(file)).toEqual({ text: ['body| α≤→\tbase'], leftOut: { symbols: 1 }, pictures: 0 })
  })
})

describe('hostile and broken files', { timeout: 60_000 }, () => {
  test.each<[string, TextFile]>([
    ['nothing', plain('')],
    ['only spaces', plain(' \n\n \f')],
    ['no rtf', rtf('Hello')],
    ['an rtf without text', rtf('{\\rtf1 }')],
    ['a deep rtf', rtf(`{\\rtf1 ${'{'.repeat(5000)}a`)],
    ['no document', { kind: 'word', parts: {} }],
    ['an empty document', xml('')],
    ['no body', xml('<w:document/>')],
    ['a cut document', xml('<a><b>text')],
    ['crossed tags', xml('<a><b></a></b>')],
    ['a bare bracket', xml('<a>1 < 2</a>')],
    ['deep tags', xml('<a>'.repeat(5000))],
    ['millions of empty parts', xml(`<a>${'<b/>'.repeat(3_100_000)}</a>`)],
    ['millions of marks', xml(`<a>${'<b c=""/>'.repeat(1_600_000)}</a>`)],
    ['more text than any book holds', plain('word '.repeat(1_700_000))],
    ['more paragraphs than any book holds', plain('a\n'.repeat(400_000))],
    [
      'entities that grow',
      xml('<!DOCTYPE a [<!ENTITY b "bbbb"><!ENTITY c "&b;&b;&b;">]><a>&c;</a>'),
    ],
  ])('%s is refused', (_name, file) => {
    expect(() => readText(file)).toThrow()
  })

  test('a linked document, styles that follow themselves and odd names do no harm', () => {
    const loop =
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:styleId="A"><w:basedOn w:val="B"/></w:style><w:style w:styleId="B"><w:basedOn w:val="A"/></w:style></w:styles>'
    const file = word(
      '<w:p><w:pPr><w:pStyle w:val="A"/><w:jc w:val="constructor"/></w:pPr><constructor/><w:r><__proto__/><w:t>&constructor; fine</w:t></w:r></w:p>',
      { 'word/styles.xml': loop },
    )
    expect(readText(file).paragraphs.map(written)).toEqual(['body| &constructor; fine'])
  })

  test('long strange input is read in a straight line', () => {
    const start = performance.now()
    expect(() => readText(xml(`<a b="${'x'.repeat(200_000)}`))).toThrow()
    expect(() => readText(xml('<a '.repeat(50_000)))).toThrow()
    readText(rtf(`{\\rtf1 ${"\\'41".repeat(200_000)}}`))
    readText(plain('a \n'.repeat(200_000)))
    readText(word(`<w:p><w:r><w:t>a</w:t></w:r></w:p><a ${'b'.repeat(400_000)}/>`))
    expect(() => readText(xml(`<${'a'.repeat(400_000)}`))).toThrow()
    expect(performance.now() - start).toBeLessThan(8000)
  })
  test('a long chain of styles and styles with many parts are read in a straight line', () => {
    const many = 10_000
    const named = Array.from(
      { length: many },
      (_, at) =>
        `<w:style w:styleId="s${at}"><w:basedOn w:val="s${at + 1}"/><w:pPr>${at ? '' : '<w:a/>'.repeat(many)}</w:pPr></w:style>`,
    )
    const start = performance.now()
    const file = word(
      '<w:p><w:pPr><w:pStyle w:val="s0"/></w:pPr><w:r><w:t>a</w:t></w:r></w:p>'.repeat(many),
      {
        'word/styles.xml': `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${named.join('')}</w:styles>`,
      },
    )
    expect(readText(file).paragraphs).toHaveLength(many)
    expect(performance.now() - start).toBeLessThan(5000)
  })

  test('page breaks without words and with one word each are read in a straight line', () => {
    const start = performance.now()
    const blank = readText(rtf(`{\\rtf1 ${'\\page\\~'.repeat(100_000)}The end}`))
    expect(blank.paragraphs.map(({ look }) => look)).toEqual([{ newPage: true }])
    const breaks = '<w:r><w:br w:type="page"/><w:t> </w:t></w:r>'.repeat(100_000)
    expect(readText(word(`<w:p>${breaks}<w:r><w:t>a</w:t></w:r></w:p>`)).paragraphs).toHaveLength(1)
    const full = readText(rtf(`{\\rtf1 ${'\\page a'.repeat(200_000)}}`))
    expect(full.paragraphs).toHaveLength(200_000)
    expect(performance.now() - start).toBeLessThan(15_000)
  })

  test('empty pieces of text and empty paragraphs under a chain of styles are read in a straight line', () => {
    const chain = Array.from(
      { length: 64 },
      (_, at) =>
        `<w:style w:styleId="s${at}"><w:basedOn w:val="s${at + 1}"/><w:pPr>${'<w:x/>'.repeat(14)}</w:pPr><w:rPr>${'<w:x/>'.repeat(14)}</w:rPr></w:style>`,
    )
    const styles = {
      'word/styles.xml': `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${chain.join('')}</w:styles>`,
    }
    const start = performance.now()
    const look = '<w:pPr><w:pStyle w:val="s0"/></w:pPr>'
    const end = '<w:r><w:t>a</w:t></w:r></w:p>'
    for (const body of [
      `<w:p>${look}${'<w:r/>'.repeat(1_500_000)}${end}`,
      `<w:p>${'<w:r><w:rPr><w:rStyle w:val="s0"/></w:rPr></w:r>'.repeat(400_000)}${end}`,
      `${`<w:p>${look}</w:p>`.repeat(300_000)}<w:p>${end}`,
    ]) {
      expect(readText(word(body, styles)).paragraphs.at(-1)?.runs).toEqual([{ text: 'a' }])
    }
    expect(performance.now() - start).toBeLessThan(30_000)
  })

  test('the nearest style decides, and what it leaves open comes from the ones it follows', () => {
    const styles = {
      'word/styles.xml': `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:style w:styleId="base"><w:pPr><w:jc w:val="center"/><w:pageBreakBefore/></w:pPr><w:rPr><w:b/><w:i/></w:rPr></w:style>
        <w:style w:styleId="near"><w:basedOn w:val="base"/><w:pPr><w:pageBreakBefore w:val="0"/></w:pPr><w:rPr><w:b w:val="0"/></w:rPr></w:style></w:styles>`,
    }
    const { paragraphs } = readText(
      word(
        '<w:p><w:r><w:t>a</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="near"/></w:pPr><w:r><w:t>b</w:t></w:r></w:p>',
        styles,
      ),
    )
    expect(paragraphs[1]).toEqual({
      styleId: 'body',
      look: { align: 'center' },
      runs: [{ text: 'b', look: { italic: true } }],
    })
  })

  test.each(['left', 'justify'] as const)(
    '400 KB without a space is laid out in a straight line, %s',
    async (align) => {
      const book = await tradeBook()
      const { paragraphs } = readText(plain('x'.repeat(400_000)))
      const start = performance.now()
      placeText(
        book,
        paragraphs.map((each) => ({ ...each, look: { align } })),
        book.pages[0]!.id,
        fonts,
      )
      expect(performance.now() - start).toBeLessThan(10_000)
    },
    30_000,
  )
})
