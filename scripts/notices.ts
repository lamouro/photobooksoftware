import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import electron from 'electron/package.json' with { type: 'json' }
import tools from '../package.json' with { type: 'json' }
import { bundledFaces, Fonts } from '../packages/text/src/index.ts'
import { nsisVersion } from './nsis.ts'
import { partFolder } from './parts.ts'

export type LockEntry = {
  version?: string
  license?: string
  resolved?: string
  integrity?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  optional?: boolean
  dev?: boolean
  link?: boolean
  os?: string[]
  cpu?: string[]
}
type Part = { name: string; version: string; license: string; text: string }

const fontsFolder = 'packages/text/fonts'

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

const replaceable: Record<string, { license: string; notices: string[]; source: string[] }> = {
  'libheif-js': {
    license: 'LGPL-3.0',
    notices: ['libheif-wasm/LICENSE'],
    source: [
      'https://github.com/catdad-experiments/libheif-js',
      'https://github.com/strukturag/libheif',
      'https://github.com/strukturag/libde265',
    ],
  },
  '@img/sharp-win32-x64': {
    license: 'Apache-2.0 AND LGPL-3.0-or-later',
    notices: ['README.md', 'versions.json'],
    source: ['https://github.com/lovell/sharp-libvips', 'https://github.com/libvips/libvips'],
  },
}

const inside: Record<string, string[]> = {
  'pdfjs-dist': ['JBIG2', 'OPENJPEG', 'PDFJS_JBIG2', 'PDFJS_OPENJPEG'].map(
    (name) => `wasm/LICENSE_${name}`,
  ),
}
const onlyOutsideTheApp = /(^|\/)node_modules\/@napi-rs\//

const allowedChoice = (choices: string) =>
  choices.split(' OR ').some((choice) => choice.split(' AND ').every((id) => allowed.has(id)))

export function isAllowed(license: string): boolean {
  const group = /\(([^()]*)\)/
  let rest = license
  while (group.test(rest)) {
    rest = rest.replace(group, (_group, choices: string) =>
      allowedChoice(choices) ? 'MIT' : 'unfit',
    )
  }
  return allowedChoice(rest)
}

const fontLicenses = {
  'SIL OPEN FONT LICENSE Version 1.1': 'OFL-1.1',
  'Apache License\n                           Version 2.0, January 2004': 'Apache-2.0',
}

const matches = (list: string[] | undefined, value: string) =>
  !list ||
  list.includes(value) ||
  (list.some((each) => each.startsWith('!')) && !list.includes(`!${value}`))

const nameOf = (path: string) =>
  path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length)

export const needs = ({ dependencies, optionalDependencies }: LockEntry): string[] =>
  Object.keys({ ...dependencies, ...optionalDependencies })

export function shippedPackages(packages: Record<string, LockEntry>): [string, LockEntry][] {
  const entries = Object.entries(packages)
  const ships = ([path, entry]: [string, LockEntry]): boolean =>
    !entry.dev &&
    !onlyOutsideTheApp.test(path) &&
    matches(entry.os, 'win32') &&
    matches(entry.cpu, 'x64') &&
    (!entry.optional ||
      entries.some((other) => needs(other[1]).includes(nameOf(path)) && ships(other)))
  return entries.filter(
    ([path, entry]) => path.includes('node_modules/') && !entry.link && ships([path, entry]),
  )
}

function fits(path: string, license: string): boolean {
  return (
    replaceable[nameOf(path)]?.license === license ||
    (isAllowed(license) && !license.includes('LGPL'))
  )
}

export function licenseProblems(packages: Record<string, LockEntry>): string[] {
  return shippedPackages(packages)
    .filter(([path, { license }]) => !license || !fits(path, license))
    .map(([path, { license }]) => `${path} has a license that does not fit: ${license ?? 'none'}`)
}

export function lockedPackages(): Record<string, LockEntry> {
  return JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
}

const textOf = (file: string) => readFileSync(file, 'utf8').replaceAll('\r', '').trim()

function licenseText(folder: string): string {
  const own = `packages/text/licenses/${basename(folder)}.txt`
  if (existsSync(own)) return readFileSync(own, 'utf8').replaceAll('\r', '').trim()
  const files = existsSync(folder)
    ? readdirSync(folder).filter((file) => /^(licen[cs]e|copying|notice|ofl)/i.test(file))
    : []
  if (!files.length) throw new Error(`${folder} has no license text to include`)
  return files
    .toSorted()
    .map((file) => textOf(`${folder}/${file}`))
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

function partText(path: string, entry: LockEntry): string {
  const folder = partFolder(path, entry)
  const separate = replaceable[nameOf(path)]
  if (!separate) {
    const parts = (inside[nameOf(path)] ?? []).map((file) => textOf(`${folder}/${file}`))
    return [licenseText(folder), ...parts].join('\n\n')
  }
  return [
    licenseText(folder),
    ...separate.notices.map((file) => textOf(`${folder}/${file}`)),
    `The app uses this part unchanged. It is installed as separate files in resources/app.asar.unpacked/node_modules/${nameOf(path)}, which you may replace with your own build. The GNU Lesser General Public License and the GNU General Public License are printed in full under libheif-js. Source code:`,
    ...separate.source,
  ].join('\n\n')
}

export function notices(): string {
  const packages: Part[] = shippedPackages(lockedPackages()).map(([path, entry]) => ({
    name: nameOf(path),
    version: entry.version ?? '',
    license: entry.license ?? '',
    text: partText(path, entry),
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
    {
      name: 'Color profiles GRACoL TR006 Coated and sRGB-v2-micro',
      version: '2',
      license: 'CC0-1.0',
      text: textOf('packages/export/assets/profiles-license.txt'),
    },
    {
      name: 'Tiny face detector weights from @vladmandic/face-api',
      version: '1.7.15',
      license: 'MIT',
      text: textOf('packages/photos/assets/face-finder-license.txt'),
    },
    ...packages,
    ...fontParts(),
    {
      name: 'Fluent Emoji pictures',
      version: tools.devDependencies['@iconify-json/fluent-emoji-flat'],
      license: 'MIT',
      text: textOf(`${fontsFolder}/emoji/LICENSE.txt`),
    },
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
