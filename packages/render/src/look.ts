import type { Look } from '@photobook/core'

type Rgb = [red: number, green: number, blue: number]

const brightnessOf = ([red, green, blue]: Rgb) => 0.299 * red + 0.587 * green + 0.114 * blue
const blend = (from: number, to: number, amount: number) => from + (to - from) * amount

const filters: Record<Look['filter'], (color: Rgb) => Rgb> = {
  none: (color) => color,
  mono: (color) => {
    const gray = brightnessOf(color)
    return [gray, gray, gray]
  },
  warm: ([red, green, blue]) => [red * 1.06 + 6, green * 1.01 + 2, blue * 0.9],
  cool: ([red, green, blue]) => [red * 0.92, green, blue * 1.06 + 6],
  faded: (color) => {
    const gray = brightnessOf(color)
    const [red, green, blue] = color.map((value) => blend(gray, value, 0.75) * 0.82 + 34) as Rgb
    return [red, green, blue]
  },
}

export const changesPixels = ({
  filter,
  brightness,
  contrast,
  warmth,
  saturation,
}: Look): boolean => filter !== 'none' || [brightness, contrast, warmth, saturation].some(Boolean)

export function applyLook(
  pixels: Uint8Array | Uint8ClampedArray,
  channels: 3 | 4,
  look: Look,
): void {
  if (!changesPixels(look)) return
  const filter = filters[look.filter]
  const tone = (value: number) =>
    (value * (1 + look.brightness / 2) - 128) * (1 + look.contrast / 2) + 128
  for (let index = 0; index < pixels.length; index += channels) {
    const color = filter([pixels[index] ?? 0, pixels[index + 1] ?? 0, pixels[index + 2] ?? 0])
    const gray = brightnessOf(color)
    for (const [channel, warmth] of [24, 0, -24].entries()) {
      const value = blend(gray, color[channel] ?? 0, 1 + look.saturation) + warmth * look.warmth
      pixels[index + channel] = Math.min(255, Math.max(0, Math.round(tone(value))))
    }
  }
}
