import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const copy = mkdtempSync(join(tmpdir(), 'pb-history-'))
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Someone', '-c', 'user.email=1+someone@users.noreply.github.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: copy, stdio: 'pipe' })
const check = () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/check-repository.ts'], { cwd: copy, encoding: 'utf8' })
  return { status, output: stdout + stderr }
}
try {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
  for (const file of files) cpSync(file, join(copy, file))
  symlinkSync(resolve('node_modules'), join(copy, 'node_modules'))
  git('init', '-q')
  appendFileSync(join(copy, '.git/info/exclude'), 'node_modules\n')
  git('add', '-A')
  git('commit', '-qm', 'Start')
  const clean = check()
  if (clean.status !== 0) throw new Error(`the starting copy is not clean: ${clean.output}`)
  const note = join(copy, 'note.txt')
  writeFileSync(note, ['/home', 'someone', 'book'].join('/') + '\n' + ['someone', 'mail.test'].join('@') + '\n')
  git('add', '-A')
  git('commit', '-qm', 'Add a note')
  const current = check()
  rmSync(note)
  git('commit', '-qam', 'Remove the note')
  const history = check()
  console.log(`in a current file: ${current.status ? 'found' : 'missed'}; in history: ${history.status ? 'found' : 'missed'}`)
  process.exitCode = history.status ? 0 : 1
} finally {
  rmSync(copy, { recursive: true, force: true })
}
