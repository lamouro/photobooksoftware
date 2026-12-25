import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const nsisVersion = '3.12'
const url =
  'https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis%401.2.1/nsis-bundle-3.12.tar.gz'
const sha256 = '56997fdefe25e7928a1a68b4583d08b240b66cf660234053b20131a74cc082f4'
const folder = resolve(`node_modules/.cache/nsis-${nsisVersion}`)

async function download(): Promise<void> {
  const partial = `${folder}.partial`
  rmSync(partial, { recursive: true, force: true })
  mkdirSync(partial, { recursive: true })
  const response = await fetch(url)
  if (!response.ok) throw new Error(`NSIS download failed: ${response.status}`)
  const archive = Buffer.from(await response.arrayBuffer())
  if (createHash('sha256').update(archive).digest('hex') !== sha256) {
    throw new Error('The NSIS download does not match its checksum')
  }
  writeFileSync(`${partial}/nsis.tar.gz`, archive)
  execFileSync('tar', ['-xzf', 'nsis.tar.gz'], { cwd: partial })
  renameSync(partial, folder)
}

export async function makeNsis(script: string, defines: Record<string, string>): Promise<void> {
  if (!existsSync(folder)) await download()
  const bundle = `${folder}/nsis-bundle`
  const program = process.platform === 'win32' ? 'windows/makensis.exe' : 'linux/x64/makensis'
  const flags = Object.entries(defines).map(([name, value]) => `-D${name}=${value}`)
  execFileSync(
    `${bundle}/${program}`,
    ['-V2', '-WX', '-INPUTCHARSET', 'UTF8', ...flags, resolve(script)],
    { stdio: 'inherit', env: { ...process.env, NSISDIR: `${bundle}/windows` } },
  )
}
