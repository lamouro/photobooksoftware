import { existsSync, readdirSync, readFileSync } from 'node:fs'
import electron from 'electron/package.json' with { type: 'json' }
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

const fits = (choices: string) =>
  choices.split(' OR ').some((choice) => choice.split(' AND ').every((id) => allowed.has(id)))

export function isAllowed(license: string): boolean {
  const group = /\(([^()]*)\)/
  let rest = license
  while (group.test(rest)) {
    rest = rest.replace(group, (_group, choices: string) => (fits(choices) ? 'MIT' : 'unfit'))
  }
  return fits(rest)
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
  const files = existsSync(folder)
    ? readdirSync(folder).filter((file) => /^(licen[cs]e|copying|notice)/i.test(file))
    : []
  if (!files.length) throw new Error(`${folder} has no license text to include`)
  return files
    .toSorted()
    .map((file) => readFileSync(`${folder}/${file}`, 'utf8').replaceAll('\r', '').trim())
    .join('\n\n')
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
