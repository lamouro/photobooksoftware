import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import electron from 'electron/package.json' with { type: 'json' }
import { bundledFaces, Fonts } from '../packages/text/src/index.ts'
import { nsisVersion } from './nsis.ts'

export type LockEntry = {
  version?: string
  license?: string
  dev?: boolean
  link?: boolean
  os?: string[]
  cpu?: string[]
}
type Part = { name: string; version: string; license: string; text: string }

export const fontsFolder = 'packages/text/fonts'

const allowed = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'LGPL-3.0-or-later',
  'MIT',
  'OFL-1.1',
  'Zlib',
])

export function isAllowed(license: string): boolean {
  return license
    .replace(/^\((.*)\)$/, '$1')
    .split(' OR ')
    .some((choice) => choice.split(' AND ').every((id) => allowed.has(id)))
}

const fontLicenses = {
  'SIL OPEN FONT LICENSE Version 1.1': 'OFL-1.1',
  'Apache License\n                           Version 2.0, January 2004': 'Apache-2.0',
}

const matches = (list: string[] | undefined, value: string) =>
  !list || list.includes(value) || (list[0]?.startsWith('!') && !list.includes(`!${value}`))

export function shippedPackages(packages: Record<string, LockEntry>): [string, LockEntry][] {
  return Object.entries(packages).filter(
    ([path, entry]) =>
      path.includes('node_modules/') &&
      !entry.dev &&
      !entry.link &&
      matches(entry.os, 'win32') &&
      matches(entry.cpu, 'x64'),
  )
}

export function licenseProblems(packages: Record<string, LockEntry>): string[] {
  return shippedPackages(packages)
    .filter(([, { license }]) => !license || !isAllowed(license))
    .map(([path, { license }]) => `${path} has a license that does not fit: ${license ?? 'none'}`)
}

export function lockedPackages(): Record<string, LockEntry> {
  return JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
}

function licenseText(folder: string): string {
  const own = `packages/text/licenses/${basename(folder)}.txt`
  if (existsSync(own)) return readFileSync(own, 'utf8').replaceAll('\r', '').trim()
  const files = existsSync(folder)
    ? readdirSync(folder).filter((file) => /^(licen[cs]e|copying|notice|ofl)/i.test(file))
    : []
  if (!files.length) throw new Error(`${folder} has no license text to include`)
  return files
    .toSorted()
    .map((file) => readFileSync(`${folder}/${file}`, 'utf8').replaceAll('\r', '').trim())
    .join('\n\n')
}

function fontParts(): Part[] {
  const fonts = new Fonts()
  const firsts = bundledFaces.filter(
    ({ family }, index) => bundledFaces.findIndex((face) => face.family === family) === index,
  )
  return firsts.map((face) => {
    fonts.add(face, readFileSync(`${fontsFolder}/${face.file}`))
    const text = licenseText(`${fontsFolder}/${dirname(face.file)}`)
    const license = Object.entries(fontLicenses).find(([title]) => text.includes(title))?.[1]
    if (!license) throw new Error(`${face.family} has a license that does not fit`)
    const version = /\d+\.\d+/.exec(fonts.font(face).version ?? '')?.[0] ?? ''
    return { name: `${face.family} font`, version, license, text }
  })
}

export function notices(): string {
  const packages: Part[] = shippedPackages(lockedPackages()).map(([path, entry]) => ({
    name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length),
    version: entry.version ?? '',
    license: entry.license ?? '',
    text: licenseText(path),
  }))
  const parts: Part[] = [
    {
      name: 'Electron',
      version: electron.version,
      license: electron.license,
      text: `${licenseText('node_modules/electron')}\n\nElectron contains Chromium and Node.js. Their licenses are in LICENSES.chromium.html, next to the app.`,
    },
    {
      name: 'NSIS',
      version: nsisVersion,
      license: 'Zlib, with parts under bzip2 and CPL-1.0 with an exception',
      text: readFileSync('apps/desktop/installer/nsis-license.txt', 'utf8').trim(),
    },
    ...packages,
    ...fontParts(),
  ]
  const rows = parts.map(({ name, version, license }) => `| ${name} | ${version} | ${license} |`)
  const sections = parts.map(
    ({ name, version, text }) => `## ${name} ${version}\n\n\`\`\`text\n${text}\n\`\`\`\n`,
  )
  return [
    '# Third-party notices',
    '',
    'The app and its setup file contain these parts. `npm run notices` writes this file.',
    '',
    '| Part | Version | License |',
    '| --- | --- | --- |',
    ...rows,
    '',
    ...sections,
  ].join('\n')
}
