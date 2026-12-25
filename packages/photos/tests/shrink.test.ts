import sharp from 'sharp'
import { afterEach, expect, test } from 'vitest'
import { Shrinker } from '../src/index.ts'

const shrinker = new Shrinker(new URL('../src/worker.ts', import.meta.url), 1024)
afterEach(() => shrinker.close())

test('a small copy fits 1024 pixels and holds no details of the photo', async () => {
  const photo = await sharp({
    create: { width: 1600, height: 1000, channels: 3, background: '#4080c0' },
  })
    .withExif({ IFD0: { Model: 'Camera 7' }, IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '51/1' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer()
  expect(photo.includes('Exif')).toBe(true)
  const small = await shrinker.small(photo)
  expect(small).toMatchObject({ width: 640, height: 1024 })
  const details = await sharp(small!.bytes).metadata()
  expect(details).toMatchObject({ format: 'jpeg', width: 640, height: 1024 })
  expect([details.exif, details.xmp, details.iptc, details.orientation]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ])
})

test('a small photo is not enlarged, and an unreadable one gives nothing', async () => {
  const photo = await sharp({
    create: { width: 30, height: 20, channels: 4, background: '#00000000' },
  })
    .png()
    .toBuffer()
  expect(await shrinker.small(photo)).toMatchObject({ width: 30, height: 20 })
  expect(await shrinker.small(Buffer.from('words'))).toBeUndefined()
  expect(await shrinker.small(photo)).toMatchObject({ width: 30, height: 20 })
})
