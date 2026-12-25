import { closeSync, openSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { type Book, type Color, move, multiply, type TextStyle } from '@photobook/core'
import { type PhotoItem, printedItems, type TextItem } from '@photobook/render'
import { type Fonts, layoutText } from '@photobook/text'
import Pdf from 'pdfkit'
import sharp from 'sharp'
import type { Leaf, Leaves } from './leaves.ts'
import type { Task } from './messages.ts'
import { type Document, drawProof, drawText } from './pdf.ts'
import { preparePicture } from './pictures.ts'
import { blankRaster, drawItems, type Output } from './raster.ts'

const shareDensity = 150
const shareQuality = 82
const watermarkStrength = 0.35
const gray: Color = { space: 'rgb', r: 128, g: 128, b: 128 }

const watermarkStyle: TextStyle = {
  id: 'watermark',
  name: '',
  text: {
    family: 'Lato',
    weight: 700,
    italic: false,
    size: 48,
    color: gray,
    underline: false,
    capitals: false,
    baseline: 'normal',
    letterSpacing: 0,
  },
  paragraph: {
    align: 'center',
    lineSpacing: 1.2,
    spaceBefore: 0,
    spaceAfter: 0,
    firstLineIndent: 0,
    list: 'none',
  },
}

export const stylesFor = ({ styles }: Book, task: Task): Book['styles'] =>
  task.kind === 'share' && task.watermark
    ? { ...styles, [watermarkStyle.id]: watermarkStyle }
    : styles

const styleOf = (size: number) => ({
  watermark: { ...watermarkStyle, text: { ...watermarkStyle.text, size } },
})

function watermarkItem(text: string, { width, height }: Leaf, fonts: Fonts): TextItem {
  const across = Math.hypot(width, height)
  const story = { id: '', paragraphs: [{ styleId: 'watermark', runs: [{ text }] }] }
  const frame = {
    width: across * 0.8,
    height: across,
    inset: 0,
    columns: 1,
    columnGap: 0,
    verticalAlign: 'middle' as const,
  }
  const usual = across / 12
  const sizes = [usual, usual * 0.75, usual * 0.5, usual * 0.35, usual * 0.25]
  const layouts = sizes.map((size) => layoutText(story, styleOf(size), frame, fonts))
  const layout = layouts.find(({ lines }) => lines.length === 1) ?? layouts.at(-1)
  if (!layout) throw new Error('The watermark cannot be placed')
  const turn = Math.atan2(height, width)
  const [cos, sin] = [Math.cos(turn), -Math.sin(turn)]
  const turned = multiply(move(width / 2, height / 2), [cos, sin, -sin, cos, 0, 0])
  const matrix = multiply(turned, move(-frame.width / 2, -frame.height / 2))
  return { kind: 'text', objectId: null, matrix, frame, ...layout }
}

type ShareJob = {
  path: string
  leaves: Leaves
  title: string
  author: string
  watermark: string
  output: Output
  onLeaf: () => void
}

export async function writeSharedPdf(job: ShareJob): Promise<void> {
  const { path, leaves, title, author, watermark, output, onLeaf } = job
  const { fonts, inks, original } = output
  const file = openSync(path, 'w')
  try {
    const doc = new Pdf({
      autoFirstPage: false,
      font: '',
      info: { Title: title, Author: author },
    }) as Document
    let failure: unknown
    doc.on('data', (chunk: Uint8Array) => {
      if (failure) return
      try {
        for (let at = 0; at < chunk.length;) at += writeSync(file, chunk, at)
      } catch (error) {
        failure = error
      }
    })
    const ended = new Promise((done) => doc.on('end', done))
    const picture = async (item: PhotoItem) => {
      const found = await preparePicture(await original(item.photoId), item, shareDensity)
      if (!found) return null
      const { part, width, height, image, alpha } = found
      const shown = inks.apply(image)
      const raw = { width, height, channels: 1 } as const
      const bytes = alpha
        ? await shown.joinChannel(Buffer.from(alpha), { raw }).png().toBuffer()
        : await shown.jpeg({ quality: shareQuality, mozjpeg: true }).toBuffer()
      return { part, bytes }
    }
    for (let index = 0; index < leaves.count; index++) {
      const leaf = leaves.at(index)
      doc.addPage({ size: [leaf.width, leaf.height], margin: 0 })
      for (const { drawing, area, x, y } of leaf.parts) {
        doc.save().translate(x, y)
        doc.rect(area.x, area.y, area.width, area.height).clip()
        await drawProof(doc, drawing, fonts, picture)
        doc.restore()
      }
      if (watermark) {
        const item = watermarkItem(watermark, leaf, fonts)
        doc.save().transform(...item.matrix)
        drawText(doc, item, fonts, () => {
          doc.fillColor('#808080').fillOpacity(watermarkStrength)
        })
        doc.restore()
      }
      if (failure) throw failure
      onLeaf()
    }
    doc.end()
    await ended
    if (failure) throw failure
  } finally {
    closeSync(file)
  }
}

type PictureJob = {
  folder: string
  leaves: Leaves
  names: string[]
  format: 'jpg' | 'png'
  density: number
  output: Output
  onLeaf: () => void
}

export async function writePictures(job: PictureJob): Promise<string[]> {
  const { folder, leaves, names, format, density, output, onLeaf } = job
  const { inks } = output
  const scale = density / 72
  const files: string[] = []
  for (let index = 0; index < leaves.count; index++) {
    const leaf = leaves.at(index)
    const layers = []
    for (const { drawing, area, x, y } of leaf.parts) {
      const raster = blankRaster(area, density, 3)
      await drawItems(raster, area, printedItems(drawing), output)
      const { width, height, data } = raster
      layers.push({
        input: Buffer.from(data.buffer, data.byteOffset, data.length),
        raw: { width, height, channels: 3 as const },
        left: Math.round((x + area.x) * scale),
        top: Math.round((y + area.y) * scale),
      })
    }
    const last = layers.at(-1)
    if (!last) continue
    const size = {
      width: last.left + last.raw.width,
      height: Math.max(...layers.map(({ raw }) => raw.height)),
    }
    const sheet = sharp({
      create: { ...size, channels: 3, background: '#fff' },
      limitInputPixels: false,
    })
      .composite(layers)
      .withMetadata({ density })
    const file = `${names[index] ?? `Page ${index + 1}`}.${format}`
    await inks
      .attach(sheet)
      .toFormat(format === 'jpg' ? 'jpeg' : 'png', format === 'jpg' ? { quality: 92 } : {})
      .toFile(join(folder, file))
    files.push(file)
    onLeaf()
  }
  return files
}
