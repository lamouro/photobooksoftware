import {
  applyCommands,
  type Background,
  type Book,
  type BookSpec,
  type Box,
  type Command,
  type CoverType,
  type Crop,
  type Id,
  newId,
  type ObjectValues,
  type PageObject,
  type Paper,
  points,
  type SizeId,
} from '@photobook/core'
import { bleedBox, type Sheet } from '@photobook/render'
import { plainCrop, plainFrame } from './objects.ts'

export type PanelName = 'backFlap' | 'back' | 'spine' | 'front' | 'frontFlap'
export type CoverGeometry = {
  sheet: Sheet
  panels: Record<PanelName, Box>
  safe: Record<PanelName, Box>
  hasFlaps: boolean
  hinge: number
  barcode: Box
  measurements: 'entered' | 'estimate' | 'outOfDate' | 'impossible'
}

const { in: inch } = points
const boards: Partial<Record<SizeId, { width: number; height: number }>> = {
  '7x7': { width: 7 * inch, height: 7 * inch },
  '8x10': { width: 8.25 * inch, height: 10.25 * inch },
  '10x8': { width: 9.75 * inch, height: 8.25 * inch },
  '12x12': { width: 12 * inch, height: 12 * inch },
  '13x11': { width: 12.75 * inch, height: 10.88 * inch },
}
const sheetThickness: Record<Paper, number> = {
  standard: 0.0055 * inch,
  premium: 0.008 * inch,
  layflat: 0.024 * inch,
}
const boardAllowance: Record<CoverType, number> = {
  softcover: 0.02 * inch,
  hardcover: 0.25 * inch,
  dustjacket: 0.25 * inch,
  layflat: 0.25 * inch,
}
const estimated = { flap: 3.25 * inch, hinge: 0.375 * inch, wrap: 0.75 * inch }
const smallestPanel = 2 * inch
const spineEdge = inch / 16

export const estimateSpine = (pages: number, paper: Paper, cover: CoverType): number =>
  (pages * sheetThickness[paper]) / 2 + boardAllowance[cover]

function spineOf({ spec, pages }: Book): number {
  const { spineWidth, enteredFor } = spec.profile
  const estimate = (count: number, paper: Paper) => estimateSpine(count, paper, spec.cover)
  const now = estimate(pages.length, spec.paper)
  if (spineWidth === null) return now
  if (!enteredFor) return spineWidth
  return Math.max(1, spineWidth + now - estimate(enteredFor.pages, enteredFor.paper))
}

const isCurrent = ({ spec, pages }: Book) =>
  !spec.profile.enteredFor ||
  (spec.profile.enteredFor.pages === pages.length && spec.profile.enteredFor.paper === spec.paper)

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

  const guess = (hard && boards[size]) || trim
  const { exportedCover, spineWidth } = profile
  const across = edges.left + edges.right + (hasFlaps ? 2 * flap : 0)
  const entered = exportedCover &&
    spineWidth !== null && {
      width: (exportedCover.width - across - spineWidth) / 2,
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
    hasFlaps,
    hinge,
    barcode,
    measurements: !entered
      ? 'estimate'
      : !possible
        ? 'impossible'
        : isCurrent(book)
          ? 'entered'
          : 'outOfDate',
  }
}

export const coverSheet = (book: Book): Sheet => coverGeometry(book).sheet

const panelNames: PanelName[] = ['backFlap', 'back', 'spine', 'front', 'frontFlap']

export function panelAt({ panels }: CoverGeometry, x: number): PanelName {
  return panelNames.find((name) => x < panels[name].x + panels[name].width) ?? 'frontFlap'
}

function seen({ x, y, width, height, angle }: PageObject): Box {
  const turned = Math.abs(((angle % 180) + 180) % 180) === 90
  return turned
    ? { x: x + (width - height) / 2, y: y + (height - width) / 2, width: height, height: width }
    : { x, y, width, height }
}

const near = 0.5

function moveAcross(from: CoverGeometry, to: CoverGeometry, x: number, side: number): number {
  const name = panelAt(from, x + side)
  const [before, after] = [from.panels[name], to.panels[name]]
  const share = (x - before.x) / before.width
  const atEdge = Math.min(share, 1 - share) * before.width <= near
  return name === 'spine' || atEdge
    ? after.x + (atEdge ? Math.round(share) : share) * after.width
    : x + after.x + after.width / 2 - before.x - before.width / 2
}

type Line = [start: number, end: number]

