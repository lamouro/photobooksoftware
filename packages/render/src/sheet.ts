import type { Book, Sheet } from '@photobook/core'

export function coverSheet({ spec }: Book): Sheet | null {
  const { exportedCover, coverWrap, bleed } = spec.profile
  if (!exportedCover) return null
  const edge = coverWrap ?? bleed.outside
  const { width, height } = exportedCover
  if (width <= 2 * edge || height <= 2 * edge) {
    throw new Error('The exported cover is smaller than its bleed')
  }
  return {
    trim: { width: width - 2 * edge, height: height - 2 * edge },
    bleed: { top: edge, right: edge, bottom: edge, left: edge },
  }
}
