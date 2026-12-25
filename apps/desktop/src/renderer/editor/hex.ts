import type { Color } from '@photobook/core'
import { toRgb } from '@photobook/render'

export const toHex = (color: Color): string =>
  `#${toRgb(color)
    .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
    .join('')}`
