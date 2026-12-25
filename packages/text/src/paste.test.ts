import { startingStyles } from '@photobook/core'
import { expect, test } from 'vitest'
import { randomFrom } from '../../core/tests/random-edits.ts'
import {
  pastedPage,
  pastedText,
  type PastedNode,
  tidyTyped,
  withoutStyling,
  writeHtml,
} from './index.ts'

const text = (textContent: string): PastedNode => ({
  nodeType: 3,
  nodeName: '#text',
  textContent,
  childNodes: [],
})
const tag = (nodeName: string, childNodes: PastedNode[], style = ''): PastedNode => ({
  nodeType: 1,
  nodeName,
  textContent: null,
  childNodes,
  getAttribute: (name) => (name === 'data-look' ? style : null),
})
const bold = { weight: 700 }
const italic = { italic: true }

test('pasted pages keep bold, italic and paragraphs and nothing else', () => {
  const page = tag('BODY', [
    tag('STYLE', [text('p { color: red }')]),
    tag('H1', [text(' Summer ')]),
    text('\n  '),
    tag('P', [
      text('We  went\n'),
      tag('EM', [text('north')]),
      text(' and '),
      tag('B', [text('up')]),
    ]),
    tag('SCRIPT', [text('alert(1)')]),
    tag('DIV', [
      tag('SPAN', [text('heavy')], 'font-weight: 600; color: red'),
      tag('BR', []),
      tag('B', [tag('SPAN', [text('light')], 'font-weight:normal; font-style:italic')]),
    ]),
    tag('UL', [tag('LI', [text('one')]), tag('LI', [text('two')])]),
  ])
  expect(pastedPage(page)).toEqual([
    [{ text: 'Summer', look: bold }],
    [
      { text: 'We went ' },
      { text: 'north', look: italic },
      { text: ' and ' },
      { text: 'up', look: bold },
    ],
    [{ text: 'heavy', look: bold }, { text: '\n' }, { text: 'light', look: italic }],
    [{ text: 'one' }],
    [{ text: 'two' }],
  ])
})

test('plain text keeps lines and loses control characters', () => {
  expect(pastedText('a\r\nb\u0000\tc\n\nd')).toEqual([
    [{ text: 'a' }],
    [{ text: 'b\tc' }],
    [],
    [{ text: 'd' }],
  ])
})

const names = ['P', 'DIV', 'B', 'I', 'SPAN', 'TD', 'BR', 'PRE', 'LI', 'SCRIPT']

test('1,000 random pages never lose or add a word', () => {
  const random = randomFrom(7)
  const whole = (limit: number) => Math.floor(random() * limit)
  let count = 0
  const wanted: string[] = []
  const grow = (depth: number, isShown: boolean): PastedNode => {
    if (depth === 0 || random() < 0.3) {
      count += 1
      if (isShown) wanted.push(`w${count}`)
      return text(` w${count}\n`)
    }
    const name = names[whole(names.length)]!
    const inside = name === 'BR' ? 0 : whole(4)
    return tag(
      name,
      Array.from({ length: inside }, () => grow(depth - 1, isShown && name !== 'SCRIPT')),
    )
  }
  for (let page = 0; page < 1000; page += 1) {
    wanted.length = 0
    const runs = pastedPage(tag('BODY', [grow(5, true), grow(5, true)]))
    const words = runs
      .map((line) => line.map((run) => ('text' in run ? run.text : '')).join(''))
      .join('\n')
    expect(words.split(/\s+/).filter(Boolean)).toEqual(wanted)
  }
})

test('copied text is written as safe HTML', () => {
  const styles = Object.fromEntries(startingStyles().map((style) => [style.id, style]))
  const html = writeHtml(
    [
      { styleId: 'heading', runs: [{ text: '<b> & "x"' }] },
      { styleId: 'quote', runs: [{ text: 'q' }] },
    ],
    styles,
    (run) => ('text' in run ? run.text : ''),
  )
  const start = '<p style="white-space: pre-wrap">'
  expect(html).toBe(`${start}<b>&lt;b&gt; &amp; "x"</b></p>${start}<i>q</i></p>`)
})

test('copied text comes back with its blank lines and spaces', () => {
  const styles = Object.fromEntries(startingStyles().map((style) => [style.id, style]))
  const lines = [' big ', '', 'one  two', 'ends\n']
  const html = writeHtml(
    lines.map((line) => ({ styleId: 'body', runs: line ? [{ text: line }] : [] })),
    styles,
    (run) => ('text' in run ? run.text : ''),
  )
  const parts = [...withoutStyling(html).matchAll(/<p data-look="([^"]*)">(.*?)<\/p>/gs)]
  const page = tag(
    'BODY',
    parts.map(([, style, words = '']) =>
      tag(
        'P',
        words.split(/(<br>)/).map((part) => (part === '<br>' ? tag('BR', []) : text(part))),
        style,
      ),
    ),
  )
  expect(
    pastedPage(page).map((runs) => runs.map((run) => ('text' in run ? run.text : '')).join('')),
  ).toEqual(lines)
})

test.each(['<!-- ', '', '<style', '<p '])('a long paste after %s is read at once', (start) => {
  const began = performance.now()
  withoutStyling(`<p>Hello</p>${start}${'<'.repeat(200_000)}`)
  withoutStyling(`<p>Hello</p>${start.repeat(50_000)}`)
  expect(performance.now() - began).toBeLessThan(1000)
})

const all = { quotes: true, dashes: true, ellipses: true }

test.each([
  ['', '"', 0, '“'],
  ['say ', '"', 0, '“'],
  ['“say', '"', 0, '”'],
  ['don', "'", 0, '’'],
  ['(', "'", 0, '‘'],
  ['one-', '-', 1, '—'],
  ['one -', '-', 1, '–'],
  ['wait..', '.', 2, '…'],
])('after %s, %s becomes tidy', (before, typed, back, expected) => {
  expect(tidyTyped(before, typed, all)).toEqual({ back, text: expected })
  expect(tidyTyped(before, typed, { quotes: false, dashes: false, ellipses: false })).toBeNull()
})

test.each([
  ['---', '-'],
  ['a', '-'],
  ['...', '.'],
  ['a.', '.'],
  ['a', 'b'],
])('after %s, %s stays as it is', (before, typed) => {
  expect(tidyTyped(before, typed, all)).toBeNull()
})
