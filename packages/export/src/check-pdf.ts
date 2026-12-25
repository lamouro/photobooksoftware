import {
  type BookSpec,
  exportedPage,
  hasCropMarks,
  type Matrix,
  multiply,
  pageLimits,
  pageStep,
} from '@photobook/core'
import type { CheckJob } from './messages.ts'
import { jpeg2000Color } from './jpeg2000.ts'
import { NotReadable, OpenPdf, type PdfPage } from './open-pdf.ts'
import { type Command, type Dictionary, readCommands, type Value } from './read-pdf.ts'
import { TooComplex } from './unpack.ts'

export type PdfPart = 'pages' | 'cover'
type Size = { width: number; height: number }
export type PdfColor = 'gray' | 'cmyk' | 'rgb' | 'spot'
export type PdfFinding =
  | { kind: 'notPdf' | 'locked' | 'tooComplex' | 'damaged' | 'fileSize' | 'extras' }
  | { kind: 'tooFew' | 'tooMany' | 'odd'; wanted: number }
  | { kind: 'notMeasured' }
  | { kind: 'size' | 'noBleed'; pages: number[]; found: Size; wanted: Size }
  | { kind: 'fonts'; pages: number[]; names: string[] }
  | { kind: 'unread' | 'color' | 'transparency'; pages: number[] }
  | { kind: 'resolution'; pages: number[]; density: number }
export type PdfReport = {
  pages: number
  sizes: (Size & { pages: number })[]
  bleed: number | null
  fonts: string[]
  colors: PdfColor[]
  density: number | null
  findings: PdfFinding[]
}

const tolerance = 0.72
const goodDensity = 200
const deepest = 12
const mostCommands = 20_000_000
const formCost = 200
const jpeg2000 = '/JPXDecode'
const linksAndForms = new Set(['Link', 'Widget'])

type Seen = {
  colors: Set<PdfColor>
  missing: Set<string>
  fonts: Set<string>
  density: number
  isTransparent: boolean
  isUnread: boolean
}

const near = (a: number, b: number) => Math.abs(a - b) <= tolerance
const fits = (a: Size, b: Size) => near(a.width, b.width) && near(a.height, b.height)
const keyOf = (value: Value | undefined) => (typeof value === 'string' ? value.slice(1) : '')
const without = (text: string) => text.replace(/^[A-Z]{6}\+/, '')

const shortNames: Record<string, string> = {
  G: 'DeviceGray',
  RGB: 'DeviceRGB',
  CMYK: 'DeviceCMYK',
  I: 'Indexed',
}
const simpleSpaces: Record<string, PdfColor> = {
  DeviceGray: 'gray',
  CalGray: 'gray',
  DeviceRGB: 'rgb',
  CalRGB: 'rgb',
  Lab: 'rgb',
  DeviceCMYK: 'cmyk',
  Separation: 'spot',
  DeviceN: 'spot',
}
const colorCommands: Record<string, PdfColor> = {
  g: 'gray',
  G: 'gray',
  rg: 'rgb',
  RG: 'rgb',
  k: 'cmyk',
  K: 'cmyk',
}

class Walker {
  readonly #pdf: OpenPdf
  #commands = 0

  constructor(pdf: OpenPdf) {
    this.#pdf = pdf
  }

