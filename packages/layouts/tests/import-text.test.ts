import type { Paragraph, Run } from '@photobook/core'
import { readText, type TextFile } from '@photobook/text'
import { describe, expect, test } from 'vitest'
import { picture, samples, word } from './import-samples.ts'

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
const xml = (content: string): TextFile => word('', { 'word/document.xml': content })

describe('hostile and broken files', () => {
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
    expect(performance.now() - start).toBeLessThan(8000)
  })
})
