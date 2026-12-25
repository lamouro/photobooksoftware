import { open, readFile, writeFile } from 'node:fs/promises'

const largest = 50 * 1024 * 1024

export async function copyColorProfile(from: string, to: string): Promise<boolean> {
  const file = await open(from).catch(() => undefined)
  if (!file) return false
  const head = Buffer.alloc(40)
  try {
    await file.read(head, 0, head.length, 0)
    if ((await file.stat()).size > largest) return false
  } finally {
    await file.close()
  }
  const isPrintProfile =
    head.toString('latin1', 36, 40) === 'acsp' && head.toString('latin1', 16, 20) === 'CMYK'
  if (isPrintProfile) await writeFile(to, await readFile(from))
  return isPrintProfile
}
