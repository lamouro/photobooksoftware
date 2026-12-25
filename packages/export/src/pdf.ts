import {
  type PageDrawing,
  type Path,
  type PhotoItem,
  type PrintedItem,
  printedItems,
  shadowPicture,
  type TextItem,
  toRgb,
} from '@photobook/render'
import { type Box, type Color, bleedBox } from '@photobook/core'
import type { Fonts, GlyphRun } from '@photobook/text'
import Pdf from 'pdfkit'

export type Reference = { end(data?: Uint8Array): void }
type SetColor = (color: Color) => void
type EmbeddedFont = {
  id: string
  ref(): Reference
  subset: { glyphs: number[] }
  widths: number[]
  unicode: number[][]
}
export type Document = InstanceType<typeof Pdf> & {
  _font: EmbeddedFont
  page: {
    fonts: Record<string, Reference>
    xobjects: Record<string, Reference>
    colorSpaces: Record<string, unknown>
  }
}
export type PdfOptions = {
  fonts: Fonts
  picture: (item: PhotoItem) => Promise<Uint8Array>
}

const shadowDensity = 2
const glyphCodes = new WeakMap<EmbeddedFont, Map<string, number>>()
const hex = (value: number) => value.toString(16).padStart(4, '0')
const short = (value: number) => Number(value.toFixed(4))

export function trace(doc: Document, path: Path): void {
  for (const step of path) {
    if (step[0] === 'Z') doc.closePath()
    else if (step[0] === 'C') {
      doc.bezierCurveTo(step[1], step[2], step[3], step[4], step[5], step[6])
    } else if (step[0] === 'M') doc.moveTo(step[1], step[2])
    else doc.lineTo(step[1], step[2])
  }
}

function drawRun(doc: Document, run: GlyphRun, fonts: Fonts, setColor: SetColor): void {
  const font = fonts.font(run.face)
  doc.registerFont(run.face.file, fonts.bytes(run.face)).font(run.face.file)
  const { _font: embedded, page } = doc
  page.fonts[embedded.id] ??= embedded.ref()
  const codes = glyphCodes.get(embedded) ?? new Map<string, number>()
  glyphCodes.set(embedded, codes)
  doc.save().transform(1, 0, 0, -1, 0, 0)
  setColor(run.color)
  doc.addContent(`BT /${embedded.id} ${short(run.size)} Tf`)
  for (const glyph of run.glyphs) {
    const key = `${glyph.id} ${glyph.text}`
    let id = codes.get(key)
    if (id === undefined) {
      id = embedded.subset.glyphs.push(glyph.id) - 1
      embedded.widths[id] = (font.getGlyph(glyph.id).advanceWidth * 1000) / font.unitsPerEm
      embedded.unicode[id] = Array.from(glyph.text, (part) => part.codePointAt(0) ?? 0)
      codes.set(key, id)
    }
    doc.addContent(`1 0 0 1 ${short(glyph.x)} ${short(-glyph.y)} Tm <${hex(id)}> Tj`)
  }
  doc.addContent('ET').restore()
}

export function drawText(doc: Document, item: TextItem, fonts: Fonts, setColor: SetColor): void {
  for (const line of item.lines.filter(({ fits }) => fits)) {
    for (const { x, y, width, thickness, color } of line.underlines) {
      setColor(color)
      doc.rect(x, y - thickness / 2, width, thickness).fill()
    }
    for (const run of line.runs) drawRun(doc, run, fonts, setColor)
  }
}

function drawShadow(doc: Document, item: PrintedItem & { kind: 'shadow' }, name: string): void {
  const { x, y, width, height, columns, rows, alpha } = shadowPicture(item, shadowDensity)
  const image = { Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceGray', BitsPerComponent: 8 }
  const mask = doc.ref({ ...image, Width: columns, Height: rows, Interpolate: true })
  mask.end(alpha)
  const black = doc.ref({ ...image, Width: 1, Height: 1, SMask: mask })
  black.end(new Uint8Array(1))
  doc.page.xobjects[name] = black
  doc.transform(width, 0, 0, -height, x, y + height).addContent(`/${name} Do`)
}

type ProofPicture = { bytes: Uint8Array; part: Box }

export async function drawProof(
  doc: Document,
  drawing: PageDrawing,
  fonts: Fonts,
  picture: (item: PhotoItem) => Promise<ProofPicture | null>,
): Promise<void> {
  for (const item of printedItems(drawing)) {
    doc.save()
    const count = Object.keys(doc.page.xobjects).length
    if (item.kind === 'shadow') drawShadow(doc, item, `Shadow${count}`)
    else doc.transform(...item.matrix)
    if (item.kind === 'shape') {
      if (item.fill) {
        trace(doc, item.path)
        doc.fill(toRgb(item.fill))
      }
      if (item.stroke) {
        trace(doc, item.path)
        doc.lineWidth(item.stroke.width).stroke(toRgb(item.stroke.color))
      }
    }
    if (item.kind === 'photo') {
      const found = await picture(item)
      if (found) {
        const { x, y, ...size } = found.part
        trace(doc, item.clip)
        doc
          .clip()
          .transform(...item.picture)
          .fillOpacity(item.opacity)
        doc.image(Buffer.from(found.bytes), x, y, size)
      }
    }
    if (item.kind === 'text') drawText(doc, item, fonts, (color) => doc.fillColor(toRgb(color)))
    doc.restore()
  }
}

export async function pagesPdf(
  drawings: PageDrawing[],
  { fonts, picture }: PdfOptions,
): Promise<Uint8Array> {
  const doc = new Pdf({ autoFirstPage: false }) as Document
  const chunks: Uint8Array[] = []
  const finished = new Promise<Uint8Array>((done, failed) => {
    doc.on('data', (chunk: Uint8Array) => chunks.push(chunk))
    doc.on('end', () => done(Buffer.concat(chunks)))
    doc.on('error', failed)
  })
  for (const drawing of drawings) {
    const { x, y, width, height } = bleedBox(drawing)
    doc.addPage({ size: [width, height], margin: 0 })
    doc.translate(-x, -y)
    await drawProof(doc, drawing, fonts, async (item) => {
      const bytes = await picture(item)
      return { bytes, part: { x: 0, y: 0, width: 1, height: 1 } }
    })
  }
  doc.end()
  return finished
}
