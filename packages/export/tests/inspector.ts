import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  type PDFObject,
  type PDFPage,
  PDFRawStream,
  PDFString,
} from 'pdf-lib'
import sharp from 'sharp'

type Shown = { fill: string; font: string; size: number }
export type Image = {
  space: string
  width: number
  height: number
  across: number
  down: number
  bytes: Buffer
}
export type PageReport = {
  media: number[]
  trim: number[]
  bleed: number[]
  text: Shown[]
  fills: string[]
  strokes: string[]
  images: Image[]
  operators: Set<string>
}
export type Report = {
  header: string
  pages: PageReport[]
  fonts: { name: string; embedded: boolean }[]
  intent: { kind: string; condition: string; profile: Buffer }
  info: Record<string, string>
  suspicious: string[]
}

const banned = [
  'SMask',
  'Mask',
  'CA',
  'ca',
  'BM',
  'Annots',
  'AcroForm',
  'Encrypt',
  'JavaScript',
  'URI',
  'DeviceN',
  'Metadata',
]

type Matrix = [number, number, number, number, number, number]
const multiply = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f,
]

const numbers = (value: PDFObject | undefined) =>
  value instanceof PDFArray
    ? value.asArray().map((part) => (part instanceof PDFNumber ? part.asNumber() : Number.NaN))
    : []

function readPage(page: PDFPage): PageReport {
  const { node } = page
  const resources = node.Resources()
  const pictures = resources?.lookup(PDFName.of('XObject'))
  const contents = node.lookup(PDFName.of('Contents'))
  if (!(contents instanceof PDFRawStream)) throw new Error('No page content')
  const report: PageReport = {
    media: numbers(node.lookup(PDFName.of('MediaBox'))),
    trim: numbers(node.lookup(PDFName.of('TrimBox'))),
    bleed: numbers(node.lookup(PDFName.of('BleedBox'))),
    text: [],
    fills: [],
    strokes: [],
    images: [],
    operators: new Set(),
  }
  type State = { matrix: Matrix; fill: string; stroke: string }
  let state: State = { matrix: [1, 0, 0, 1, 0, 0], fill: '', stroke: '' }
  let font = ''
  let size = 0
  const saved: State[] = []
  const lines = Buffer.from(decodePDFRawStream(contents).decode()).toString('latin1').split('\n')
  for (const line of lines) {
    const words = line.trim().split(/\s+/)
    const operator = words.at(-1) ?? ''
    report.operators.add(operator)
    if (operator === 'q') saved.push(state)
    else if (operator === 'Q') state = saved.pop() ?? state
    else if (operator === 'cm') {
      state = { ...state, matrix: multiply(state.matrix, words.slice(0, 6).map(Number) as Matrix) }
    } else if (/^(k|g|sc)$/.test(operator)) state = { ...state, fill: line.trim() }
    else if (/^(K|G|SC)$/.test(operator)) state = { ...state, stroke: line.trim() }
    else if (operator === 'Tf') [font, size] = [words.at(-3) ?? '', Number(words.at(-2))]
    else if (operator === 'Tj') report.text.push({ fill: state.fill, font, size })
    else if (operator === 'f') report.fills.push(state.fill)
    else if (operator === 'S') report.strokes.push(state.stroke)
    else if (operator === 'Do' && pictures instanceof PDFDict) {
      const image = pictures.lookup(PDFName.of(words[0]?.slice(1) ?? ''))
      if (!(image instanceof PDFRawStream)) throw new Error('A picture is missing')
      const { dict, contents: bytes } = image
      const [a, b, c, d] = state.matrix
      const count = (key: string) => Number(dict.lookup(PDFName.of(key))?.toString())
      report.images.push({
        space: String(dict.lookup(PDFName.of('ColorSpace'))),
        width: count('Width'),
        height: count('Height'),
        across: Math.hypot(a, b),
        down: Math.hypot(c, d),
        bytes: Buffer.from(bytes),
      })
    }
  }
  return report
}

const plain = (value: PDFObject | undefined) =>
  value instanceof PDFString ? value.decodeText() : String(value)

export async function inspect(path: string): Promise<Report> {
  const bytes = readFileSync(path)
  const document = await PDFDocument.load(bytes, { updateMetadata: false })
  const { context, catalog } = document
  const fonts: Report['fonts'] = []
  const suspicious = new Set<string>()
  for (const [, object] of context.enumerateIndirectObjects()) {
    const dictionary = object instanceof PDFRawStream ? object.dict : object
    if (!(dictionary instanceof PDFDict)) continue
    const has = (key: string) => dictionary.has(PDFName.of(key))
    for (const key of banned.filter(has)) suspicious.add(key)
    if (String(dictionary.get(PDFName.of('Type'))) === '/FontDescriptor') {
      const name = String(dictionary.get(PDFName.of('FontName')))
      fonts.push({ name, embedded: has('FontFile2') || has('FontFile3') })
    }
  }
  const intents = catalog.lookup(PDFName.of('OutputIntents'), PDFArray)
  const intent = intents.lookup(0, PDFDict)
  const profile = intent.lookup(PDFName.of('DestOutputProfile'))
  if (!(profile instanceof PDFRawStream)) throw new Error('No output profile')
  const info = context.lookup(context.trailerInfo.Info, PDFDict)
  return {
    header: bytes.toString('latin1', 0, 8),
    pages: document.getPages().map(readPage),
    fonts,
    intent: {
      kind: String(intent.get(PDFName.of('S'))),
      condition: plain(intent.lookup(PDFName.of('OutputConditionIdentifier'))),
      profile: Buffer.from(decodePDFRawStream(profile).decode()),
    },
    info: Object.fromEntries(info.keys().map((key) => [key.decodeText(), plain(info.lookup(key))])),
    suspicious: [...suspicious],
  }
}

export async function inksIn({ bytes }: Image): Promise<{ data: Buffer; channels: number }> {
  const { data, info } = await sharp(bytes)
    .pipelineColourspace('cmyk')
    .toColourspace('cmyk')
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, channels: info.channels }
}

export function poppler(tool: string, ...args: string[]): string | null {
  const about = spawnSync(tool, ['-v'], { encoding: 'utf8' })
  if (!/poppler/i.test(`${about.stdout}${about.stderr}`)) return null
  const { status, stdout, stderr } = spawnSync(tool, args, { encoding: 'utf8' })
  if (status || /error/i.test(stderr)) throw new Error(`${tool} failed: ${stderr}`)
  return stdout
}
