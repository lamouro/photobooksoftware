import type { Book, Box, Grid, Id, Page } from './book.ts'
import { bounds } from './boxes.ts'
import { coverGeometry, sheetOf } from './cover.ts'
import { bleedBox } from './sheet.ts'
import { pageLeft, safeBox, type Spread, spreadObjects, spreadPages, trimBox } from './spread.ts'

export type Axis = 'x' | 'y'
export type SnapKind =
  'trim' | 'bleed' | 'safe' | 'center' | 'fold' | 'guide' | 'grid' | 'object' | 'middle'
type SnapTarget = { at: number; kind: SnapKind; box: Box }
export type SnapTargets = Record<Axis, SnapTarget[]> & { boxes: Box[] }
export type SnapMark =
  | { kind: 'line'; axis: Axis; at: number; from: number; to: number; snappedTo: SnapKind }
  | { kind: 'gap'; axis: Axis; at: number; from: number; to: number }
export type SnapTo = { guides: boolean; objects: boolean; grid: boolean }
export type Snapped = { x: number; y: number; marks: SnapMark[] }

type Span = { from: number; to: number }
type Candidate = { by: number; mark: (box: Box) => SnapMark[] }

export const snapPixels = 6
const exact = 1e-6

const other = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x')

export function spanOf(box: Box, axis: Axis): Span {
  return axis === 'x'
    ? { from: box.x, to: box.x + box.width }
    : { from: box.y, to: box.y + box.height }
}

export function gridBoxes(area: Box, { columns, rows, gap, margin }: Grid): Box[] {
  const width = (area.width - 2 * margin - (columns - 1) * gap) / columns
  const height = (area.height - 2 * margin - (rows - 1) * gap) / rows
  if (width <= 0 || height <= 0) return []
  return Array.from({ length: columns * rows }, (_, index) => ({
    x: area.x + margin + (index % columns) * (width + gap),
    y: area.y + margin + Math.floor(index / columns) * (height + gap),
    width,
    height,
  }))
}

export function snapTargets(book: Book, spread: Spread, moving: Id[], to: SnapTo): SnapTargets {
  const targets: SnapTargets = { x: [], y: [], boxes: [] }
  const add = (axis: Axis, at: number, kind: SnapKind, box: Box) =>
    targets[axis].push({ at, kind, box })
  const addEdges = (box: Box, kind: SnapKind) => {
    for (const axis of ['x', 'y'] as const) {
      const span = spanOf(box, axis)
      add(axis, span.from, kind, box)
      add(axis, span.to, kind, box)
    }
  }
  const addMiddle = (box: Box, kind: SnapKind) => {
    add('x', box.x + box.width / 2, kind, box)
    add('y', box.y + box.height / 2, kind, box)
  }
  const { all = [], grid = null } = book.guides ?? {}
  const addPage = (page: Page) => {
    const trim = trimBox(book, page)
    const bleed = bleedBox(sheetOf(book, page))
    if (grid?.shown && to.grid) for (const box of gridBoxes(trim, grid)) addEdges(box, 'grid')
    if (!to.guides) return
    if (spread.left && spread.right) add('x', 0, 'fold', trim)
    if (page.kind === 'cover') {
      const { panels, safe, shown } = coverGeometry(book)
      for (const name of shown) {
        add('x', panels[name].x, 'fold', trim)
        addEdges(safe[name], 'safe')
      }
      addMiddle(panels.front, 'center')
    }
    addEdges(trim, 'trim')
    addMiddle(trim, 'center')
    addEdges(safeBox(book, page), 'safe')
    addEdges({ ...bleed, x: bleed.x + pageLeft(book, page) }, 'bleed')
    for (const { axis, at } of [...all, ...(page.guides ?? [])]) {
      add(axis, axis === 'x' ? at + trim.x : at, 'guide', trim)
    }
  }
  for (const page of spreadPages(spread)) addPage(page)
  if (!to.objects) return targets
  for (const { object } of spreadObjects(book, spread)) {
    if (object.hidden || moving.includes(object.id)) continue
    const box = bounds(object)
    targets.boxes.push(box)
    addEdges(box, 'object')
    addMiddle(box, 'middle')
  }
  return targets
}

function lineMarks(axis: Axis, { at, kind, box }: SnapTarget, moved: Box): SnapMark[] {
  const across = other(axis)
  const [a, b] = [spanOf(box, across), spanOf(moved, across)]
  const line: SnapMark = {
    kind: 'line',
    axis,
    at,
    from: Math.min(a.from, b.from),
    to: Math.max(a.to, b.to),
    snappedTo: kind,
  }
  const [first, second] = a.from < b.from ? [a, b] : [b, a]
  const isApart = second.from - first.to > exact
  return isApart && (kind === 'object' || kind === 'middle')
    ? [line, { kind: 'gap', axis: across, at, from: first.to, to: second.from }]
    : [line]
}