  #colorOf(space: Value | undefined, named: Dictionary, depth = 0): PdfColor | null {
    const pdf = this.#pdf
    const [first, base] = [pdf.value(space)].flat()
    const name = keyOf(pdf.value(first))
    const known = simpleSpaces[shortNames[name] ?? name]
    if (known) return known
    if (depth > deepest) return null
    if (name === 'ICCBased') {
      const { N } = pdf.entries(base)
      return N === 1 ? 'gray' : N === 4 ? 'cmyk' : 'rgb'
    }
    if (name === 'Indexed' || name === 'I' || (name === 'Pattern' && base)) {
      return this.#colorOf(base, named, depth + 1)
    }
    return named[name] === undefined ? null : this.#colorOf(named[name], {}, depth + 1)
  }

  #note(seen: Seen, color: PdfColor | null): void {
    if (color) seen.colors.add(color)
  }

  #font(font: Dictionary, seen: Seen): void {
    const pdf = this.#pdf
    if (font.Subtype === '/Type3') return
    const [descendant] = pdf.list(font.DescendantFonts)
    const { FontDescriptor } = descendant ? pdf.entries(descendant) : font
    const { FontFile, FontFile2, FontFile3 } = pdf.entries(FontDescriptor)
    const name = without(keyOf(pdf.value(font.BaseFont))) || '?'
    seen.fonts.add(name)
    if (![FontFile, FontFile2, FontFile3].some((file) => Object.keys(pdf.entries(file)).length)) {
      seen.missing.add(name)
    }
  }

  #image(
    image: Dictionary,
    reference: Value | undefined,
    matrix: Matrix,
    named: Dictionary,
    seen: Seen,
  ): void {
    const pdf = this.#pdf
    if (image.SMask) seen.isTransparent = true
    if (pdf.value(image.ImageMask ?? image.IM) === true) return
    const space = image.ColorSpace ?? image.CS
    if (space === undefined && pdf.isPacked(reference, jpeg2000)) {
      const picture = pdf.stream(reference, jpeg2000)
      const color = picture && jpeg2000Color(picture)
      this.#note(seen, color)
      if (!color) seen.isUnread = true
      if (Number(pdf.value(image.SMaskInData))) seen.isTransparent = true
    } else this.#note(seen, this.#colorOf(space, named))
    const [a, b, c, d] = matrix
    const across = Number(pdf.value(image.Width ?? image.W)) / Math.hypot(a, b)
    const down = Number(pdf.value(image.Height ?? image.H)) / Math.hypot(c, d)
    const density = Math.min(across, down) * 72
    if (density > 0) seen.density = Math.min(seen.density, density)
  }

  #state(state: Dictionary, seen: Seen): void {
    const pdf = this.#pdf
    const [opacity, line] = [pdf.value(state.ca), pdf.value(state.CA)]
    const mode = keyOf([pdf.value(state.BM)].flat()[0]) || 'Normal'
    const isMasked = Object.keys(pdf.entries(state.SMask)).length > 0
    const isFaded = [opacity, line].some((value) => typeof value === 'number' && value < 1)
    if (isMasked || isFaded || !['Normal', 'Compatible'].includes(mode)) {
      seen.isTransparent = true
    }
  }

  #patterns(resources: Dictionary, start: Matrix, seen: Seen, depth: number): void {
    const pdf = this.#pdf
    for (const reference of Object.values(pdf.entries(resources.Pattern))) {
      const pattern = pdf.entries(reference)
      const { ColorSpace } = pdf.entries(pattern.Shading)
      this.#note(seen, this.#colorOf(ColorSpace, {}))
      if (pdf.value(pattern.PatternType) !== 1) continue
      const own = pdf.numbers(pattern.Matrix)
      const inside = own.length === 6 ? multiply(start, own as Matrix) : start
      const content = pdf.stream(reference)
      if (content) this.walk(content, pdf.entries(pattern.Resources), inside, seen, depth + 1)
      else seen.isUnread = true
    }
  }

  walk(content: Buffer, resources: Dictionary, start: Matrix, seen: Seen, depth = 0): void {
    if (depth > deepest) throw new TooComplex('The parts are nested too deeply')
    const pdf = this.#pdf
    const [fonts, objects, states, spaces, shadings] = [
      resources.Font,
      resources.XObject,
      resources.ExtGState,
      resources.ColorSpace,
      resources.Shading,
    ].map((each) => pdf.entries(each)) as [
      Dictionary,
      Dictionary,
      Dictionary,
      Dictionary,
      Dictionary,
    ]
    const saved: Matrix[] = []
    let matrix = start
    const answer = ({ command, values }: Command) => {
      const name = keyOf(values.at(-1))
      const color = colorCommands[command]
      if (color) seen.colors.add(color)
      else if (command === 'q') saved.push(matrix)
      else if (command === 'Q') matrix = saved.pop() ?? matrix
      else if (command === 'cm') matrix = multiply(matrix, values.map(Number) as Matrix)
      else if (command === 'cs' || command === 'CS') {
        this.#note(seen, this.#colorOf(values.at(-1), spaces))
      } else if (command === 'sh') {
        this.#note(seen, this.#colorOf(pdf.entries(shadings[name]).ColorSpace, spaces))
      } else if (command === 'gs') this.#state(pdf.entries(states[name]), seen)
      else if (command === 'Tf') this.#font(pdf.entries(fonts[keyOf(values[0])]), seen)
      else if (command === 'Do') {
        const object = pdf.entries(objects[name])
        if (object.Subtype === '/Image') {
          this.#image(object, objects[name], matrix, spaces, seen)
        }
        if (object.Subtype !== '/Form') return
        const form = pdf.stream(objects[name])
        if (!form) {
          seen.isUnread = true
          return
        }
        this.#commands += formCost
        const own = pdf.numbers(object.Matrix)
        const inside = own.length === 6 ? multiply(matrix, own as Matrix) : matrix
        const inner = object.Resources ? pdf.entries(object.Resources) : resources
        this.walk(form, inner, inside, seen, depth + 1)
      }
    }
    if (depth < deepest) this.#patterns(resources, start, seen, depth)
    let rest = content
    while (rest.length) {
      let after = rest.length
      for (const found of readCommands(rest)) {
        if (++this.#commands > mostCommands) throw new TooComplex('There is too much on the pages')
        if (found.command !== 'ID') {
          answer(found)
          continue
        }
        const pairs = found.values.flatMap((value, index, all) =>
          index % 2 ? [] : [[keyOf(value), all[index + 1] ?? null] as const],
        )
        this.#image(Object.fromEntries(pairs), undefined, matrix, spaces, seen)
        const text = rest.toString('latin1', found.end)
        const end = text.search(/\sEI(?=\s|$)/)
        after = end < 0 ? rest.length : found.end + end + 3
        break
      }
      rest = rest.subarray(after)
    }
  }
}

