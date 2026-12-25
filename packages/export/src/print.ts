import { closeSync, fsyncSync, openSync, readFileSync, writeSync } from 'node:fs'
import type { Box } from '@photobook/core'
import { type PhotoItem, type PrintedItem, printedItems, type ShapeItem } from '@photobook/render'
import Pdf from 'pdfkit'
import sharp from 'sharp'
import { bounds, overlap } from '@photobook/render'
import type { Ink } from './inks.ts'
import { colorsOf, type Leaf, type Leaves, type Part } from './leaves.ts'
import { type Document, drawText, type Reference, trace } from './pdf.ts'
import { preparePicture, printDensity } from './pictures.ts'
import { blankRaster, drawItems, itemBounds, type Output } from './raster.ts'

type PrintProfiles = {
  cmyk: { path: string; name: string; condition: string; registry: string | null }
  rgb: string
}
export type PrintJob = {
  path: string
  leaves: Leaves
  title: string
  author: string
  limit: number
  profiles: PrintProfiles
  output: Output
  onLeaf: () => void
  onRetry: () => void
}
type Encoded = { width: number; height: number; data: Buffer }
type PrintDocument = Document & { _root: { data: Record<string, unknown> } }
type Work = {
  doc: PrintDocument
  output: Output
  quality: number
  colors: Reference | null
}

const qualities = [92, 89, 86, 83, 80]
const pixel = 72 / printDensity

class TooLarge extends Error {}

class Name {
  readonly #text: string

  constructor(text: string) {
    this.#text = text
  }

  get [Symbol.toStringTag](): string {
    return 'Name'
  }

  toString(): string {
    return `/${this.#text}`
  }
}

const short = (value: number) => Number(value.toFixed(4))

function colorCommand(ink: Ink, stroke: boolean): string {
  const command = { 1: 'g', 3: 'sc', 4: 'k' }[ink.length] ?? ''
  const cased = (text: string) => (stroke ? text.toUpperCase() : text)
  const values = ink.map(short).join(' ')
  return `${ink.length === 3 ? `/Colors ${cased('cs')} ` : ''}${values} ${cased(command)}`
}

function placeImage({ doc, colors }: Work, { width, height, data }: Encoded, part: Box): void {
  const { xobjects } = doc.page
  const name = `Picture${Object.keys(xobjects).length + 1}`
  const image = doc.ref({
    Type: 'XObject',
    Subtype: 'Image',
    Width: width,
    Height: height,
    BitsPerComponent: 8,
    Filter: 'DCTDecode',
    ...(colors
      ? { ColorSpace: ['ICCBased', colors] }
      : { ColorSpace: 'DeviceCMYK', Decode: [1, 0, 1, 0, 1, 0, 1, 0] }),
  })
  image.end(data)
  xobjects[name] = image
  doc.transform(part.width, 0, 0, -part.height, part.x, part.y + part.height)
  doc.addContent(`/${name} Do`)
}

async function flatten(work: Work, items: PrintedItem[], { area }: Part): Promise<void> {
  const { output, quality } = work
  const last = items.at(-1)
  const seen = last && overlap(itemBounds(last), area)
  if (!seen) return
  const x = area.x + Math.floor((seen.x - area.x) / pixel) * pixel
  const y = area.y + Math.floor((seen.y - area.y) / pixel) * pixel
  const columns = Math.ceil((seen.x + seen.width - x) / pixel)
  const rows = Math.ceil((seen.y + seen.height - y) / pixel)
  const region = { x, y, width: columns * pixel, height: rows * pixel }
  const raster = blankRaster(region, printDensity, output.inks.channels)
  await drawItems(raster, region, items, output)
  const { width, height, channels, data: pixels } = raster
  const plane = (channel: number) => {
    const part = Buffer.alloc(width * height)
    for (let index = 0; index < part.length; index++) {
      part[index] = pixels[index * channels + channel] ?? 0
    }
    return part
  }
  const raw = { width, height, channels: 1 } as const
  const [first = Buffer.alloc(0), ...rest] = Array.from({ length: channels }, (_, channel) =>
    plane(channel),
  )
  const data = await sharp(first, { raw })
    .joinChannel(rest, { raw })
    .toColourspace(channels === 4 ? 'cmyk' : 'srgb')
    .jpeg({ quality, chromaSubsampling: '4:4:4' })
    .toBuffer()
  placeImage(work, { width, height, data }, region)
}

async function drawPhoto(work: Work, item: PhotoItem): Promise<boolean> {
  const { doc, output, quality } = work
  if (item.opacity < 1) return false
  const picture = await preparePicture(await output.original(item.photoId), item)
  if (!picture) return true
  const { part, width, height, image, alpha } = picture
  if (alpha) return false
  const data = await output.inks
    .apply(image)
    .jpeg({ quality, chromaSubsampling: '4:4:4' })
    .toBuffer()
  doc.transform(...item.matrix)
  trace(doc, item.clip)
  doc.clip().transform(...item.picture)
  placeImage(work, { width, height, data }, part)
  return true
}

