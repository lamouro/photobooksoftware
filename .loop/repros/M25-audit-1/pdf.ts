import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type BookSpec, includedProfiles, makeSpec } from '@photobook/core'
import { checkPdf } from '../../../packages/export/src/check-pdf.ts'

export const [width, height] = [585, 738]
export const spec = makeSpec({
  size: '8x10',
  cover: 'softcover',
  paper: 'standard',
  profile: includedProfiles[0]!,
})

type Extra = { page?: string; content: string; filter?: string; objects?: string[] }
export function pdf({ page = '', content, filter = '', objects = [] }: Extra, pages = 20, media = [width, height]): Buffer {
  const kids = Array.from({ length: pages }, () => '3 0 R')
  const own = Array.from({ length: pages }, (_, index) => `${10 + index} 0 R`)
  const text = [
    '1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj',
    `2 0 obj <</Type/Pages/Count ${kids.length}/Kids[${own.join(' ')}]>> endobj`,
    `4 0 obj <</Length ${content.length}${filter}>>\nstream\n${content}\nendstream endobj`,
    ...objects.map((each, index) => `${100 + index} 0 obj ${each} endobj`),
    ...own.map((_, index) => `${10 + index} 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 ${media.join(' ')}]/Contents 4 0 R${page}>> endobj`),
  ]
  return Buffer.from(`%PDF-1.4\n${text.join('\n')}\ntrailer <</Root 1 0 R>>\n%%EOF`, 'latin1')
}

export function check(bytes: Buffer, wanted: BookSpec = spec, part: 'pages' | 'cover' = 'pages') {
  const folder = mkdtempSync(join(tmpdir(), 'check-'))
  try {
    const path = join(folder, 'file.pdf')
    writeFileSync(path, bytes)
    return checkPdf({ path, spec: wanted, part })
  } finally {
    rmSync(folder, { recursive: true })
  }
}
