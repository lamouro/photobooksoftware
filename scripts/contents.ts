import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { extractFile, listPackage, statFile } from '@electron/asar'
import { product } from '../packages/core/src/index.ts'
import { filesIn } from './files.ts'

type Content = { path: string; bytes: Buffer }

const archive = 'resources/app.asar'
const required = [
  `${product.name}.exe`,
  'ffmpeg.dll',
  'LICENSES.chromium.html',
  'resources/LICENSE.txt',
  'resources/THIRD-PARTY-NOTICES.txt',
  'resources/book.ico',
  `${archive}/package.json`,
  `${archive}/main/index.js`,
  `${archive}/preload/index.cjs`,
  `${archive}/renderer/index.html`,
]
const developerFolder =
  /(^|\/)(\.[^/]+|docs?|tests?|__tests__|e2e|src|scripts|examples?|coverage)\//i
const developerFile =
  /\.(map|[cm]?tsx?|jsx|md|nsi|nsh|ps1|sh|py|log|tsbuildinfo|cc?|cpp|h|gypi?|pdb)$|(^|\/)(\.[^/]+|package-lock\.json|tsconfig[^/]*\.json|[^/]+\.config\.[cm]?js|[^/]+\.(test|spec)\.[cm]?js)$/i
const parts = `${archive}.unpacked/node_modules`
const separate = [
  /^libheif-js\/libheif-wasm\/libheif\.js$/,
  /^libheif-js\/libheif-wasm\/libheif\.wasm$/,
  /^@img\/sharp-win32-x64\/lib\/libvips-\d+\.dll$/,
  /^@img\/sharp-win32-x64\/lib\/libvips-cpp-[\d.]+\.dll$/,
  /^@img\/sharp-win32-x64\/lib\/sharp-win32-x64-[\d.]+\.node$/,
]
const foreignMagic = new Set([
  '7f454c46',
  'cffaedfe',
  'cefaedfe',
  'cafebabe',
  'feedface',
  'feedfacf',
])
const amd64 = 0x8664

function nativeProblem({ path, bytes }: Content): string | undefined {
  if (foreignMagic.has(bytes.subarray(0, 4).toString('hex'))) {
    return `${path} is not a Windows binary`
  }
  const named = /\.(exe|dll|node)$/i.test(path)
  const header =
    bytes.length >= 0x40 && bytes.toString('latin1', 0, 2) === 'MZ' ? bytes.readUInt32LE(0x3c) : 0
  const portable =
    header > 0 &&
    header + 6 <= bytes.length &&
    bytes.toString('latin1', header, header + 4) === 'PE\0\0'
  if (!portable) return named ? `${path} is not a Windows binary` : undefined
  return bytes.readUInt16LE(header + 4) === amd64 ? undefined : `${path} is not for 64-bit Windows`
}

export const isDeveloperFile = (path: string): boolean =>
  developerFolder.test(path) || developerFile.test(path)

export function partProblems(paths: string[]): string[] {
  const loose = paths
    .filter((path) => path.startsWith(`${parts}/`))
    .map((path) => path.slice(parts.length + 1))
  return [
    ...separate
      .filter((part) => !loose.some((path) => part.test(path)))
      .map((part) => `${part.source} is not a separate file`),
    ...[`${archive}/photos/worker.js`, `${archive}/node_modules/sharp/package.json`]
      .filter((path) => !paths.includes(path))
      .map((path) => `${path} is missing`),
  ]
}

function namesFolder(bytes: Buffer, folder: string): boolean {
  let at = bytes.indexOf(folder)
  while (at >= 0) {
    const next = bytes.toString('latin1', at + folder.length, at + folder.length + 1)
    if (!/\w/.test(next)) return true
    at = bytes.indexOf(folder, at + 1)
  }
  return false
}

export function contentProblems(contents: Content[], privateFolders: string[]): string[] {
  const paths = new Set(contents.map(({ path }) => path))
  const problems = required.filter((path) => !paths.has(path)).map((path) => `${path} is missing`)
  for (const content of contents) {
    const { path, bytes } = content
    if (isDeveloperFile(path)) {
      problems.push(`${path} is a developer file`)
    }
    const native = nativeProblem(content)
    if (native) problems.push(native)
    if (
      path.startsWith(`${archive}/`) &&
      privateFolders.some((folder) => namesFolder(bytes, folder))
    ) {
      problems.push(`${path} names a folder on the build machine`)
    }
  }
  return problems
}

function readContents(folder: string): Content[] {
  const asar = join(folder, archive)
  const packed = listPackage(asar, { isPack: false })
    .map((path) => path.split(sep).join('/').replace(/^\//, ''))
    .filter((path) => {
      const entry = statFile(asar, path.split('/').join(sep))
      return !('files' in entry) && !('unpacked' in entry && entry.unpacked)
    })
    .map((path) => ({
      path: `${archive}/${path}`,
      bytes: extractFile(asar, path.split('/').join(sep)),
    }))
  const loose = filesIn(folder)
    .filter((path) => path !== archive)
    .map((path) => ({ path, bytes: readFileSync(join(folder, path)) }))
  return [...loose, ...packed]
}

export function checkContents(folder: string): void {
  const contents = readContents(folder)
  const problems = [
    ...contentProblems(contents, [process.cwd(), homedir()]),
    ...partProblems(contents.map(({ path }) => path)),
  ]
  if (problems.length) throw new Error(`The built app is not clean:\n${problems.join('\n')}`)
}
