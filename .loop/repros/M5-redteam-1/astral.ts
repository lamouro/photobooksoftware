import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportForIllustrator } from '../../../packages/export/src/index.ts'
import { bookWith, frame, requestFor } from '../../../packages/export/tests/books.ts'
import { runScript } from '../../../packages/export/tests/illustrator-standin.ts'

const book = bookWith([[frame({})]])
const photo = book.photos.photo0!
const hostile = { ...book, photos: { ...book.photos, photo0: { ...photo, name: `${'a'.repeat(59)}\u{20BB7}\u{20BB7}.jpg` } } }
const folder = mkdtempSync(join(tmpdir(), 'astral-'))
const result = await exportForIllustrator(requestFor(hostile, folder))
if (result.kind !== 'done') throw new Error(JSON.stringify(result))
const [path = ''] = result.paths
const script = readFileSync(join(path, 'Build in Illustrator.jsx'), 'latin1')
const files = readdirSync(join(path, 'photos')).map((name) => `/package/photos/${name}`)
rmSync(folder, { recursive: true, force: true })
const seen = runScript(script, { fonts: [], files, linesOf: (text) => [text] })
console.log(seen.error, seen.alerts)
process.exit(seen.alerts[0]?.includes('To check') || seen.error ? 1 : 0)
