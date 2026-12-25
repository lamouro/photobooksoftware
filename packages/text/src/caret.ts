import type { Box, Point } from '@photobook/core'
import { columnWidth, type TextFrame, type TextLayout, type TextLine } from './layout.ts'

export type TextPosition = { paragraph: number; offset: number }
export type Caret = { x: number; top: number; height: number; line: number }

export function caretAt(layout: TextLayout, position: TextPosition): Caret | null {
  const stopIn = (line: TextLine) =>
    line.paragraph === position.paragraph
      ? line.stops.find(({ offset }) => offset === position.offset)
      : undefined
  const index = layout.lines.findLastIndex((line) => stopIn(line))
  const line = layout.lines[index]
  const stop = line && stopIn(line)
  return stop ? { x: stop.x, top: line.top, height: line.height, line: index } : null
}

const nearestStop = (line: TextLine, x: number): number =>
  line.stops.toSorted((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]?.offset ?? 0

export function positionAt(layout: TextLayout, frame: TextFrame, { x, y }: Point): TextPosition {
  const wanted = Math.floor(
    (x - frame.inset + frame.columnGap / 2) / (columnWidth(frame) + frame.columnGap),
  )
  const reached = layout.lines.findLast(({ column }) => column <= Math.max(0, wanted))?.column
  const lines = layout.lines.filter(({ column }) => column === reached)
  const line = lines.find(({ top, height }) => y < top + height) ?? lines.at(-1)
  return { paragraph: line?.paragraph ?? 0, offset: line ? nearestStop(line, x) : 0 }
}

export function lineEdge(layout: TextLayout, position: TextPosition, by: -1 | 1): TextPosition {
  const caret = caretAt(layout, position)
  const stop = caret && layout.lines[caret.line]?.stops.at(by === 1 ? -1 : 0)
  return stop ? { ...position, offset: stop.offset } : position
}

export function lineStep(
  layout: TextLayout,
  frame: TextFrame,
  position: TextPosition,
  by: -1 | 1,
  wanted?: number,
): { position: TextPosition; x: number } | null {
  const caret = caretAt(layout, position)
  const from = caret && layout.lines[caret.line]
  if (!from) return null
  const step = columnWidth(frame) + frame.columnGap
  const x = wanted ?? caret.x - from.column * step
  const to = layout.lines[caret.line + by]
  if (!to) {
    const edge = lineEdge(layout, position, by)
    return { position: edge, x }
  }
  const offset = nearestStop(to, x + to.column * step)
  return { position: { paragraph: to.paragraph, offset }, x }
}

const paragraphEnd = 4

export function selectionBoxes(
  layout: TextLayout,
  { from, to }: { from: TextPosition; to: TextPosition },
): Box[] {
  return layout.lines.flatMap(({ paragraph, stops, top, height }, index) => {
    if (paragraph < from.paragraph || paragraph > to.paragraph) return []
    const start = paragraph === from.paragraph ? from.offset : 0
    const end = paragraph === to.paragraph ? to.offset : Infinity
    const inside = stops.filter(({ offset }) => offset >= start && offset <= end)
    const isLast = layout.lines[index + 1]?.paragraph !== paragraph
    const goesOn = isLast && paragraph < to.paragraph
    const xs = inside.map(({ x }) => x)
    const left = Math.min(...xs)
    const width = Math.max(...xs) - left + (goesOn ? paragraphEnd : 0)
    return inside.length && width > 0 ? [{ x: left, y: top, width, height }] : []
  })
}