function drawShape({ doc, output: { inks } }: Work, item: ShapeItem): void {
  const { path, matrix, fill, stroke } = item
  doc.transform(...matrix)
  if (fill) {
    doc.addContent(colorCommand(inks.area(fill, bounds(path, matrix)), false))
    trace(doc, path)
    doc.fill()
  }
  if (stroke) {
    doc.addContent(colorCommand(inks.line(stroke.color), true))
    doc.lineWidth(stroke.width)
    trace(doc, path)
    doc.stroke()
  }
}

async function drawPart(work: Work, part: Part): Promise<void> {
  const { doc, output } = work
  const { x, y, width, height } = part.area
  doc.save().translate(part.x, part.y)
  doc.rect(x, y, width, height).clip()
  const items = printedItems(part.drawing)
  for (const [index, item] of items.entries()) {
    if (!overlap(itemBounds(item), part.area)) continue
    doc.save()
    if (item.kind === 'shape') drawShape(work, item)
    else if (item.kind === 'text') {
      doc.transform(...item.matrix)
      drawText(doc, item, output.fonts, (color) =>
        doc.addContent(colorCommand(output.inks.line(color), false)),
      )
    } else if (item.kind === 'shadow' || !(await drawPhoto(work, item))) {
      await flatten(work, items.slice(0, index + 1), part)
    }
    doc.restore()
  }
  doc.restore()
}

function drawMarks({ doc, colors }: Work, { trim, bleed }: Leaf): void {
  const [length, gap] = [18, 4.5]
  doc.addContent(colorCommand(colors ? [0] : [0, 0, 0, 1], true)).lineWidth(0.25)
  for (const x of [trim.x, trim.x + trim.width]) {
    doc.moveTo(x, bleed.y - gap).lineTo(x, bleed.y - gap - length)
    const below = bleed.y + bleed.height + gap
    doc.moveTo(x, below).lineTo(x, below + length)
  }
  for (const y of [trim.y, trim.y + trim.height]) {
    doc.moveTo(bleed.x - gap, y).lineTo(bleed.x - gap - length, y)
    const beside = bleed.x + bleed.width + gap
    doc.moveTo(beside, y).lineTo(beside + length, y)
  }
  doc.stroke()
}

function startDocument({ title, author, profiles }: PrintJob, output: Output) {
  const doc = new Pdf({
    autoFirstPage: false,
    pdfVersion: '1.3',
    font: '',
    info: { Title: title, Author: author, ModDate: new Date() },
  }) as PrintDocument
  Object.assign(doc.info, { Trapped: new Name('False'), GTS_PDFXVersion: 'PDF/X-3:2002' })
  const profile = (path: string, channels: number) => {
    const reference = doc.ref({ N: channels })
    reference.end(readFileSync(path))
    return reference
  }
  const { cmyk } = profiles
  const intent: Reference = doc.ref({
    Type: 'OutputIntent',
    S: 'GTS_PDFX',
    OutputConditionIdentifier: new String(cmyk.condition),
    Info: new String(cmyk.name),
    ...(cmyk.registry ? { RegistryName: new String(cmyk.registry) } : {}),
    DestOutputProfile: profile(cmyk.path, 4),
  })
  intent.end()
  doc._root.data.OutputIntents = [intent]
  return { doc, colors: output.inks.channels === 3 ? profile(profiles.rgb, 3) : null }
}

async function write(job: PrintJob, quality: number): Promise<void> {
  const { path, leaves, limit, output, onLeaf } = job
  const file = openSync(path, 'w')
  try {
    const { doc, colors } = startDocument(job, output)
    let size = 0
    let failure: unknown
    doc.on('data', (chunk: Uint8Array) => {
      size += chunk.length
      if (failure || (limit && size > limit)) return
      try {
        for (let at = 0; at < chunk.length;) at += writeSync(file, chunk, at)
      } catch (error) {
        failure = error
      }
    })
    const ended = new Promise((done) => doc.on('end', done))
    const stopEarly = () => {
      if (failure) throw failure
      if (limit && size > limit) throw new TooLarge()
    }
    const work = { doc, output, quality, colors }
    for (let index = 0; index < leaves.count; index++) {
      const leaf = leaves.at(index)
      await output.inks.learn(colorsOf(leaf.parts.map(({ drawing }) => drawing)))
      doc.addPage({ size: [leaf.width, leaf.height], margin: 0 })
      const box = ({ x, y, width, height }: Box) =>
        [x, leaf.height - y - height, x + width, leaf.height - y].map(short)
      Object.assign(doc.page.dictionary.data, {
        TrimBox: box(leaf.trim),
        BleedBox: box(leaf.bleed),
      })
      for (const part of leaf.parts) await drawPart(work, part)
      if (leaf.marks) drawMarks(work, leaf)
      if (colors) doc.page.colorSpaces.Colors = ['ICCBased', colors]
      stopEarly()
      onLeaf()
    }
    doc.end()
    await ended
    stopEarly()
    fsyncSync(file)
  } finally {
    closeSync(file)
  }
}

export async function writePrintPdf(job: PrintJob): Promise<number | null> {
  for (const quality of qualities) {
    try {
      await write(job, quality)
      return quality
    } catch (error) {
      if (!(error instanceof TooLarge)) throw error
      job.onRetry()
    }
  }
  return null
}
