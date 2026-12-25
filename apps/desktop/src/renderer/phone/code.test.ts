import { randomBytes } from 'node:crypto'
import jsQR from 'jsqr'
import sharp from 'sharp'
import { expect, test } from 'vitest'
import { drawCode } from './code.ts'

test('the drawn code reads back as the same link', async () => {
  for (const address of ['10.0.0.2:1024', '192.168.100.200:65535']) {
    const link = `http://${address}/${randomBytes(16).toString('base64url')}`
    const { size, path } = drawCode(link)
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="240" height="240"><rect width="100%" height="100%" fill="#fff"/><path d="${path}"/></svg>`
    const { data, info } = await sharp(Buffer.from(drawing))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(link)
  }
})
