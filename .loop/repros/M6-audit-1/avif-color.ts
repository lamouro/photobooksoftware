import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { run } from './run.ts'
const { added } = await run({
  'hdr.heic': readFileSync(join(import.meta.dirname, 'hdr.heic')),
  'hdr.avif': readFileSync(join(import.meta.dirname, 'hdr.avif')),
})
const color = async (name: string) => [...(await sharp(added[name]?.preview).raw().toBuffer()).subarray(0, 3)]
const [heic, avif] = [await color('hdr.heic'), await color('hdr.avif')]
console.log(`the same 10-bit HDR picture gives ${heic} as HEIC and ${avif} as AVIF`)
if (heic.some((value, index) => Math.abs(value - (avif[index] ?? 0)) > 20)) process.exitCode = 1
