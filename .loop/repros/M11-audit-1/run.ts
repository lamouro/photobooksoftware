import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const spec = process.argv[2]!
const copy = mkdtempSync(join(tmpdir(), 'pb-repro-'))
for (const part of ['apps', 'packages', 'scripts', 'package.json', 'package-lock.json', 'playwright.config.ts', 'tsconfig.json', 'tsconfig.base.json', 'THIRD-PARTY-NOTICES.md', 'LICENSE'])
  cpSync(part, join(copy, part), { recursive: true })
symlinkSync(resolve('node_modules'), join(copy, 'node_modules'))
copyFileSync(spec, join(copy, 'apps/desktop/tests', basename(spec)))
const git = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { encoding: 'utf8' }).stdout.trim()
const env = { ...process.env, GIT_DIR: git }
const run = (args: string[]) => spawnSync(process.execPath, args, { cwd: copy, encoding: 'utf8', env })
const built = run(['scripts/bundle.ts'])
if (built.status) {
  console.log(`ENOENT the app did not build ${built.stderr.slice(-1500)}`)
  process.exit(1)
}
const tested = run(['scripts/test-app.ts', basename(spec)])
console.log((tested.stdout + tested.stderr).slice(-6000))
rmSync(copy, { recursive: true, force: true, maxRetries: 5 })
process.exitCode = tested.status ?? 1
