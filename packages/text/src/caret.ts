import type { Point } from '@photobook/core'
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

export function positionAt(layout: TextLayout, frame: TextFrame, { x, y }: Point): TextPosition {
  const wanted = Math.floor(
    (x - frame.inset + frame.columnGap / 2) / (columnWidth(frame) + frame.columnGap),
  )
  const reached = layout.lines.findLast(({ column }) => column <= Math.max(0, wanted))?.column
  const lines = layout.lines.filter(({ column }) => column === reached)
  const line = lines.find(({ top, height }) => y < top + height) ?? lines.at(-1)
  const [stop] = line?.stops.toSorted((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)) ?? []
  return { paragraph: line?.paragraph ?? 0, offset: stop?.offset ?? 0 }
}
