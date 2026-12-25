import type { Color } from '@photobook/core'

export function toRgb(color: Color): [red: number, green: number, blue: number] {
  if (color.space === 'rgb') return [color.r, color.g, color.b]
  const channel = (ink: number) => Math.round(255 * (1 - ink / 100) * (1 - color.k / 100))
  return [channel(color.c), channel(color.m), channel(color.y)]
}
