import { fromPoints, type PrinterProfile } from '@photobook/core'
import type { PdfColor, PdfFinding, PdfPart, PdfReport } from '@photobook/export'
import { text as shared } from '../text.ts'

const { count } = shared
const most = 8

const inches = (points: number) => String(Math.round(fromPoints(points, 'in') * 1000) / 1000)
const size = ({ width, height }: { width: number; height: number }) =>
  `${inches(width)} × ${inches(height)} in`

function pagesOf(pages: number[]): string {
  const groups: [number, number][] = []
  for (const page of pages) {
    const last = groups.at(-1)
    if (last?.[1] === page - 1) last[1] = page
    else groups.push([page, page])
  }
  const shown = groups.slice(0, most).map(([from, to]) => (from === to ? from : `${from}–${to}`))
  const left = groups.length > most ? ' and more' : ''
  return `${pages.length === 1 ? 'Page' : 'Pages'} ${shown.join(', ')}${left}`
}

const colorNames: Record<PdfColor, string> = {
  cmyk: 'CMYK',
  gray: 'Gray',
  rgb: 'RGB',
  spot: 'Spot colors',
}

function finding(found: PdfFinding): string {
  switch (found.kind) {
    case 'notPdf':
      return 'This file isn’t a PDF that can be read.'
    case 'locked':
      return 'This PDF is locked with a password. Save a copy without one, then check that.'
    case 'tooComplex':
      return 'This PDF is too large or too complex to check here.'
    case 'damaged':
      return 'Part of this PDF is missing or damaged. Export it again from the app that made it.'
    case 'unread':
      return `${pagesOf(found.pages)}: some of the contents can’t be read here, so they weren’t checked.`
    case 'fileSize':
      return 'The file is larger than the printer accepts.'
    case 'extras':
      return 'It has links or form fields. They won’t work in print, and some printers refuse them.'
    case 'tooFew':
      return `It has too few pages. The least is ${found.wanted}.`
    case 'tooMany':
      return `It has too many pages. The most is ${found.wanted}.`
    case 'odd':
      return found.wanted === 2
        ? 'It has an odd number of pages. Add or remove one.'
        : `Its page count isn’t a multiple of ${found.wanted}.`
    case 'notMeasured':
      return 'The cover size isn’t known yet. Enter the printer’s measurements to compare it.'
    case 'noBleed':
      return `${pagesOf(found.pages)}: not enough bleed. The size is ${size(found.found)}, and with bleed it should be ${size(found.wanted)}.`
    case 'size':
      return `${pagesOf(found.pages)}: the size is ${size(found.found)}, but it should be ${size(found.wanted)}.`
    case 'fonts':
      return `${pagesOf(found.pages)}: fonts aren’t included in the file: ${found.names.join(', ')}.`
    case 'color':
      return `${pagesOf(found.pages)}: screen colors (RGB). The printer changes them to ink, so they may look duller.`
    case 'transparency':
      return `${pagesOf(found.pages)}: see-through parts. Some printers can’t print them as shown.`
    default:
      return `${pagesOf(found.pages)}: a picture prints at only ${found.density} DPI. 300 is best, and under 150 looks blurry.`
  }
}

export const pdfText = {
  title: 'Check a PDF',
  about: 'Compares a finished PDF with this book’s size and printer. The file isn’t changed.',
  part: 'What’s in the PDF?',
  parts: { pages: 'The inside pages', cover: 'The cover' } satisfies Record<PdfPart, string>,
  choose: 'Choose a PDF',
  other: 'Check another',
  checking: 'Checking the PDF',
  failed: 'The PDF couldn’t be checked. Try again.',
  close: 'Close',
  cancel: 'Cancel',
  clean: ({ name }: PrinterProfile) => `Nothing to fix for ${name}.`,
  found: (amount: number) => `${count(amount, 'thing')} to look at`,
  finding,
  facts: ({ pages, sizes, bleed, fonts, colors, density }: PdfReport): [string, string][] => [
    ['Pages', String(pages)],
    [
      'Size',
      sizes
        .slice(0, most)
        .map((each) => (sizes.length > 1 ? `${size(each)} (${each.pages})` : size(each)))
        .join(', '),
    ],
    ['Bleed', bleed === null ? 'Not marked in the file' : `${inches(bleed)} in`],
    ['Fonts', fonts.length ? fonts.join(', ') : 'None'],
    ['Colors', colors.length ? colors.map((color) => colorNames[color]).join(', ') : 'None'],
    ['Lowest picture sharpness', density === null ? 'No pictures' : `${density} DPI`],
  ],
  place: 'Place as pictures',
  placeHelp: 'Each page becomes a 300 DPI picture on a page of its own, after your last used page.',
  placing: (done: number, total: number) => `Placing page ${Math.min(done + 1, total)} of ${total}`,
  placed: (amount: number) => `${count(amount, 'page')} placed in your book.`,
  notPlaced: 'The pages couldn’t be placed, so your book hasn’t changed.',
  step: 'Place PDF pages',
}
