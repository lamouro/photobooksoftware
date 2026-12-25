import type { Color } from '@photobook/core'
import { toRgb } from '@photobook/render'
import sharp, { type Sharp } from 'sharp'

export type Ink = number[]

const onlyBlack = [0, 0, 0, 1]
const richBlack = [0.6, 0.5, 0.5, 1]
const darkest = 35
const largeSide = 36
const steps = Array.from({ length: 17 }, (_, step) => Math.round((step * 255) / 16))

const isBlack = (color: Color): boolean => Math.max(...toRgb(color)) <= darkest

export class Inks {
  readonly channels: 3 | 4
  readonly #profile: string
  readonly #known = new Map<string, Ink>()
  #limit = 4

  private constructor(channels: 3 | 4, profile: string) {
    this.channels = channels
    this.#profile = profile
  }

  static async open(space: 'cmyk' | 'rgb', profile: string): Promise<Inks> {
    const inks = new Inks(space === 'cmyk' ? 4 : 3, profile)
    const cube = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => [r, g, b])))
    const converted = await inks.#convert(cube)
    if (space === 'cmyk') {
      inks.#limit = Math.max(...converted.map((ink) => ink.reduce((sum, part) => sum + part, 0)))
    }
    return inks
  }

  get limit(): number {
    return this.#limit
  }

  apply(picture: Sharp): Sharp {
    return picture.withIccProfile(this.#profile, { attach: false })
  }

  attach(picture: Sharp): Sharp {
    return picture.withIccProfile(this.#profile)
  }

  async #convert(colors: number[][]): Promise<Ink[]> {
    const { data, info } = await this.apply(
      sharp(Uint8Array.from(colors.flat()), {
        raw: { width: colors.length, height: 1, channels: 3 },
      }),
    )
      .raw()
      .toBuffer({ resolveWithObject: true })
    if (info.channels !== this.channels) throw new Error('The color profile cannot be used')
    return colors.map((_, index) =>
      Array.from(
        data.subarray(index * this.channels, (index + 1) * this.channels),
        (part) => part / 255,
      ),
    )
  }

  async learn(colors: Color[]): Promise<void> {
    if (this.channels === 3) return
    const fresh = colors.filter(
      (color) => color.space === 'rgb' && !this.#known.has(JSON.stringify(color)),
    )
    if (!fresh.length) return
    const converted = await this.#convert(fresh.map(toRgb))
    fresh.forEach((color, index) => {
      this.#known.set(JSON.stringify(color), converted[index] ?? onlyBlack)
    })
  }

  hold([c = 0, m = 0, y = 0, k = 0]: Ink): Ink {
    const share = Math.min(1, Math.max(0, this.#limit - k) / (c + m + y || 1))
    return [c * share, m * share, y * share, k]
  }

  #of(color: Color): Ink {
    if (this.channels === 3) return toRgb(color).map((part) => part / 255)
    if (color.space === 'cmyk') {
      return this.hold([color.c / 100, color.m / 100, color.y / 100, color.k / 100])
    }
    const known = this.#known.get(JSON.stringify(color))
    if (!known) throw new Error('This color was not converted')
    return known
  }

  line(color: Color): Ink {
    if (!isBlack(color)) return this.#of(color)
    return this.channels === 3 ? [0] : onlyBlack
  }

  area(color: Color, { width, height }: { width: number; height: number }): Ink {
    const plain = color.space === 'rgb' || color.c + color.m + color.y === 0
    if (this.channels === 3 || !isBlack(color) || !plain) return this.#of(color)
    return Math.min(width, height) >= largeSide ? this.hold(richBlack) : onlyBlack
  }
}
