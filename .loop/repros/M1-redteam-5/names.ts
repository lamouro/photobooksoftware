import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { privateDetails } from '../../../scripts/private-details.ts'

const reading = /privateDetails\(path, readFileSync\(path, '(\w+)'\)\)/.exec(readFileSync('scripts/check-repository.ts', 'utf8'))?.[1] ?? 'utf8'
const folder = mkdtempSync(join(tmpdir(), 'pb-names-'))
let missed = 0
for (const name of ['Emile', 'Émile', 'Łukasz', '李雷']) {
  const file = join(folder, 'note.txt')
  writeFileSync(file, ['C:', 'Users', name, 'Pictures'].join('\\'))
  const found = privateDetails('note.txt', readFileSync(file, reading as BufferEncoding)).length > 0
  console.log(`${name}: ${found ? 'found' : 'missed'}`)
  if (!found) missed++
}
rmSync(folder, { recursive: true, force: true })
process.exitCode = missed ? 1 : 0
