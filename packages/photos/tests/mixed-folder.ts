import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { bitmap, box, drawing, movie, pdf, rawFile } from './files.ts'
import { heicSamples } from './heic-samples.ts'

export const mixedCounts = { added: 400, duplicate: 40, skipped: 60, cancelled: 0 }
export const mixedReasons = {
  damaged: 26,
  'not-a-photo': 12,
  video: 10,
  document: 6,
  empty: 4,
  'raw-preview': 2,
}

const marked = (bytes: Buffer, index: number) =>
  Buffer.concat([bytes, box('free', Buffer.from(`${index}`.padStart(8, '0')))])

const picture = (index: number, width = 640, height = 480) =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: index % 256, g: 90, b: index >> 8 },
      noise: { type: 'gaussian', mean: 128, sigma: 30 },
    },
  })

const many = async (count: number, make: (index: number) => Promise<void> | void) => {
  for (let index = 0; index < count; index++) await make(index)
}

export async function writeMixedFolder(folder: string): Promise<void> {
  const heic = heicSamples.map(({ file }) =>
    readFileSync(join(import.meta.dirname, '../samples', file)),
  )
  const jpeg = await picture(1).jpeg().toBuffer()
  const large = await picture(1, 1800, 1200).jpeg().toBuffer()
  const png = await picture(2).png().toBuffer()
  const written: Buffer[] = []
  const put = (name: string, bytes: Buffer) => {
    const inside = join(folder, `album ${written.length % 7}`, written.length % 3 ? '' : 'more')
    mkdirSync(inside, { recursive: true })
    writeFileSync(join(inside, name), bytes)
    written.push(bytes)
  }

  await many(200, (n) => put(`IMG_${n}.jpg`, marked(jpeg, n)))
  await many(60, (n) => put(`phone ${n}.HEIC`, marked(heic[n % heic.length] ?? png, n)))
  await many(40, async (n) =>
    put(
      `drawing ${n}.png`,
      await picture(n, 200, 200 + n)
        .png()
        .toBuffer(),
    ),
  )
  await many(30, async (n) =>
    put(
      `web ${n}.webp`,
      await picture(n, 300, 200 + n)
        .webp()
        .toBuffer(),
    ),
  )
  await many(20, async (n) =>
    put(
      `scan ${n}.tif`,
      await picture(n, 300, 200 + n)
        .tiff()
        .toBuffer(),
    ),
  )
  await many(10, async (n) =>
    put(
      `dance ${n}.gif`,
      await picture(n, 90, 80 + n)
        .gif()
        .toBuffer(),
    ),
  )
  await many(10, (n) =>
    put(
      `old ${n}.bmp`,
      bitmap(60 + n, 50, () => [n, 9, 9], { depth: 24 }),
    ),
  )
  await many(10, (n) => put(`camera ${n}.nef`, rawFile(marked(large, n), 1)))
  await many(10, (n) => put(`heic in disguise ${n}.jpg`, marked(heic[0] ?? png, 900 + n)))
  await many(10, (n) => put(`no ending ${n}`, marked(jpeg, 900 + n)))
  await many(40, (n) => put(`copy of something ${n}.jpeg`, written[n * 9] ?? png))

  await many(10, (n) => put(`cut off ${n}.jpg`, jpeg.subarray(0, 2000 + n)))
  await many(6, (n) => put(`cut off ${n}.heic`, (heic[1] ?? png).subarray(0, 20000 + n)))
  await many(6, (n) => put(`cut off ${n}.png`, png.subarray(0, 5000 + n)))
  await many(4, (n) => put(`twice ${n}.jpg`, jpeg.subarray(0, 1500 + (n >> 1))))
  await many(12, (n) => put(`words ${n}.jpg`, Buffer.from(`Not a photo, number ${n}`)))
  await many(10, (n) => put(`moving ${n}.${n % 2 ? 'jpg' : 'mov'}`, marked(movie, n)))
  await many(3, (n) => put(`paper ${n}.jpg`, Buffer.concat([pdf, Buffer.from(`${n}`)])))
  await many(3, (n) => put(`logo ${n}.png`, Buffer.concat([drawing, Buffer.from(`${n}`)])))
  await many(4, (n) => put(`empty ${n}.jpg`, Buffer.alloc(0)))
  await many(2, (n) => put(`small preview ${n}.nef`, rawFile(marked(jpeg, n), 1)))
}
