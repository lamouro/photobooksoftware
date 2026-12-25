import { isListOf, isText } from '@photobook/core'
import { readJson, writeJson } from './json-file.ts'

const isRoots = isListOf(isText(1000), 10_000)

export const isLocal = (path: string): boolean => !/^[\\/](?:[\\/]|\?\?[\\/])/.test(path)

function rootOf(path: string): string | null {
  const [server, share, ...rest] = path
    .replaceAll('/', '\\')
    .replace(/^\\\?\?\\/, '\\\\?\\')
    .slice(2)
    .toLowerCase()
    .split('\\')
  if (!server || !share || [share, ...rest].some((part) => part === '..')) return null
  if (server !== '?' && server !== '.') return `\\\\${server}\\${share}`
  if (share !== 'unc') return `\\\\?\\${share}`
  return rest[0] && rest[1] ? `\\\\${rest[0]}\\${rest[1]}` : null
}

export class Places {
  private readonly file: string
  private readonly roots: Set<string>

  constructor(file: string) {
    this.file = file
    const stored = readJson(file)
    this.roots = new Set(isRoots(stored) ? stored : [])
  }

  knows(path: string): boolean {
    const root = rootOf(path)
    return root !== null && this.roots.has(root)
  }

  remember(paths: string[]): void {
    const before = this.roots.size
    for (const path of paths) {
      const root = isLocal(path) ? null : rootOf(path)
      if (root) this.roots.add(root)
    }
    if (this.roots.size > before) writeJson(this.file, [...this.roots])
  }
}
