import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bleedBox,
  type Book,
  type Box,
  identity,
  type Page,
  type Matrix,
  multiply,
  pageSheet,
  printedCoverSheet,
  shorten,
} from '@photobook/core'
import {
  describePage,
  type PageDrawing,
  type Path,
  type PhotoItem,
  type PrintedItem,
  overlap,
  printedItems,
  rectangle,
  shadowPicture,
  type ShadowItem,
  type TextItem,
} from '@photobook/render'
import { type FontFace, type Fonts, shifts, textSize } from '@photobook/text'
import sharp from 'sharp'
import { apply, bounds } from '@photobook/render'
import type { Ink } from './inks.ts'
import { cutOutline, type Outline, type Point } from './cut.ts'
import { colorsOf } from './leaves.ts'
import { type Picture, preparePicture } from './pictures.ts'
import { pagesIn } from './leaves.ts'
import type { PageRange } from './messages.ts'
import type { Output } from './raster.ts'
import { scriptData } from './script-data.ts'

type Placement = {
  link: string
  name: string
  center: Point
  width: number
  height: number
  angle: number
  opacity: number
}
type Built =
  | {
      kind: 'shape'
      outlines: Outline[]
      fill: Ink | null
      stroke: Ink | null
      strokeWidth: number
    }
  | ({ kind: 'photo'; mask: Outline } & Placement)
  | ({ kind: 'shadow' } & Placement)
  | ({ kind: 'text' } & BuiltText)
type BuiltText = {
  center: Point
  width: number
  height: number
  angle: number
  columns: number
  columnGap: number
  contents: string
  lines: string[]
  spans: Record<string, unknown>[]
  paragraphs: Record<string, unknown>[]
}
type BuiltPage = {
  name: string
  width: number
  height: number
  safeMargin: number
  items: (Built & { layer: 'Background' | 'Photos' | 'Text'; cut?: Outline })[]
}
type BuiltFile = { name: string; bleed: number; pages: BuiltPage[] }

export type IllustratorJob = {
  folder: string
  book: Book
  name: string
  script: string
  embedPhotos: boolean
  range: PageRange | null
  output: Output
  onPage: () => void
}

const scriptName = 'Build in Illustrator.jsx'
const pagesPerFile = 100
const shadowDensity = 2
const newline = /\r\n|[\n\v\f\r\u0085\u2028\u2029]/g
const paragraphEnd = '\r'
const lineBreak = '\u0003'
const emSpace = '\u2003'

const angleOf = ([a, b]: Matrix) => (Math.atan2(b, a) * 180) / Math.PI

function outlinesOf(path: Path, matrix: Matrix): Outline[] {
  const outlines: Outline[] = []
  const at = (x: number, y: number) => apply(matrix, x, y)
  for (const step of path) {
    const current = outlines.at(-1)
    const previous = current?.points.at(-1)
    if (step[0] === 'M') {
      const point = at(step[1], step[2])
      outlines.push({ points: [[...point, ...point, ...point]], closed: false })
    } else if (step[0] === 'L') {
      const point = at(step[1], step[2])
      current?.points.push([...point, ...point, ...point])
    } else if (step[0] === 'C' && previous) {
      previous.splice(4, 2, ...at(step[1], step[2]))
      const point = at(step[5], step[6])
      current?.points.push([...point, ...at(step[3], step[4]), ...point])
    } else if (current) {
      current.closed = true
      const [first] = current.points
      const isBack =
        first && previous && Math.hypot(first[0] - previous[0], first[1] - previous[1]) < 0.001
      if (isBack && current.points.length > 1) {
        first.splice(2, 2, previous[2], previous[3])
        current.points.pop()
      }
    }
  }
  return outlines
}

class Links {
  readonly #job: IllustratorJob
  readonly #known = new Map<string, string>()

  constructor(job: IllustratorJob) {
    this.#job = job
  }

