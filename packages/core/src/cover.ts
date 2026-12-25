import type { Book, Box, Page } from './book.ts'
import { isMeasuredFor, sizeOf, spineEstimate } from './setup.ts'
import { pageSheet, type Sheet } from './sheet.ts'
import { points } from './units.ts'

export type PanelName = 'backFlap' | 'back' | 'spine' | 'front' | 'frontFlap'
export type CoverGeometry = {
  sheet: Sheet
  panels: Record<PanelName, Box>
  safe: Record<PanelName, Box>
  shown: PanelName[]
  hasFlaps: boolean
  hinge: number
  barcode: Box
  measurements: 'entered' | 'estimate' | 'outOfDate' | 'impossible'
}

const panelNames: PanelName[] = ['backFlap', 'back', 'spine', 'front', 'frontFlap']
const { in: inch } = points
const estimated = { flap: 3.25 * inch, hinge: 0.375 * inch, wrap: 0.75 * inch }
const smallestPanel = 2 * inch
const spineEdge = inch / 16

function spineOf({ spec, pages }: Book): number {
  const { spineWidth, enteredFor } = spec.profile
  const now = spineEstimate(spec, pages.length)
  if (spineWidth === null) return now
  if (!enteredFor) return spineWidth
  const then = spineEstimate({ ...spec, paper: enteredFor.paper }, enteredFor.pages)
  return Math.max(1, spineWidth + now - then)
}

const inset = ({ x, y, width, height }: Box, across: number, down: number): Box => ({
  x: x + across,
  y: y + down,
  width: Math.max(0, width - 2 * across),
  height: Math.max(0, height - 2 * down),
})

export function coverGeometry(book: Book): CoverGeometry {
  const { size, trim, cover, profile } = book.spec
  const hard = cover !== 'softcover'
  const wrapped = cover === 'hardcover' || cover === 'layflat'
  const hasFlaps = cover === 'dustjacket'
  const hinge = hard ? (profile.hingeWidth ?? estimated.hinge) : 0
  const flap = profile.flapWidth ?? estimated.flap
  const wrap = profile.coverWrap ?? estimated.wrap
  const spine = spineOf(book)
  const { bleed } = profile
  const edges = wrapped
    ? { top: wrap, right: wrap, bottom: wrap, left: wrap }
    : { top: bleed.top, right: bleed.outside, bottom: bleed.bottom, left: bleed.outside }

  const guess = (hard && sizeOf(size).board) || trim
  const across = edges.left + edges.right + (hasFlaps ? 2 * flap : 0)
  const { exportedCover } = profile
  const entered = exportedCover && {
    width: (exportedCover.width - across - (profile.spineWidth ?? spine)) / 2,
    height: exportedCover.height - edges.top - edges.bottom,
  }
  const possible = entered && Math.min(entered.width, entered.height) >= smallestPanel
  const { width, height } = possible ? entered : guess

  const start = hasFlaps ? flap : 0
  const panel = (x: number, panelWidth: number): Box => ({ x, y: 0, width: panelWidth, height })
  const panels = {
    backFlap: panel(start - flap, flap),
    back: panel(start, width),
    spine: panel(start + width, spine),
    front: panel(start + width + spine, width),
    frontFlap: panel(start + 2 * width + spine, flap),
  }
  const margin = wrapped ? profile.hardcoverSafeMargin : profile.safeMargin
  const safe = {
    backFlap: inset(panels.backFlap, profile.safeMargin, margin),
    back: inset(panels.back, margin, margin),
    spine: inset(panels.spine, spineEdge, margin),
    front: inset(panels.front, margin, margin),
    frontFlap: inset(panels.frontFlap, profile.safeMargin, margin),
  }
  const barcode = {
    x: panels.back.x + width - hinge - 2.5 * inch,
    y: height - 1.75 * inch,
    width: 2 * inch,
    height: 1.25 * inch,
  }
  return {
    sheet: { trim: { width: 2 * width + spine + 2 * start, height }, bleed: edges },
    panels,
    safe,
    shown: hasFlaps ? panelNames : panelNames.slice(1, 4),
    hasFlaps,
    hinge,
    barcode,
    measurements: !entered
      ? 'estimate'
      : !possible
        ? 'impossible'
        : !isMeasuredFor(book.spec, book.pages.length)
          ? 'outOfDate'
          : profile.spineWidth === null
            ? 'estimate'
            : 'entered',
  }
}

export const coverSheet = (book: Book): Sheet => coverGeometry(book).sheet

export const sheetOf = (book: Book, page: Page): Sheet =>
  page.kind === 'cover' ? coverSheet(book) : pageSheet(book, page)

export function printedCoverSheet(book: Book): Sheet | null {
  if (!book.spec.profile.exportedCover) return null
  const { sheet, measurements } = coverGeometry(book)
  if (measurements === 'impossible')
    throw new Error('The exported cover is too small for its parts')
  return measurements === 'outOfDate' ? null : sheet
}

export function isCoverReady(book: Book): boolean {
  const { measurements } = coverGeometry(book)
  const isWrong = measurements === 'outOfDate' || measurements === 'impossible'
  return book.spec.profile.exportedCover !== null && !isWrong
}

export function panelAt({ panels }: CoverGeometry, x: number): PanelName {
  return panelNames.find((name) => x < panels[name].x + panels[name].width) ?? 'frontFlap'
}
