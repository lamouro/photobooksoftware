import sharp from 'sharp'
import { expect, test } from 'vitest'
import { openPicture } from '../src/picture.ts'

test('a photo keeps its own colors until it is converted for print', async () => {
  const wide = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 40, g: 200, b: 90 } },
  })
    .withIccProfile('p3', { attach: true })
    .png()
    .toBuffer()
  const stored = [...(await sharp(wide, { ignoreIcc: true }).raw().toBuffer()).subarray(0, 3)]
  const first = async (ownColors: boolean) => {
    const pixels = await (await openPicture(wide, ownColors)).raw().toBuffer()
    return [...pixels.subarray(0, 3)]
  }
  expect(await first(true)).toEqual(stored)
  expect(await first(false)).not.toEqual(stored)
})