function sizeOf(pdf: OpenPdf, { dictionary, inherited }: PdfPage) {
  const box = (value: Value | undefined): Size & { x: number; y: number } => {
    const [a = 0, b = 0, c = 0, d = 0] = pdf.numbers(value)
    return { x: Math.min(a, c), y: Math.min(b, d), width: Math.abs(c - a), height: Math.abs(d - b) }
  }
  const unit = Number(pdf.value(dictionary.UserUnit)) || 1
  const isTurned = (Number(pdf.value(inherited.Rotate)) / 90) % 2 !== 0
  const shown = ({ width, height }: Size): Size =>
    isTurned
      ? { width: height * unit, height: width * unit }
      : { width: width * unit, height: height * unit }
  const media = box(inherited.MediaBox)
  const trim = dictionary.TrimBox ? box(dictionary.TrimBox) : null
  const bleed = dictionary.BleedBox ? box(dictionary.BleedBox) : media
  const pair = (from: number, to: number) => inOrder([from, to].map((edge) => edge * unit))
  const edges = trim && [
    pair(trim.x - bleed.x, bleed.x + bleed.width - trim.x - trim.width),
    pair(trim.y - bleed.y, bleed.y + bleed.height - trim.y - trim.height),
  ]
  return {
    media: shown(media),
    trim: trim && shown(trim),
    bleed: shown(bleed),
    edges: edges && (isTurned ? edges.toReversed() : edges).flat(),
    unit,
  }
}
type SheetSize = ReturnType<typeof sizeOf>
type Plan = { pages: number; size: Size; trim: Size | null; needs: number[] }

const inOrder = (edges: number[]) =>
  edges.map((edge) => Math.max(0, edge)).toSorted((a, b) => a - b)

function pagePlans(spec: BookSpec): { single: Plan; spread: Plan } {
  const { trim, profile } = spec
  const { width, height } = exportedPage(spec)
  const { top, bottom, inside } = profile.bleed
  const outside = width - trim.width - inside
  const upright = height - trim.height
  const above = upright * (top + bottom ? top / (top + bottom) : 0.5)
  const down = inOrder([above, upright - above])
  const across = 2 * trim.width
  return {
    single: {
      pages: 1,
      size: { width, height },
      trim,
      needs: [...inOrder([inside, outside]), ...down],
    },
    spread: {
      pages: 2,
      size: { width: across + 2 * outside, height },
      trim: { width: across, height: trim.height },
      needs: [...inOrder([outside, outside]), ...down],
    },
  }
}

