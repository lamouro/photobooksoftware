import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { expect, onTestFinished, test } from 'vitest'
import { importPhotos } from '../../../packages/photos/src/index.ts'
import { writeZip } from '../../../packages/photos/tests/zips.ts'

test('two photos with the same long name each get their own date', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'long-'))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }))
  const start = 'Backyard_ceremony_wedding_photography_xxxxxxx_magnolia'
  const title = `${start}studios.jpg`
  const place = 'Takeout/Google Photos/Photos from 2009'
  const picture = (shade: string) =>
    sharp({ create: { width: 60, height: 40, channels: 3, background: shade } })
      .jpeg()
      .toBuffer()
  const side = (timestamp: string) => JSON.stringify({ title, photoTakenTime: { timestamp } })
  const path = await writeZip(join(folder, 'takeout-20260102T030405Z-001.zip'), {
    [`${place}/${start.slice(0, 47)}.jpg`]: await picture('#900'),
    [`${place}/${start.slice(0, 47)}(1).jpg`]: await picture('#090'),
    [`${place}/${start.slice(0, 46)}.json`]: side('1111111111'),
    [`${place}/${start.slice(0, 46)}(1).json`]: side('1234567890'),
  })
  const dates: Record<string, string> = {}
  await importPhotos([path], {
    worker: new URL('../../../packages/photos/src/worker.ts', import.meta.url),
    has: () => false,
    add: ({ photo }) => {
      dates[photo.name] = photo.takenAt
    },
    unpackIn: join(folder, 'unpacked'),
  })
  expect(dates).toEqual({
    [`${start.slice(0, 47)}.jpg`]: '2005-03-18T01:58:31Z',
    [`${start.slice(0, 47)}(1).jpg`]: '2009-02-13T23:31:30Z',
  })
})