  #next(name: string, extension: string): string {
    const words = name
      .replace(/\.[^.]*$/, '')
      .replaceAll(/[^\p{L}\p{N} _-]+/gu, ' ')
      .trim()
    const clean = shorten(words, 60).trim()
    const number = String(this.#known.size + 1).padStart(4, '0')
    return `photos/${[number, clean].filter(Boolean).join(' ')}.${extension}`
  }

  async shadow(item: ShadowItem): Promise<Placement> {
    const { x, y, width, height, columns, rows, alpha } = shadowPicture(item, shadowDensity)
    const link = this.#next('shadow', 'png')
    this.#known.set(link, link)
    const raw = { width: columns, height: rows, channels: 1 } as const
    const black = { width: columns, height: rows, channels: 3, background: '#000' } as const
    await sharp({ create: black })
      .joinChannel(Buffer.from(alpha), { raw })
      .png()
      .toFile(join(this.#job.folder, link))
    const center: Point = [x + width / 2, y + height / 2]
    return { link, name: 'Shadow', center, width, height, angle: 0, opacity: 1 }
  }

  async photo(item: PhotoItem): Promise<Placement> {
    const { book, output, folder } = this.#job
    const placed = multiply(item.matrix, item.picture)
    const [a, b, c, d] = placed
    const isFlipped = a * d - b * c < 0
    const upright = isFlipped ? multiply(placed, [-1, 0, 0, 1, 1, 0]) : placed
    const [width, height] = [Math.hypot(a, b), Math.hypot(c, d)]
    const { matrix, picture, look } = item
    const original = await output.original(item.photoId)
    const copy = await preparePicture(original, { matrix, picture, look })
    if (!copy) throw new Error('The photo has no size')
    const key = JSON.stringify([item.photoId, look, isFlipped, copy.width, copy.height])
    const name = book.photos[item.photoId]?.name ?? ''
    const link = this.#known.get(key) ?? this.#next(name, copy.alpha ? 'png' : 'jpg')
    if (!this.#known.has(key)) {
      await this.#write(copy, isFlipped, join(folder, link))
      this.#known.set(key, link)
    }
    const center = apply(placed, 0.5, 0.5)
    return { link, name, center, width, height, angle: angleOf(upright), opacity: item.opacity }
  }

  async #write({ image, alpha, width, height }: Picture, isFlipped: boolean, path: string) {
    if (alpha) {
      const raw = { width, height, channels: 1 } as const
      await image.joinChannel(Buffer.from(alpha), { raw }).flop(isFlipped).png().toFile(path)
      return
    }
    await this.#job.output.inks
      .attach(image.flop(isFlipped))
      .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
      .toFile(path)
  }
}

function textOf(item: TextItem, { inks, fonts }: Output): BuiltText | null {
  const { frame, paragraphs, lines, matrix } = item
  if (!paragraphs.some(({ spans }) => spans.some(({ text }) => text.trim()))) return null
  const pictures = item.problems
    .flatMap((problem) => (problem.kind === 'emoji' ? [problem.character] : []))
    .toSorted((a, b) => b.length - a.length)
  const spaced = (text: string) =>
    pictures.reduce((words, picture) => words.replaceAll(picture, emSpace), text)
  const spans: BuiltText['spans'] = []
  const blocks: BuiltText['paragraphs'] = []
  const shown = lines.filter(({ fits }) => fits)
  const lastShown = paragraphs.findLastIndex(({ spans: parts }) => parts.length)
  let contents = ''
  for (const [index, { look, marker, spans: parts }] of paragraphs.entries()) {
    const start = contents.length
    const opening = lines.find(({ paragraph }) => paragraph === index)
    const indent = marker ? (opening?.stops[0]?.x ?? 0) - (opening?.runs[0]?.x ?? 0) : 0
    const isLast = index === lastShown
    for (const [number, { text, look: letters }] of parts.entries()) {
      const from = contents.length
      const [face] = fonts.choices(letters)
      if (!face) throw new Error('There are no fonts to write with')
      if (marker && number === 0) contents += `${marker}\t`
      contents += spaced(text).replaceAll('\t', ' ').replaceAll(newline, lineBreak)
      if (number === parts.length - 1 && !isLast) contents += paragraphEnd
      if (contents.length === from) continue
      spans.push({
        start: from,
        end: contents.length,
        font: fonts.font(face).postscriptName ?? face.family,
        fontLabel: labelOf(face),
        size: textSize(letters),
        leading: letters.size * look.lineSpacing,
        tracking: letters.letterSpacing,
        shift: 0 - letters.size * shifts[letters.baseline],
        underline: letters.underline,
        color: inks.line(letters.color),
      })
    }
    if (contents.length === start) continue
    const { align, spaceBefore, spaceAfter, firstLineIndent } = look
    blocks.push({
      start,
      end: contents.length,
      align,
      spaceBefore,
      spaceAfter,
      indent,
      firstLineIndent: firstLineIndent - indent,
    })
  }
  const [firstLine] = lines
  const rise = Math.max(
    0,
    ...(firstLine?.runs ?? []).map(({ face, size }) => {
      const font = fonts.font(face)
      return (font.glyphForCodePoint('d'.codePointAt(0) ?? 0).bbox.maxY / font.unitsPerEm) * size
    }),
  )
  const top = firstLine ? firstLine.baseline - rise : frame.inset
  const width = Math.max(1, frame.width - 2 * frame.inset)
  const height = Math.max(1, frame.height - frame.inset - top)
  return {
    center: apply(matrix, frame.width / 2, top + height / 2),
    width,
    height,
    angle: angleOf(matrix),
    columns: frame.columns,
    columnGap: frame.columnGap,
    contents,
    lines: shown.map(({ paragraph, text }, index) => {
      const isFirst = shown[index - 1]?.paragraph !== paragraph
      return `${isFirst ? (paragraphs[paragraph]?.marker ?? '') : ''}${spaced(text)}`
    }),
    spans,
    paragraphs: blocks,
  }
}

function cutAt(box: Box, area: Box): { cut?: Outline } | null {
  if (!overlap(box, area)) return null
  const reach = Math.max(
    area.x - box.x,
    area.y - box.y,
    box.x + box.width - area.x - area.width,
    box.y + box.height - area.y - area.height,
  )
  const [cut] = reach > 0.01 ? outlinesOf(rectangle(area), identity) : []
  return cut ? { cut } : {}
}

async function buildItem(
  item: PrintedItem,
  area: Box,
  output: Output,
  links: Links,
): Promise<BuiltPage['items']> {
  const layer = item.objectId === null ? 'Background' : 'Photos'
  switch (item.kind) {
    case 'text': {
      const { width, height } = item.frame
      const cut = cutAt(bounds(rectangle({ x: 0, y: 0, width, height }), item.matrix), area)
      const text = cut && textOf(item, output)
      return text ? [{ kind: 'text', layer: 'Text', ...cut, ...text }] : []
    }
    case 'shadow': {
      const placed = await links.shadow(item)
      const { center, width, height } = placed
      const box = { x: center[0] - width / 2, y: center[1] - height / 2, width, height }
      const cut = cutAt(box, area)
      return cut ? [{ kind: 'shadow', layer, ...cut, ...placed }] : []
    }
    case 'photo': {
      const [frame] = outlinesOf(item.clip, item.matrix)
      const mask = frame && cutOutline(frame, area)
      return mask ? [{ kind: 'photo', layer, mask, ...(await links.photo(item)) }] : []
    }
    default: {
      const { path, matrix, fill, stroke } = item
      const { x, y, width, height } = bounds(path, matrix)
      const line = stroke?.width ?? 0
      const outer = { x: x - line, y: y - line, width: width + 2 * line, height: height + 2 * line }
      const cut = cutAt(outer, area)
      if (!cut) return []
      return [
        {
          kind: 'shape',
          layer: item.inText ? 'Text' : layer,
          ...cut,
          outlines: outlinesOf(path, matrix),
          fill: fill && output.inks.area(fill, bounds(path, matrix)),
          stroke: stroke && output.inks.line(stroke.color),
          strokeWidth: line,
        },
      ]
    }
  }
}

async function buildPage(
  drawing: PageDrawing,
  name: string,
  safeMargin: number,
  output: Output,
  links: Links,
): Promise<BuiltPage> {
  await output.inks.learn(colorsOf([drawing]))
  const items: BuiltPage['items'] = []
  const area = bleedBox(drawing)
  for (const item of printedItems(drawing)) {
    items.push(...(await buildItem(item, area, output, links)))
  }
  return { name, ...drawing.trim, safeMargin, items }
}

export async function writeIllustratorPackage(job: IllustratorJob): Promise<void> {
  const { folder, book, name, script, embedPhotos, range, output, onPage } = job
  const pages = pagesIn(book, range)
  const { fonts, inks } = output
  mkdirSync(join(folder, 'photos'))
  const links = new Links(job)
  const { profile, cover } = book.spec
  const files: BuiltFile[] = []
  const isSplit = pages.length > pagesPerFile
  const bleed = Math.max(...Object.values(profile.bleed))
  const add = async (page: Page, index: number) => {
    const part = Math.floor(index / pagesPerFile)
    files[part] ??= { name: isSplit ? `${name} ${part + 1}` : name, bleed, pages: [] }
    const drawing = describePage(book, page, fonts, pageSheet(book, page))
    const label = `Page ${book.pages.indexOf(page) + 1}`
    files[part].pages.push(await buildPage(drawing, label, profile.safeMargin, output, links))
    onPage()
  }
  for (const [index, page] of pages.entries()) await add(page, index)
  const sheet = range ? null : printedCoverSheet(book)
  if (sheet) {
    const drawing = describePage(book, book.cover, fonts, sheet)
    const margin = cover === 'hardcover' ? profile.hardcoverSafeMargin : profile.safeMargin
    const page = await buildPage(drawing, 'Cover', margin, output, links)
    files.push({ name: `${name} cover`, bleed: sheet.bleed.top, pages: [page] })
    onPage()
  }
  const data = scriptData({ embed: embedPhotos, isCmyk: inks.channels === 4, files })
  writeFileSync(join(folder, scriptName), `${script}\nbuildBook(${data})\n`)
  writeFileSync(join(folder, 'fonts.txt'), fontList(files, fonts))
  writeFileSync(join(folder, 'HOW TO OPEN.txt'), howToOpen(Boolean(sheet), embedPhotos))
}

const labelOf = ({ family, weight, italic }: FontFace) =>
  `${family} ${weight}${italic ? ' italic' : ''}`

function fontList(files: BuiltFile[], fonts: Fonts): string {
  const used = new Set(
    files
      .flatMap(({ pages }) => pages.flatMap(({ items }) => items))
      .flatMap((item) =>
        item.kind === 'text' ? item.spans.map(({ fontLabel }) => fontLabel) : [],
      ),
  )
  const lines = fonts.faces
    .filter((face) => used.has(labelOf(face)))
    .map((face) => `${labelOf(face)} (${fonts.font(face).postscriptName})`)
  const heading = lines.length
    ? 'Install these free fonts from fonts.google.com before you run the script:'
    : 'This book uses no fonts.'
  return [heading, '', ...lines, ''].join('\r\n')
}

const howToOpen = (hasCover: boolean, embedPhotos: boolean): string =>
  [
    'HOW TO OPEN THIS BOOK IN ILLUSTRATOR',
    '',
    'For an exact look:',
    `Open book.pdf${hasCover ? ' or cover.pdf' : ''} in Illustrator and choose the pages.`,
    'Long text may split into separate lines.',
    '',
    'For real text boxes, layers and photos you can crop again (Illustrator 2020 or newer):',
    '1. Install the fonts named in fonts.txt.',
    '2. In Illustrator, choose File, Scripts, Other Script.',
    `3. Pick ${scriptName} in this folder and wait for the report.`,
    '',
    embedPhotos
      ? 'The photos are stored inside the Illustrator files. The script needs the photos folder.'
      : 'Keep the photos folder beside the Illustrator files, because they link to it.',
    '',
  ].join('\r\n')
