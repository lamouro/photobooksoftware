import type { Color } from '@photobook/core'
import { toRgb } from './color.ts'
import type { DrawingItem } from './drawing.ts'

function gray(color: Color): Color {
  const [red, green, blue] = toRgb(color)
  const k = 100 - (0.299 * red + 0.587 * green + 0.114 * blue) / 2.55
  return { space: 'cmyk', c: 0, m: 0, y: 0, k: Math.min(100, Math.max(0, k)) }
}

const colored = <T extends { color: Color }>(part: T): T => ({ ...part, color: gray(part.color) })

export function inGray(item: DrawingItem): DrawingItem {
  if (item.kind === 'photo') return { ...item, look: { ...item.look, filter: 'mono', warmth: 0 } }
  if (item.kind === 'shape') {
    const { fill, stroke } = item
    return {
      ...item,
      fill: fill && gray(fill),
      stroke: stroke && { ...stroke, color: gray(stroke.color) },
    }
  }
  if (item.kind !== 'text') return item
  return {
    ...item,
    paragraphs: item.paragraphs.map((paragraph) => ({
      ...paragraph,
      spans: paragraph.spans.map(({ text, look }) => ({ text, look: colored(look) })),
    })),
    lines: item.lines.map((line) => ({
      ...line,
      runs: line.runs.map(colored),
      underlines: line.underlines.map(colored),
    })),
  }
}