function moveSides(from: CoverGeometry, to: CoverGeometry, [start, end]: Line): Line {
  const middle = (start + end) / 2
  const name = panelAt(from, middle)
  const [before, last] = [from.panels[name], from.sheet.trim.width]
  if (name !== 'spine' && start > before.x + near && end < before.x + before.width - near) {
    const by = moveAcross(from, to, middle, 0) - middle
    return [start + by, end + by]
  }
  const onHiddenFlap = middle < 0 || middle > last
  const [left, right] = onHiddenFlap ? [start, end] : [Math.max(0, start), Math.min(last, end)]
  const moved: Line = [moveAcross(from, to, left, near), moveAcross(from, to, right, -near)]
  if (onHiddenFlap) return moved
  const { trim, bleed } = to.sheet
  const uncovered = from.hasFlaps && !to.hasFlaps
  return [
    moved[0] <= near && (uncovered || start < -near) ? -bleed.left : moved[0],
    moved[1] >= trim.width - near && (uncovered || end > last + near)
      ? trim.width + bleed.right
      : moved[1],
  ]
}

function moveEnds(from: Sheet, to: Sheet, [top, bottom]: Line): Line {
  const by = (to.trim.height - from.trim.height) / 2
  return [
    top < -near ? -to.bleed.top : top + by,
    bottom > from.trim.height + near ? to.trim.height + to.bleed.bottom : bottom + by,
  ]
}

function moveObject(object: PageObject, from: CoverGeometry, to: CoverGeometry): ObjectValues {
  const box = seen(object)
  const [left, right] = moveSides(from, to, [box.x, box.x + box.width])
  const [top, bottom] = moveEnds(from.sheet, to.sheet, [box.y, box.y + box.height])
  const [across, down] = [right - left, bottom - top]
  const turned = box.x !== object.x || box.y !== object.y
  const [width, height] = turned ? [down, across] : [across, down]
  const x = left + (across - width) / 2
  const y = top + (down - height) / 2
  const same = [x - object.x, y - object.y, width - object.width, height - object.height].every(
    (difference) => Math.abs(difference) < 1e-6,
  )
  return same ? {} : { x, y, width, height }
}

const isOnFlap = (object: PageObject, geometry: CoverGeometry) =>
  ['backFlap', 'frontFlap'].includes(panelAt(geometry, object.x + object.width / 2))

function refitCover(book: Book, next: Book): Command[] {
  const [from, to] = [coverGeometry(book), coverGeometry(next)]
  const changes = next.cover.objects.flatMap((object): [Id, ObjectValues][] => {
    const onFlap = from.hasFlaps !== to.hasFlaps && isOnFlap(object, from)
    const values = { ...moveObject(object, from, to), ...(onFlap ? { hidden: !to.hasFlaps } : {}) }
    return Object.keys(values).length ? [[object.id, values]] : []
  })
  return changes.length
    ? [{ type: 'changeObjects', pageId: next.cover.id, objects: Object.fromEntries(changes) }]
    : []
}

export const withCover = (book: Book, commands: Command[]): Command[] => [
  ...commands,
  ...refitCover(book, applyCommands(book, commands)),
]

export const changeSpec = (book: Book, values: Partial<BookSpec>): Command[] =>
  withCover(book, [{ type: 'changeBook', values: { spec: { ...book.spec, ...values } } }])

export function paintPanel(
  book: Book,
  name: 'back' | 'spine' | 'front',
  background: Extract<Background, { kind: 'color' | 'photo' }> | null,
): Command[] {
  const geometry = coverGeometry(book)
  const label = `Background of the ${name}`
  const pageId = book.cover.id
  const old = book.cover.objects.filter((object) => object.name === label).map(({ id }) => id)
  const whole = bleedBox(geometry.sheet)
  const panel = geometry.panels[name]
  const left = name === 'back' && !geometry.hasFlaps ? whole.x : panel.x
  const right =
    name === 'front' && !geometry.hasFlaps ? whole.x + whole.width : panel.x + panel.width
  const box = { x: left, y: whole.y, width: right - left, height: whole.height }
  const base = {
    ...box,
    id: newId(),
    angle: 0,
    groupId: null,
    locked: false,
    hidden: false,
    name: label,
  }
  const crop: Crop = background?.kind === 'photo' ? background.crop : plainCrop
  return [
    ...(old.length ? [{ type: 'deleteObjects' as const, pageId, objectIds: old }] : []),
    ...(background
      ? [
          {
            type: 'addObjects' as const,
            pageId,
            at: 0,
            objects: [
              background.kind === 'color'
                ? {
                    ...base,
                    kind: 'shape' as const,
                    shape: 'rectangle' as const,
                    fill: background.color,
                    border: null,
                  }
                : { ...plainFrame, ...base, photoId: background.photoId, crop },
            ],
          },
        ]
      : []),
  ]
}
