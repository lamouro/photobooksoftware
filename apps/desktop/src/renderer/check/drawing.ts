import type { Book } from '@photobook/core'
import type { Fonts } from '@photobook/text'
import { readFont } from '../fonts.ts'

export const loadFonts = (fonts: Fonts, { styles, stories }: Book): Promise<void> =>
  fonts.load(styles, Object.values(stories), readFont)

export function newCanvas(width: number, height: number) {
  const canvas = new OffscreenCanvas(Math.max(1, width), Math.max(1, height))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No canvas')
  return { canvas, context }
}
