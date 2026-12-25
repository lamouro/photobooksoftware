import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { expect, test } from 'vitest'
import { openPicture } from '../src/picture.ts'
import { toStandardRange } from '../src/standard-range.ts'
import { type HeicSample, heicSamples } from './heic-samples.ts'
import { expectSame, pixelsOf } from './pixels.ts'
import { drawScene } from './scene.ts'

const read = (file: string) => readFileSync(join(import.meta.dirname, '../samples', file))

async function reference({ width, height, turn, color }: HeicSample) {
  const data = new Uint8Array(width * height * 3)
  if (color === 'pq') {
    const { pixels } = drawScene(width, height, 1023)
    toStandardRange(pixels, data, 10, { primaries: 9, transfer: 16 })
  } else {
    data.set(drawScene(width, height, 255).pixels)
  }
  const stored = sharp(data, { raw: { width, height, channels: 3 } })
  const tagged = await stored.withMetadata({ orientation: turn }).png().toBuffer()
  return pixelsOf(sharp(tagged).autoOrient())
}

test('there are 12 samples of different sizes, turns and depths', () => {
  expect(heicSamples).toHaveLength(12)
  expect(new Set(heicSamples.map(({ turn }) => turn)).size).toBeGreaterThanOrEqual(6)
  expect(new Set(heicSamples.map(({ depth }) => depth))).toEqual(new Set([8, 10, 12]))
})

test.each(heicSamples)('$file matches its reference', async (sample) => {
  const got = await pixelsOf(await openPicture(read(sample.file)))
  const [most, average] = sample.color === 'pq' ? [40, 1.5] : [8, 1]
  expectSame(got, await reference(sample), most, average)
})

test('a color profile in the file stays with the full-size picture', async () => {
  const { icc } = await (await openPicture(read('640x426-turn1-8bit-p3.heic'))).metadata()
  expect(icc?.toString('latin1').replaceAll('\0', '')).toContain('sP3C')
})

test('a cut-off or scrambled file is refused and the next one still opens', async () => {
  const good = read('640x480-turn1-8bit-srgb.heic')
  await expect(openPicture(good.subarray(0, good.length / 2))).rejects.toThrow()
  const scrambled = Buffer.from(good)
  scrambled.fill(0xff, 40, 400)
  await expect(openPicture(scrambled)).rejects.toThrow()
  expect((await pixelsOf(await openPicture(good))).width).toBe(640)
})