function gapCandidates(box: Box, boxes: Box[], axis: Axis): Candidate[] {
  const across = other(axis)
  const { from, to } = spanOf(box, axis)
  const size = to - from
  const band = spanOf(box, across)
  const row = boxes
    .filter((item) => {
      const span = spanOf(item, across)
      return span.from < band.to && span.to > band.from
    })
    .map((item) => spanOf(item, axis))
    .toSorted((a, b) => a.from - b.from)
  const at = (moved: Box) => spanOf(moved, across).from + (band.to - band.from) / 2
  const gap = (moved: Box, start: number, end: number): SnapMark => ({
    kind: 'gap',
    axis,
    at: at(moved),
    from: start,
    to: end,
  })
  return row.slice(1).flatMap((next, index): Candidate[] => {
    const before = row[index]
    if (!before || next.from - before.to <= exact) return []
    const space = next.from - before.to
    const room = (space - size) / 2
    return [
      ...(room > exact
        ? [
            {
              by: before.to + room - from,
              mark: (moved: Box) => [
                gap(moved, before.to, before.to + room),
                gap(moved, next.from - room, next.from),
              ],
            },
          ]
        : []),
      {
        by: next.to + space - from,
        mark: (moved: Box) => [
          gap(moved, before.to, next.from),
          gap(moved, next.to, next.to + space),
        ],
      },
      {
        by: before.from - space - size - from,
        mark: (moved: Box) => [
          gap(moved, before.from - space, before.from),
          gap(moved, before.to, next.from),
        ],
      },
    ]
  })
}

function nearest(candidates: Candidate[], range: number): { by: number; marks: Candidate[] } {
  let best: number | null = null
  for (const { by } of candidates) {
    if (Math.abs(by) <= range && (best === null || Math.abs(by) < Math.abs(best))) best = by
  }
  const by = best
  return by === null
    ? { by: 0, marks: [] }
    : { by, marks: candidates.filter((item) => Math.abs(item.by - by) < exact) }
}

const lineCandidates = (edges: number[], targets: SnapTarget[], axis: Axis): Candidate[] =>
  edges.flatMap((edge) =>
    targets.map((target) => ({
      by: target.at - edge,
      mark: (moved: Box) => lineMarks(axis, target, moved),
    })),
  )

function withoutRepeats(marks: SnapMark[]): SnapMark[] {
  const lines = new Map<string, SnapMark>()
  for (const mark of marks) {
    const place = mark.kind === 'gap' ? [mark.from, mark.to] : [mark.at]
    const key = [mark.kind, mark.axis, ...place.map((at) => at.toFixed(3))].join(' ')
    const known = lines.get(key)
    lines.set(
      key,
      known
        ? { ...known, from: Math.min(known.from, mark.from), to: Math.max(known.to, mark.to) }
        : mark,
    )
  }
  return [...lines.values()]
}

export function snapMove(box: Box, targets: SnapTargets, range: number): Snapped {
  const found = (axis: Axis) => {
    const { from, to } = spanOf(box, axis)
    return nearest(
      [
        ...lineCandidates([from, (from + to) / 2, to], targets[axis], axis),
        ...gapCandidates(box, targets.boxes, axis),
      ],
      range,
    )
  }
  const [x, y] = [found('x'), found('y')]
  const moved = { ...box, x: box.x + x.by, y: box.y + y.by }
  const marks = [...x.marks, ...y.marks].flatMap(({ mark }) => mark(moved))
  return { x: x.by, y: y.by, marks: withoutRepeats(marks) }
}

export function snapPoint(
  point: { x: number | null; y: number | null },
  targets: SnapTargets,
  range: number,
): Snapped {
  const found = (axis: Axis) => {
    const edge = point[axis]
    return nearest(edge === null ? [] : lineCandidates([edge], targets[axis], axis), range)
  }
  const [x, y] = [found('x'), found('y')]
  const at = { x: (point.x ?? 0) + x.by, y: (point.y ?? 0) + y.by, width: 0, height: 0 }
  const marks = [...x.marks, ...y.marks]
    .flatMap(({ mark }) => mark(at))
    .filter(({ kind }) => kind === 'line')
  return { x: x.by, y: y.by, marks: withoutRepeats(marks) }
}
