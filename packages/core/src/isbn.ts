import type { Book, Box, Color, Id, PageObject, Paragraph } from './book.ts'
import type { Command } from './commands.ts'
import { coverGeometry } from './cover.ts'
import { newId } from './create.ts'
import { toPoints } from './units.ts'

export type IsbnProblem = 'length' | 'digit' | 'kind'
export type Isbn = { digits: string; written: string }

const weigh = (digits: string, weight: (index: number) => number) =>
  Array.from(digits).reduce((sum, digit, index) => sum + Number(digit) * weight(index), 0)
const lastOf13 = (digits: string) =>
  String((10 - (weigh(digits.slice(0, 12), (index) => (index % 2 ? 3 : 1)) % 10)) % 10)
const lastOf10 = (digits: string) => {
  const left = (11 - (weigh(digits.slice(0, 9), (index) => 10 - index) % 11)) % 11
  return left === 10 ? 'X' : String(left)
}

export function readIsbn(text: string): Isbn | IsbnProblem {
  const written = text
    .replace(/^\s*ISBN(?:-1[03])?\s*:?/i, '')
    .replaceAll(/[\p{Dash}\s]+/gu, '-')
    .replaceAll(/^-|-$/g, '')
    .toUpperCase()
  const digits = written.replaceAll('-', '')
  if (/^\d{9}[\dX]$/.test(digits)) {
    if (lastOf10(digits) !== digits.at(-1)) return 'digit'
    const longer = `978${digits.slice(0, 9)}`
    const last = lastOf13(longer)
    return { digits: longer + last, written: `978-${written.slice(0, -1)}${last}` }
  }
  if (!/^\d{13}$/.test(digits)) return 'length'
  if (!/^97[89]/.test(digits)) return 'kind'
  return lastOf13(digits) === digits.at(-1) ? { digits, written } : 'digit'
}

const odd = ['0001101', '0011001', '0010011', '0111101', '0100011'].concat([
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
])
const flip = (bits: string) => bits.replaceAll(/[01]/g, (bit) => (bit === '0' ? '1' : '0'))
const right = odd.map(flip)
const even = right.map((bits) => Array.from(bits).toReversed().join(''))
const orders = ['OOOOOO', 'OOEOEE', 'OOEEOE', 'OOEEEO', 'OEOOEE'].concat([
  'OEEOOE',
  'OEEEOO',
  'OEOEOE',
  'OEOEEO',
  'OEEOEO',
])
const guards = { side: '101', middle: '01010' }

type Bar = { at: number; width: number; isGuard: boolean }

export function barsOf(digits: string): Bar[] {
  const [first = 0, ...rest] = Array.from(digits, Number)
  const left = rest
    .slice(0, 6)
    .map((digit, index) => (orders[first]?.[index] === 'E' ? even : odd)[digit])
  const after = rest.slice(6).map((digit) => right[digit])
  const bits = [guards.side, ...left, guards.middle, ...after, guards.side].join('')
  return Array.from(bits.matchAll(/1+/g), ({ index, 0: run }) => ({
    at: index,
    width: run.length,
    isGuard: index < 3 || index >= 92 || (index >= 45 && index < 50),
  }))
}

const barcodeName = 'ISBN barcode'
const module = toPoints(0.33, 'mm')
const barHeight = toPoints(22.85, 'mm')
const guardDrop = 5 * module
const quiet = { left: 11 * module, right: 7 * module }
const [labelSize, digitSize] = [8, 9]
const [labelHeight, digitHeight] = [9.5, 10.5]
const margin = 2
const black: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 }
const white: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 }

export const isBarcode = ({ name }: PageObject): boolean => name === barcodeName

const partsIn = ({ cover }: Book): Id[] => cover.objects.filter(isBarcode).map(({ id }) => id)

export function removeBarcode(book: Book): Command[] {
  const objectIds = partsIn(book)
  return objectIds.length ? [{ type: 'deleteObjects', pageId: book.cover.id, objectIds }] : []
}

export function drawBarcode(book: Book, { digits, written }: Isbn): Command[] {
  const area = coverGeometry(book).barcode
  const width = quiet.left + 95 * module + quiet.right
  const height = margin + labelHeight + barHeight + digitHeight + margin
  const left = area.x + (area.width - width) / 2
  const top = area.y + (area.height - height) / 2
  const start = left + quiet.left
  const groupId = newId()
  const place = (box: Box) => ({
    ...box,
    id: newId(),
    angle: 0,
    groupId,
    locked: false,
    hidden: false,
    name: barcodeName,
  })
  const block = (box: Box, fill: Color): PageObject => ({
    ...place(box),
    kind: 'shape',
    shape: 'rectangle',
    fill,
    border: null,
  })
  const barTop = top + margin + labelHeight
  const bars = barsOf(digits).map((bar) =>
    block(
      {
        x: start + bar.at * module,
        y: barTop,
        width: bar.width * module,
        height: barHeight + (bar.isGuard ? guardDrop : 0),
      },
      black,
    ),
  )
  const words: [text: string, box: Box, size: number][] = [
    [`ISBN ${written}`, { x: left, y: top + margin, width, height: labelHeight }, labelSize],
    ...[
      { text: digits.slice(0, 1), at: -9, across: 8 },
      { text: digits.slice(1, 7), at: 3, across: 42 },
      { text: digits.slice(7), at: 50, across: 42 },
    ].map(({ text, at, across }): [string, Box, number] => [
      text,
      {
        x: start + at * module,
        y: barTop + barHeight + 0.5,
        width: across * module,
        height: digitHeight,
      },
      digitSize,
    ]),
  ]
  const texts = words.map(([text, box, size]) => {
    const paragraph: Paragraph = {
      styleId: 'caption',
      look: { align: 'center', lineSpacing: 1.1, spaceBefore: 0, spaceAfter: 0 },
      runs: [
        {
          text,
          look: { family: 'Lato', weight: 400, italic: false, size, color: black, capitals: false },
        },
      ],
    }
    const story = { id: newId(), paragraphs: [paragraph] }
    const object: PageObject = {
      ...place(box),
      kind: 'text',
      storyId: story.id,
      verticalAlign: 'top',
      inset: 0,
      background: null,
      columns: 1,
      columnGap: 0,
    }
    return { story, object }
  })
  return [
    ...removeBarcode(book),
    { type: 'putStories', stories: texts.map(({ story }) => story) },
    {
      type: 'addObjects',
      pageId: book.cover.id,
      objects: [
        block({ x: left, y: top, width, height }, white),
        ...bars,
        ...texts.map(({ object }) => object),
      ],
    },
  ]
}

export const hasBarcode = (book: Book): boolean => partsIn(book).length > 0
