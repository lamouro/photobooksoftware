import { type Box, move, multiply } from '@photobook/core'
import { printedItems } from '@photobook/render'
import { colorsOf, type Leaf, type Leaves } from './leaves.ts'
import { blankRaster, drawItems, type Output, type Raster } from './raster.ts'
import { type Dictionary, PdfFile } from './read-pdf.ts'
import { type Findings, type PdfProblem, Replay } from './replay.ts'

export type InspectionProblem = {
  page: number | null
  kind: PdfProblem | 'file' | 'pages' | 'size' | 'profile' | 'picture'
}
export type Inspection = { problems: InspectionProblem[]; lowestDensity: number | null }

const density = 36
const blockSize = 8
const mostDifferent = 16
const sizeTolerance = 0.72

function looksSame(a: Raster, b: Raster, area: Box): boolean {
  const { width, channels } = a
  const [columns, height] = [area.width, area.height].map((size) =>
    Math.floor((size * density) / 72 + 1e-6),
  ) as [number, number]
  for (let top = 0; top < height; top += blockSize) {
    for (let left = 0; left < columns; left += blockSize) {
      for (let channel = 0; channel < channels; channel++) {
        let sum = 0
        for (let y = top; y < top + blockSize && y < height; y++) {
          for (let x = left; x < left + blockSize && x < columns; x++) {
            const at = (y * width + x) * channels + channel
            sum += (a.data[at] ?? 0) - (b.data[at] ?? 0)
          }
        }
        if (Math.abs(sum) > mostDifferent * blockSize * blockSize) return false
      }
    }
  }
  return true
}

function hasRightBoxes(file: PdfFile, page: Dictionary, leaf: Leaf): boolean {
  const matches = (name: string, { x, y, width, height }: Box) => {
    const wanted = [x, leaf.height - y - height, x + width, leaf.height - y]
    const found = file.list(page[name]).map(Number)
    return wanted.every((value, index) => Math.abs(value - (found[index] ?? NaN)) < sizeTolerance)
  }
  const media = { x: 0, y: 0, width: leaf.width, height: leaf.height }
  return (
    matches('MediaBox', media) && matches('TrimBox', leaf.trim) && matches('BleedBox', leaf.bleed)
  )
}

function fileProblems(file: PdfFile, count: number): InspectionProblem['kind'][] {
  const root = file.entries(file.trailer.Root)
  const [intent] = file.list(root.OutputIntents)
  const { S, DestOutputProfile } = file.entries(intent)
  const info = file.entries(file.trailer.Info)
  const format = file.value(info.GTS_PDFXVersion)
  const isMarked =
    format && typeof format === 'object' && 'text' in format && format.text === 'PDF/X-3:2002'
  const hasProfile =
    S === '/GTS_PDFX' && file.stream(DestOutputProfile).toString('latin1', 12, 20) === 'prtrCMYK'
  const isPlain = file.header === '%PDF-1.3' && !file.trailer.Encrypt && !root.AcroForm
  return [
    ...(isMarked && isPlain ? [] : (['file'] as const)),
    ...(hasProfile ? [] : (['profile'] as const)),
    ...(file.list(file.entries(root.Pages).Kids).length === count ? [] : (['pages'] as const)),
  ]
}

async function inspectLeaf(
  file: PdfFile,
  replay: Replay,
  page: Dictionary,
  leaf: Leaf,
  outputs: [Output, Output],
): Promise<Findings & { kinds: InspectionProblem['kind'][] }> {
  const findings: Findings = { problems: new Set(), density: Infinity }
  const kinds: InspectionProblem['kind'][] = []
  if (!hasRightBoxes(file, page, leaf)) kinds.push('size')
  if (page.Annots) kinds.push('content')
  const [{ inks }] = outputs
  await inks.learn(colorsOf(leaf.parts.map(({ drawing }) => drawing)))
  for (const { drawing, x, y, area } of leaf.parts) {
    const isDrawnBy = async (each: Output) => {
      const expected = blankRaster(area, density, inks.channels)
      await drawItems(expected, area, printedItems(drawing), each)
      return looksSame(expected, found, area)
    }
    const found = blankRaster(area, density, inks.channels)
    found.matrix = multiply(found.matrix, move(-x, -y))
    await replay.draw(found, page, leaf.height, findings)
    let isSame = false
    for (const each of outputs) isSame ||= await isDrawnBy(each)
    if (!isSame) kinds.push('picture')
  }
  return { ...findings, kinds: [...kinds, ...findings.problems] }
}

export async function inspectPdf(
  path: string,
  leaves: Leaves,
  output: Output,
  onLeaf: () => void,
  exact: Output = output,
): Promise<Inspection> {
  const problems: InspectionProblem[] = []
  let lowest = Infinity
  let file: PdfFile
  try {
    file = new PdfFile(path)
  } catch {
    return { problems: [{ page: null, kind: 'file' }], lowestDensity: null }
  }
  try {
    problems.push(...fileProblems(file, leaves.count).map((kind) => ({ page: null, kind })))
    const pages = file.list(file.entries(file.entries(file.trailer.Root).Pages).Kids)
    const replay = new Replay(file, output.inks.channels)
    for (const [index, reference] of pages.slice(0, leaves.count).entries()) {
      const page = file.entries(reference)
      const { kinds, density: found } = await inspectLeaf(file, replay, page, leaves.at(index), [
        output,
        exact,
      ])
      lowest = Math.min(lowest, found)
      problems.push(...kinds.map((kind) => ({ page: index + 1, kind })))
      onLeaf()
    }
  } finally {
    file.close()
  }
  return { problems, lowestDensity: Number.isFinite(lowest) ? Math.round(lowest) : null }
}
