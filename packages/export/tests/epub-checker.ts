import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const version = '5.2.1'
const url = `https://github.com/w3c/epubcheck/releases/download/v${version}/epubcheck-${version}.zip`
const sha256 = '0532f6291faa2bb729dd253f958868a2a57dbd2c32f881a97c7c980c5940309e'
const folder = fileURLToPath(
  new URL(`../../../node_modules/.cache/epubcheck-${version}`, import.meta.url),
)

export const canCheck = !!process.env.CI || !spawnSync('java', ['-version']).error

async function download(): Promise<void> {
  const partial = `${folder}.partial`
  rmSync(partial, { recursive: true, force: true })
  mkdirSync(partial, { recursive: true })
  const response = await fetch(url)
  if (!response.ok) throw new Error(`The EPUB checker download failed: ${response.status}`)
  const archive = Buffer.from(await response.arrayBuffer())
  if (createHash('sha256').update(archive).digest('hex') !== sha256) {
    throw new Error('The EPUB checker does not match its checksum')
  }
  writeFileSync(`${partial}/checker.zip`, archive)
  const [program, flags] = process.platform === 'win32' ? ['tar', '-xf'] : ['unzip', '-q']
  execFileSync(program, [flags, 'checker.zip'], { cwd: partial })
  renameSync(partial, folder)
}

type Report = { messages: { ID: string; severity: string; message: string }[] }

export async function epubProblems(path: string): Promise<string[]> {
  if (!existsSync(folder)) await download()
  const copy = join(dirname(path), 'checked.epub')
  const report = `${copy}.json`
  copyFileSync(path, copy)
  const jar = `${folder}/epubcheck-${version}/epubcheck.jar`
  spawnSync('java', ['-jar', jar, copy, '--json', report])
  const { messages } = JSON.parse(readFileSync(report, 'utf8')) as Report
  rmSync(report)
  rmSync(copy)
  return messages.map(({ ID, severity, message }) => `${severity} ${ID} ${message}`)
}