function plansFor(spec: BookSpec, part: PdfPart, sheets: SheetSize[]): Plan[] {
  if (part === 'cover') {
    const size = spec.profile.exportedCover
    return size ? sheets.map(() => ({ pages: 1, size, trim: null, needs: [] })) : []
  }
  const { single, spread } = pagePlans(spec)
  return sheets.map(({ media, trim }, index) => {
    const isEnd = index === sheets.length - 1 && !fits(media, spread.size)
    const isMarkedSpread = trim && fits(trim, spread.trim!)
    const isSpread = index > 0 && (!isEnd || isMarkedSpread)
    return spec.profile.spreads && isSpread ? spread : single
  })
}

function wrongSize(
  { media, trim, bleed, edges }: SheetSize,
  { size, trim: wanted, needs }: Plan,
  canBeMarked: boolean,
): { kind: 'size' | 'noBleed'; found: Size } | null {
  const holds = ({ width, height }: Size) =>
    width + tolerance >= size.width && height + tolerance >= size.height
  const isTrimmed = trim && wanted && fits(trim, wanted)
  const isMarked =
    canBeMarked && trim && media.width > size.width && (wanted ? isTrimmed : holds(bleed))
  if (!fits(media, size) && !isMarked) {
    const isCut = wanted && !fits(size, wanted) && fits(media, wanted)
    return { kind: isCut ? 'noBleed' : 'size', found: media }
  }
  const own = isTrimmed && edges ? edges : needs
  const reached = needs.map((need, index) => Math.min(need, own[index] ?? 0))
  if (holds(bleed) && needs.every((need, index) => near(need, reached[index] ?? 0))) return null
  const [a = 0, b = 0, c = 0, d = 0] = reached
  const found = isTrimmed ? { width: trim.width + a + b, height: trim.height + c + d } : bleed
  return { kind: 'noBleed', found }
}

function bleedOf({ edges }: SheetSize, needs: number[] = []): number | null {
  if (!edges) return null
  const needed = edges.filter((_, index) => (needs[index] ?? Infinity) > tolerance)
  return needed.length ? Math.min(...needed) : Math.max(...edges)
}

function contentOf(pdf: OpenPdf, page: PdfPage): { content: Buffer; isUnread: boolean } {
  const { Contents = null } = page.dictionary
  const parts = Array.isArray(pdf.value(Contents)) ? pdf.list(Contents) : [Contents]
  const read = parts.filter((part) => part !== null).map((part) => pdf.stream(part))
  return {
    content: Buffer.concat(read.flatMap((part) => [part ?? Buffer.alloc(0), Buffer.from('\n')])),
    isUnread: read.includes(null),
  }
}

function grouped<Found>(
  found: { page: number; value: Found }[],
  same: (value: Found) => string,
): { pages: number[]; value: Found }[] {
  const groups = Map.groupBy(found, ({ value }) => same(value))
  return [...groups.values()].flatMap((all) => {
    const [first] = all
    return first ? [{ pages: all.map(({ page }) => page), value: first.value }] : []
  })
}

const rounded = ({ width, height }: Size): Size => ({
  width: Math.round(width * 100) / 100,
  height: Math.round(height * 100) / 100,
})
const written = ({ width, height }: Size) => `${width} ${height}`

