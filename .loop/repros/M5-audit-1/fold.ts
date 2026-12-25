import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportForIllustrator } from '../../../packages/export/src/index.ts'
import { bookWith, frame, requestFor } from '../../../packages/export/tests/books.ts'
import { type Item, runScript } from '../../../packages/export/tests/illustrator-standin.ts'

const book = bookWith([[], [], []])
const { width, height } = book.spec.trim
const wide = frame({ x: 20, y: 20, width: 2 * width - 40, height: height - 40 })
const spread = { ...book, pages: book.pages.map((page, index) => index === 1 ? { ...page, objects: [wide] } : page) }
const folder = mkdtempSync(join(tmpdir(), 'fold-'))
const result = await exportForIllustrator(requestFor(spread, folder))
if (result.kind !== 'done') throw new Error(JSON.stringify(result))
const [path = ''] = result.paths
const script = readFileSync(join(path, 'Build in Illustrator.jsx'), 'latin1')
const files = readdirSync(join(path, 'photos')).map((name) => `/package/photos/${name}`)
rmSync(folder, { recursive: true, force: true })
const seen = runScript(script, { fonts: [], files, linesOf: (text) => [text] })
const [document] = seen.documents
const boards = document!.artboards.map(({ name, artboardRect }) => ({ name, rect: artboardRect }))
const paths = (items: Item[]): Item[] =>
  items.flatMap((item) => [item, ...paths((item.items as Item[] | undefined) ?? [])])
const masks = paths(document!.layers.flatMap(({ items }) => items)).filter(({ clipping }) => clipping)
if (!masks.length) throw new Error('nothing to look at')
let wrong = 0
for (const mask of masks) {
  const xs = (mask.points as { anchor: number[] }[]).map(({ anchor }) => anchor[0]!)
  const covered = boards
    .map(({ name, rect }) => ({ name, width: Math.min(Math.max(...xs), rect[2]!) - Math.max(Math.min(...xs), rect[0]!) }))
    .filter(({ width: shared }) => shared > 1)
  console.log(`one copy of the spread photo covers ${covered.map(({ name, width: shared }) => `${Math.round(shared)} pt of ${name}`).join(' and ')}`)
  wrong += covered.length > 1 ? 1 : 0
}
process.exit(wrong ? 1 : 0)
