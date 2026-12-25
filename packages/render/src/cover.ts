import { type Book, type Box, type BookSpec, toPoints } from '@photobook/core'
import type { Sheet } from './drawing.ts'
import { coverSheet } from './sheet.ts'

export type PanelName = 'backFlap' | 'back' | 'spine' | 'front' | 'frontFlap'
export type CoverGeometry = { sheet: Sheet; panels: Record<PanelName, Box> }

const sheetThickness: Record<BookSpec['paper'], number> = {
  standard: toPoints(0.0055, 'in'),
  premium: toPoints(0.008, 'in'),
  layflat: toPoints(0.024, 'in'),
}
const usualFlap = toPoints(3.25, 'in')

function measuredSheet(book: Book): Sheet | null {
  try {
    return coverSheet(book)
  } catch {
    return null
  }
}

export function coverGeometry(book: Book): CoverGeometry {
  const { trim, cover, paper, profile } = book.spec
  const board = cover === 'softcover' ? toPoints(0.02, 'in') : toPoints(0.25, 'in')
  const spine = profile.spineWidth ?? (book.pages.length * sheetThickness[paper]) / 2 + board
  const flap = cover === 'dustjacket' ? (profile.flapWidth ?? usualFlap) : 0
  const edge = profile.coverWrap ?? profile.bleed.outside
  const sheet = measuredSheet(book) ?? {
    trim: { width: 2 * (trim.width + flap) + spine, height: trim.height },
    bleed: { top: edge, right: edge, bottom: edge, left: edge },
  }
  const { width, height } = sheet.trim
  const side = Math.max(1, (width - spine) / 2 - flap)
  const panel = (x: number, across: number): Box => ({ x, y: 0, width: across, height })
  return {
    sheet,
    panels: {
      backFlap: panel(0, flap),
      back: panel(flap, side),
      spine: panel(flap + side, spine),
      front: panel(flap + side + spine, side),
      frontFlap: panel(flap + 2 * side + spine, flap),
    },
  }
}