function readPdf(pdf: OpenPdf, spec: BookSpec, part: PdfPart): PdfReport {
  const { profile } = spec
  const { pages: found, isWhole } = pdf.pages()
  if (!found.length) throw new NotReadable('The PDF has no pages')
  const walker = new Walker(pdf)
  const findings: PdfFinding[] = []
  const sheets = found.map((page) => sizeOf(pdf, page))
  const seen = found.map((page, index): Seen => {
    const { content, isUnread } = contentOf(pdf, page)
    const result: Seen = {
      colors: new Set(),
      missing: new Set(),
      fonts: new Set(),
      density: Infinity,
      isTransparent: false,
      isUnread,
    }
    const unit = sheets[index]?.unit ?? 1
    const start: Matrix = [unit, 0, 0, unit, 0, 0]
    walker.walk(content, pdf.entries(page.inherited.Resources), start, result)
    return result
  })
  const pagesWhere = (test: (page: Seen) => boolean) =>
    seen.flatMap((page, index) => (test(page) ? [index + 1] : []))

  if (!pdf.isComplete || !isWhole) findings.push({ kind: 'damaged' })
  const unreadPages = pagesWhere(({ isUnread }) => isUnread)
  if (unreadPages.length) findings.push({ kind: 'unread', pages: unreadPages })
  const limit = part === 'pages' ? profile.pageFileLimit : profile.coverFileLimit
  if (limit && pdf.size > limit) findings.push({ kind: 'fileSize' })

  const step = pageStep(spec)
  const plans = plansFor(spec, part, sheets)
  const { least, most } =
    part === 'pages' ? pageLimits(spec) : { least: 1, most: spec.size === 'magazine' ? 2 : 1 }
  const count = part === 'pages' ? plans.reduce((sum, { pages }) => sum + pages, 0) : found.length
  if (count < least) findings.push({ kind: 'tooFew', wanted: least })
  else if (count > most) findings.push({ kind: 'tooMany', wanted: most })
  else if (part === 'pages' && count % step) findings.push({ kind: 'odd', wanted: step })

  if (!plans.length) findings.push({ kind: 'notMeasured' })
  const wrong = plans.flatMap((plan, index) => {
    const sheet = sheets[index]
    const problem = sheet && wrongSize(sheet, plan, hasCropMarks(profile))
    if (!problem) return []
    const value = { ...problem, found: rounded(problem.found), wanted: rounded(plan.size) }
    return [{ page: index + 1, value }]
  })
  const alike = ({ found: own, wanted }: { found: Size; wanted: Size }) =>
    `${written(own)} ${written(wanted)}`
  for (const { pages, value } of grouped(wrong, alike)) findings.push({ ...value, pages })

  const names = [...new Set(seen.flatMap(({ missing }) => [...missing]))].toSorted()
  if (names.length) {
    findings.push({ kind: 'fonts', pages: pagesWhere(({ missing }) => missing.size > 0), names })
  }
  const density = Math.min(...seen.map((page) => page.density))
  if (density < goodDensity - 0.5) {
    const pages = pagesWhere((page) => page.density < goodDensity - 0.5)
    findings.push({ kind: 'resolution', pages, density: Math.round(density) })
  }
  const inScreenColors = pagesWhere(({ colors }) => colors.has('rgb'))
  if (profile.color === 'cmyk' && inScreenColors.length) {
    findings.push({ kind: 'color', pages: inScreenColors })
  }
  const transparent = pagesWhere(({ isTransparent }) => isTransparent)
  if (profile.color === 'cmyk' && transparent.length) {
    findings.push({ kind: 'transparency', pages: transparent })
  }
  const hasExtras = found.some(({ dictionary }) =>
    pdf
      .list(dictionary.Annots)
      .some((each) => linksAndForms.has(keyOf(pdf.value(pdf.entries(each).Subtype)))),
  )
  if (hasExtras || pdf.root.AcroForm) findings.push({ kind: 'extras' })

  const bleeds = sheets.flatMap((sheet, index) => bleedOf(sheet, plans[index]?.needs) ?? [])
  return {
    pages: found.length,
    sizes: grouped(
      sheets.map(({ media }, index) => ({ page: index + 1, value: rounded(media) })),
      written,
    ).map(({ pages, value }) => ({ ...value, pages: pages.length })),
    bleed: bleeds.length === sheets.length ? Math.min(...bleeds) : null,
    fonts: [...new Set(seen.flatMap(({ fonts }) => [...fonts]))].toSorted(),
    colors: [...new Set(seen.flatMap(({ colors }) => [...colors]))].toSorted(),
    density: Number.isFinite(density) ? Math.round(density) : null,
    findings,
  }
}

const unread = (kind: 'notPdf' | 'locked' | 'tooComplex'): PdfReport => ({
  pages: 0,
  sizes: [],
  bleed: null,
  fonts: [],
  colors: [],
  density: null,
  findings: [{ kind }],
})
export const tooComplex = unread('tooComplex')

export function checkPdf({ path, spec, part }: CheckJob): PdfReport {
  try {
    const pdf = new OpenPdf(path)
    return pdf.isLocked ? unread('locked') : readPdf(pdf, spec, part)
  } catch (error) {
    if (error instanceof TooComplex) return tooComplex
    if (error instanceof NotReadable) return unread('notPdf')
    throw error
  }
}
