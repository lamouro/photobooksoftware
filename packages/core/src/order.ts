import type { Book, BookSpec } from './book.ts'
import { fromPoints } from './units.ts'

export type OrderChoice = { name: string; value: string }

const covers: Record<BookSpec['cover'], string> = {
  softcover: 'Softcover',
  hardcover: 'Printed hardcover',
  dustjacket: 'Hardcover with dust jacket',
  layflat: 'Layflat',
}
const papers: Record<BookSpec['paper'], string> = {
  standard: 'Standard',
  premium: 'Premium',
  layflat: 'Layflat',
}

const inches = (value: number) => fromPoints(value, 'in').toFixed(2)
const measure = ({ width, height }: { width: number; height: number }) =>
  `${inches(width)} × ${inches(height)} in`

function sizeName({ size, trim: { width, height } }: BookSpec): string {
  const shape = width > height * 1.1 ? ' landscape' : height > width * 1.1 ? ' portrait' : ''
  return `${size.replace('x', ' × ')} in${shape}`
}

export const orderChecklist = ({ spec, pages }: Book): OrderChoice[] => [
  { name: 'Size', value: `${sizeName(spec)}, printed at ${measure(spec.trim)}` },
  { name: 'Cover', value: covers[spec.cover] },
  { name: 'Paper', value: papers[spec.paper] },
  { name: 'Pages', value: String(pages.length) },
]

export function orderNotes(book: Book, hasCover: boolean): string {
  const { exportedPage, exportedCover, spineWidth, color, name } = book.spec.profile
  const details: OrderChoice[] = [
    { name: 'Printer settings', value: name },
    ...(exportedPage ? [{ name: 'Page with bleed', value: measure(exportedPage) }] : []),
    ...(hasCover && exportedCover ? [{ name: 'Flat cover', value: measure(exportedCover) }] : []),
    ...(hasCover && spineWidth !== null
      ? [{ name: 'Spine', value: `${inches(spineWidth)} in` }]
      : []),
    { name: 'Color', value: color === 'cmyk' ? 'Print colors (CMYK)' : 'sRGB' },
  ]
  const lines = (choices: OrderChoice[]) => choices.map((each) => `${each.name}: ${each.value}`)
  return [
    'ORDER NOTES',
    '',
    `Book: ${book.title}`,
    '',
    'Choose these at the printer:',
    ...lines(orderChecklist(book)),
    '',
    'About the files:',
    'pages.pdf holds every inside page in reading order.',
    hasCover
      ? 'cover.pdf holds the whole cover as one flat sheet.'
      : 'The cover is not included. Enter its measurements, then export again.',
    ...lines(details),
    '',
    'Check these in the printer’s preview:',
    'Edges: nothing important is close to where the paper is cut.',
    'Spine: the title sits in the middle of the spine.',
    'Fold: no face or word disappears where two pages meet.',
    '',
  ].join('\r\n')
}
