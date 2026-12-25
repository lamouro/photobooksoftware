import type { Box, Color } from '@photobook/core'
import { identity, oval, type Path, rectangle } from './geometry.ts'
import type { ShapeItem } from './drawing.ts'

const step = 18

const starts = (from: number, size: number) =>
  Array.from({ length: Math.ceil(size / step) }, (_, index) => from + index * step)

const marks: Record<string, (box: Box) => Path> = {
  dots: ({ x, y, width, height }) =>
    starts(x, width).flatMap((left) =>
      starts(y, height).flatMap((top) =>
        oval({ x: left + step / 2 - 1.5, y: top + step / 2 - 1.5, width: 3, height: 3 }),
      ),
    ),
  stripes: ({ x, y, width, height }) =>
    starts(x, width).flatMap((left) =>
      rectangle({ x: left, y, width: Math.min(step / 2, x + width - left), height }),
    ),
  grid: ({ x, y, width, height }) => [
    ...starts(x, width).flatMap((left) => rectangle({ x: left, y, width: 0.5, height })),
    ...starts(y, height).flatMap((top) => rectangle({ x, y: top, width, height: 0.5 })),
  ],
}

export const patternNames: string[] = Object.keys(marks)

export function patternItems(pattern: string, colors: Color[], box: Box): ShapeItem[] {
  const mark = Object.hasOwn(marks, pattern) ? marks[pattern] : undefined
  const paths = [rectangle(box), mark?.(box) ?? []]
  return paths.flatMap((path, index) => {
    const fill = colors[index]
    return fill && path.length
      ? [{ kind: 'shape', objectId: null, matrix: identity, path, fill, stroke: null }]
      : []
  })
}
