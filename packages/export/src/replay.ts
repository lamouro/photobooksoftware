import { type Matrix, multiply } from '@photobook/core'
import { create, type Font } from 'fontkit'
import sharp from 'sharp'
import { apply } from '@photobook/render'
import type { Ink } from './inks.ts'
import { coverage, paint, type Raster, stamp, unitSquare } from './raster.ts'
import { type Dictionary, type PdfFile, readCommands, type Value } from './read-pdf.ts'

type State = { matrix: Matrix; clips: string[]; fill: Ink; stroke: Ink; line: number }
export type Findings = { problems: Set<PdfProblem>; density: number }
export type PdfProblem = 'font' | 'color' | 'transparency' | 'resolution' | 'content'

const highestDensity = 303

const fit = (x: number, y: number, most: number) =>
  Math.min(most, Math.max(1, Math.round(Math.hypot(x, y))))

export class Replay {
  readonly #file: PdfFile
  readonly #channels: number
  readonly #fonts = new Map<number, Font>()

  constructor(file: PdfFile, channels: number) {
    this.#file = file
    this.#channels = channels
  }

  #font(reference: Value | undefined): Font | null {
    if (!reference || typeof reference !== 'object' || !('reference' in reference)) return null
    const id = reference.reference
    const known = this.#fonts.get(id)
    if (known) return known
    const [descendant] = this.#file.list(this.#file.entries(reference).DescendantFonts)
    const { FontFile2, FontFile3 } = this.#file.entries(
      this.#file.entries(descendant).FontDescriptor,
    )
    if (!FontFile2 && !FontFile3) return null
    const font = create(this.#file.stream(FontFile2 ?? FontFile3))
    if (!('layout' in font)) return null
    this.#fonts.set(id, font)
    return font
  }

  async #image(raster: Raster, state: State, reference: Value, findings: Findings) {
    const { problems } = findings
    const { Width, Height, ColorSpace, SMask, Mask, Subtype } = this.#file.entries(reference)
    if (Subtype !== '/Image') {
      problems.add('content')
      return
    }
    if (SMask || Mask) problems.add('transparency')
    const space = this.#file.value(ColorSpace)
    if (this.#channels === 4 ? space !== '/DeviceCMYK' : !Array.isArray(space)) {
      problems.add('color')
      return
    }
    const [a, b, c, d] = state.matrix
    const densities = [Number(Width) / Math.hypot(a, b), Number(Height) / Math.hypot(c, d)].map(
      (pixels) => pixels * 72,
    )
    findings.density = Math.min(findings.density, ...densities)
    if (Math.max(...densities) > highestDensity) problems.add('resolution')
    const inPixels = multiply(raster.matrix, state.matrix)
    const size = {
      width: fit(inPixels[0], inPixels[1], Number(Width)),
      height: fit(inPixels[2], inPixels[3], Number(Height)),
    }
    const picture = sharp(this.#file.stream(reference), { limitInputPixels: false }).resize({
      ...size,
      fit: 'fill',
    })
    const data = await (
      this.#channels === 4 ? picture.pipelineColourspace('cmyk').toColourspace('cmyk') : picture
    )
      .raw()
      .toBuffer()
    const mask = await coverage(raster, clipped(state, square(state.matrix)))
    const upright = multiply(state.matrix, [1, 0, 0, -1, 0, 1])
    stamp(raster, mask, upright, { ...size, channels: this.#channels, data })
  }

  async draw(raster: Raster, page: Dictionary, height: number, findings: Findings) {
    const file = this.#file
    const { problems } = findings
    const { Font, XObject, ExtGState } = file.entries(page.Resources)
    if (ExtGState || page.Group) problems.add('transparency')
    const fonts = file.entries(Font)
    const images = file.entries(XObject)
    const saved: State[] = []
    let state: State = {
      matrix: [1, 0, 0, -1, 0, height],
      clips: [],
      fill: [0],
      stroke: [0],
      line: 1,
    }
    let path = ''
    let isClip = false
    let font: Font | null = null
    let size = 0
    let textMatrix: Matrix = [1, 0, 0, 1, 0, 0]
    let glyphs = ''
    const point = (values: number[]) =>
      values
        .flatMap((x, index) => (index % 2 ? [] : apply(state.matrix, x, values[index + 1] ?? 0)))
        .join(' ')
    const color = (values: number[], allowed: boolean) => {
      if (!allowed) problems.add('color')
      return values
    }
    const showText = async () => {
      if (glyphs) paint(raster, await coverage(raster, clipped(state, glyphs)), state.fill)
      glyphs = ''
    }
    const finish = () => {
      if (isClip) state = { ...state, clips: [...state.clips, path] }
      isClip = false
      path = ''
    }

    for (const { command, values } of readCommands(file.stream(page.Contents))) {
      const numbers = values.filter((value) => typeof value === 'number')
      const [first] = values
      const name = typeof first === 'string' ? first.slice(1) : ''
      switch (command) {
        case 'q':
          saved.push(state)
          break
        case 'Q':
          state = saved.pop() ?? state
          break
        case 'cm':
          state = { ...state, matrix: multiply(state.matrix, numbers as Matrix) }
          break
        case 'w':
          state = { ...state, line: numbers[0] ?? 1 }
          break
        case 'm':
        case 'l':
        case 'c':
          path += `${command.toUpperCase()}${point(numbers)}`
          break
        case 'h':
          path += 'Z'
          break
        case 're': {
          const [x = 0, y = 0, width = 0, tall = 0] = numbers
          const corners = [x, y, x + width, y, x + width, y + tall, x, y + tall]
          path += `M${point(corners.slice(0, 2))}L${point(corners.slice(2))}Z`
          break
        }
        case 'W':
          isClip = true
          break
        case 'n':
          finish()
          break
        case 'f': {
          const svg = clipped(state, `<path d="${path}"/>`)
          paint(raster, await coverage(raster, svg), state.fill)
          finish()
          break
        }
        case 'S': {
          const [a, b, c, d] = state.matrix
          const line = state.line * Math.sqrt(Math.abs(a * d - b * c))
          const svg = `<path d="${path}" fill="none" stroke="#000" stroke-width="${line}"/>`
          paint(raster, await coverage(raster, clipped(state, svg)), state.stroke)
          finish()
          break
        }
        case 'cs':
        case 'CS':
          break
        case 'k':
          state = { ...state, fill: color(numbers, this.#channels === 4) }
          break
        case 'K':
          state = { ...state, stroke: color(numbers, this.#channels === 4) }
          break
        case 'g':
          state = { ...state, fill: color(numbers, this.#channels === 3) }
          break
        case 'G':
          state = { ...state, stroke: color(numbers, this.#channels === 3) }
          break
        case 'sc':
          state = { ...state, fill: color(numbers, this.#channels === 3) }
          break
        case 'SC':
          state = { ...state, stroke: color(numbers, this.#channels === 3) }
          break
        case 'BT':
          break
        case 'ET':
          await showText()
          break
        case 'Tf':
          font = this.#font(fonts[name])
          size = numbers[0] ?? 0
          if (!font) problems.add('font')
          break
        case 'Tm':
          textMatrix = numbers as Matrix
          break
        case 'Tj': {
          const text = first && typeof first === 'object' && 'text' in first ? first.text : ''
          const code = text.charCodeAt(0) * 256 + text.charCodeAt(1)
          if (!font || text.length !== 2) {
            problems.add(font ? 'content' : 'font')
            break
          }
          const scale = size / font.unitsPerEm
          const place = [state.matrix, textMatrix, [scale, 0, 0, scale, 0, 0] as Matrix]
          const outline = font.getGlyph(code).path.toSVG()
          glyphs += `<path transform="matrix(${place.reduce(multiply).join(' ')})" d="${outline}"/>`
          break
        }
        case 'Do': {
          const image = images[name]
          if (image) await this.#image(raster, state, image, findings)
          else problems.add('content')
          break
        }
        default:
          problems.add('content')
      }
    }
  }
}

const square = (matrix: Matrix) =>
  `<path transform="matrix(${matrix.join(' ')})" d="${unitSquare}"/>`

const clipped = ({ clips }: State, svg: string) =>
  clips.reduceRight(
    (inside, clip, index) =>
      `<clipPath id="c${index}"><path d="${clip}"/></clipPath><g clip-path="url(#c${index})">${inside}</g>`,
    svg,
  )
