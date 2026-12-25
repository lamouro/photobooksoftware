import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { heicSamples } from './heic-samples.ts'
import { drawScene } from './scene.ts'

const samples = join(import.meta.dirname, '../samples')
const work = mkdtempSync(join(tmpdir(), 'heic-'))
for (const { file, width, height, turn, depth, color } of heicSamples) {
  const { pixels } = drawScene(width, height)
  const raw = { width, height, channels: 3 } as const
  const space = depth === 8 ? 'srgb' : 'rgb16'
  const picture = sharp(await sharp(pixels, { raw }).toColourspace(space).png().toBuffer())
  const source = join(work, depth === 8 ? 'source.jpg' : 'source.png')
  if (depth === 8) {
    const turned = picture.withMetadata({ orientation: turn })
    await (color === 'p3' ? turned.withIccProfile('p3') : turned)
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toFile(source)
  } else {
    await picture.toColourspace(space).png().toFile(source)
  }
  const wide = ['--matrix_coefficients=9', '--colour_primaries=9', '--transfer_characteristic=16']
  const quality = ['-q', '90', '-p', 'chroma=444', '-b', `${depth}`]
  const files = ['-o', join(samples, file), source]
  execFileSync('heif-enc', [...quality, ...(color === 'pq' ? wide : []), ...files])
}
rmSync(work, { recursive: true })
