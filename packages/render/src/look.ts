import type { Look, Photo, Tones } from '@photobook/core'

export type ShownLook = Look & { tones?: Tones }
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

export const shownLook = (look: Look, photo: Photo): ShownLook =>
  look.enhance && photo.analysis?.tones ? { ...look, tones: photo.analysis.tones } : look

export const changesPixels = ({
  enhance,
  tones,
  filter,
  brightness,
  contrast,
  warmth,
  saturation,
}: ShownLook): boolean =>
  filter !== 'none' ||
  Boolean(enhance && tones) ||
  [brightness, contrast, warmth, saturation].some(Boolean)

const between = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value))

const mostBlack = 30
const leastWhite = 215
const usualMiddle = { least: 0.36, most: 0.6 }
const curveLimits = { least: 0.72, most: 1.15 }
const sharpening = { ignored: 2, share: 0.4, most: 10 }
const colorShift = { ignored: 0.03, share: 0.6, most: 0.06 }

function balance(ratio: number): number {
  const off = 1 - ratio
  const over = Math.max(0, Math.abs(off) - colorShift.ignored) * colorShift.share
  return 1 + Math.sign(off) * Math.min(colorShift.most, over)
}

function enhanced({ low, high, middle, red, blue }: Tones, strength: number): Float64Array[] {
  const black = Math.min(low, mostBlack)
  const range = Math.max(high, leastWhite) - black
  const center = between((middle - black) / range, 0.01, 0.99)
  const wanted = between(center, usualMiddle.least, usualMiddle.most)
  const curve = between(Math.log(wanted) / Math.log(center), curveLimits.least, curveLimits.most)
  return [balance(red), 1, balance(blue)].map((gain) =>
    Float64Array.from({ length: 256 }, (_, value) => {
      const share = between(((value - black) / range) * gain, 0, 1)
      return blend(value, 255 * share ** curve, strength)
    }),
  )
}

function sharpen(
  pixels: Uint8Array | Uint8ClampedArray,
  channels: 3 | 4,
  width: number,
  strength: number,
): void {
  const grays = new Float32Array(pixels.length / channels)
  for (let index = 0, at = 0; index < grays.length; index++, at += channels) {
    grays[index] = brightnessOf([pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0])
  }
  const gray = (at: number) => grays[at] ?? 0
  for (let at = width + 1; at < grays.length - width - 1; at++) {
    if (at % width === 0 || at % width === width - 1) continue
    const around = gray(at - 1) + gray(at + 1) + gray(at - width) + gray(at + width)
    const edge = gray(at) - around / 4
    if (Math.abs(edge) < sharpening.ignored) continue
    const change = between(edge * sharpening.share, -sharpening.most, sharpening.most) * strength
    for (let channel = at * channels; channel < at * channels + 3; channel++) {
      pixels[channel] = between(Math.round((pixels[channel] ?? 0) + change), 0, 255)
    }
  }
}

export function applyLook(
  pixels: Uint8Array | Uint8ClampedArray,
  channels: 3 | 4,
  look: ShownLook,
  width: number,
): void {
  if (!changesPixels(look)) return
  const filter = filters[look.filter]
  const [reds, greens, blues] = look.tones ? enhanced(look.tones, look.enhance) : []
  const tone = (value: number) =>
    (value * (1 + look.brightness / 2) - 128) * (1 + look.contrast / 2) + 128
  for (let index = 0; index < pixels.length; index += channels) {
    const [red = 0, green = 0, blue = 0] = [pixels[index], pixels[index + 1], pixels[index + 2]]
    const color = filter([reds?.[red] ?? red, greens?.[green] ?? green, blues?.[blue] ?? blue])
    const gray = brightnessOf(color)
    for (const [channel, warmth] of [24, 0, -24].entries()) {
      const value = blend(gray, color[channel] ?? 0, 1 + look.saturation) + warmth * look.warmth
      pixels[index + channel] = Math.min(255, Math.max(0, Math.round(tone(value))))
    }
  }
  if (look.tones) sharpen(pixels, channels, width, look.enhance)
}
