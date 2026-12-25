import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { LockEntry } from './notices.ts'

const cache = 'node_modules/.cache/windows-parts'

export function partFolder(path: string, entry: LockEntry): string {
  if (existsSync(path)) return path
  const cached = `${cache}/${path}`
  if (existsSync(`${cached}/package.json`)) {
    const { version } = JSON.parse(readFileSync(`${cached}/package.json`, 'utf8'))
    if (version === entry.version) return cached
  }
  const root = {
    name: 'windows-parts',
    version: '1.0.0',
    dependencies: { [path.replace('node_modules/', '')]: entry.version },
  }
  const lock = { ...root, lockfileVersion: 3, packages: { '': root, [path]: entry } }
  mkdirSync(cache, { recursive: true })
  writeFileSync(`${cache}/package.json`, JSON.stringify(root))
  writeFileSync(`${cache}/package-lock.json`, JSON.stringify(lock))
  execFileSync('npm', ['ci', '--os=win32', '--cpu=x64', '--ignore-scripts', '--no-audit'], {
    cwd: cache,
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  return cached
}
