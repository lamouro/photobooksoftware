import { Worker } from 'node:worker_threads'
import type { Photo, PhotoAnalysis } from '@photobook/core'
import { bitsApart, blurryPhotos, photoStacks } from '@photobook/layouts'
import sharp from 'sharp'
import { expect, test, vi } from 'vitest'
import { analysePicture } from '../src/analysis.ts'
import { analysePhotos } from '../src/index.ts'
import { asPreview, blurredCopy, sharpScene } from './labeled-scenes.ts'

vi.setConfig({ testTimeout: 60_000 })

const photo = (
  id: string,
  analysis: PhotoAnalysis | null,
  takenAt: string | null = null,
): Photo => ({
  id,
  fingerprint: id,
  name: `${id}.jpg`,
  sourceKind: 'file',
  sourcePath: null,
  width: 800,
  height: 600,
  takenAt,
  dateFrom: takenAt ? 'photo' : null,
  location: null,
  caption: '',
  rating: 0,
  favorite: false,
  hidden: false,
  analysis,
})
const measured = async (id: string, bytes: Uint8Array, takenAt?: string) =>
  photo(id, { ...(await analysePicture(bytes)), faces: [] }, takenAt)

test('at least 90% of blurred samples are caught and at most 5% of sharp ones', async () => {
  const count = 60
  const photos: Photo[] = []
  for (let seed = 0; seed < count; seed++) {
    const scene = await sharpScene(seed)
    photos.push(await measured(`sharp-${seed}`, await asPreview(scene)))
    if (seed % 2) photos.push(await measured(`blurred-${seed}`, await blurredCopy(scene, seed)))
  }
  const flagged = [...blurryPhotos(photos)]
  const caught = flagged.filter((id) => id.startsWith('blurred')).length
  expect(caught / (count / 2)).toBeGreaterThanOrEqual(0.9)
  expect((flagged.length - caught) / count).toBeLessThanOrEqual(0.05)
}, 120_000)

test('copies taken together make one stack with the sharpest first, others do not', async () => {
  const photos: Photo[] = []
  for (let seed = 0; seed < 12; seed++) {
    const scene = await sharpScene(seed)
    const nudged = await sharp(scene)
      .extract({ left: 4, top: 3, width: 792, height: 594 })
      .linear(1.04, 3)
      .jpeg({ quality: 80 })
      .toBuffer()
    const minute = String(seed * 4).padStart(2, '0')
    photos.push(
      await measured(
        `${seed}-soft`,
        await sharp(scene).blur(3.5).jpeg().toBuffer(),
        `2024-06-01T10:${minute}:00`,
      ),
      await measured(`${seed}-best`, await asPreview(scene), `2024-06-01T10:${minute}:20`),
      await measured(`${seed}-nudged`, nudged, `2024-06-01T10:${minute}:50`),
      await measured(`${seed}-later`, await asPreview(scene), `2024-06-01T14:${minute}:00`),
    )
  }
  const stacks = photoStacks(photos)
  expect(stacks).toHaveLength(12)
  for (const { best, photoIds } of stacks) {
    const [seed] = best.split('-')
    expect(best).not.toContain('soft')
    expect(photoIds.toSorted()).toEqual([`${seed}-best`, `${seed}-nudged`, `${seed}-soft`])
  }
}, 120_000)

const make = (id: string, lookalike: string, takenAt: string | null) =>
  photo(id, { sharpness: 0.8, brightness: 0.5, lookalike, faces: [] }, takenAt)

const stacksOf = (lookalike: string, takenAt: string | null) =>
  photoStacks([make('a', '0000000000000000', '2024-06-01T10:00:00'), make('b', lookalike, takenAt)])

test('the limit is 6 bits and two minutes', () => {
  expect(bitsApart('ffffffffffffffff', '0000000000000000')).toBe(64)
  expect(stacksOf('800000000000001f', '2024-06-01T10:02:00')).toHaveLength(1)
  expect(stacksOf('800000000000003f', '2024-06-01T10:02:00')).toHaveLength(0)
  expect(stacksOf('0000000000000000', '2024-06-01T10:02:01')).toHaveLength(0)
  expect(stacksOf('0000000000000000', null)).toHaveLength(0)
})

const worker = new URL('../src/worker.ts', import.meta.url)

test('analysis waits when asked, can stop, and goes on with what is left', async () => {
  const preview = await asPreview(await sharpScene(1))
  let photos = Array.from({ length: 24 }, (_, index) => photo(`p${index}`, null))
  const stop = new AbortController()
  let saved = 0
  const save = (id: string, analysis: PhotoAnalysis) => {
    photos = photos.map((item) => (item.id === id ? { ...item, analysis } : item))
    if (++saved === 6) stop.abort()
  }
  await analysePhotos(photos, { worker, read: () => preview, save, signal: stop.signal })
  const left = photos.filter(({ analysis }) => !analysis).length
  expect(left).toBeGreaterThan(0)
  let isPaused = true
  const { promise: pause, resolve: release } = Promise.withResolvers<void>()
  const result = analysePhotos(photos, {
    worker,
    save,
    read: ({ id }) => (id === 'p23' ? Buffer.from('broken') : preview),
    ready: () => (isPaused ? pause : undefined),
  })
  const before = saved
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(saved).toBe(before)
  isPaused = false
  release()
  expect(await result).toEqual({ analysed: left - 1, failed: ['p23'] })
  expect(photos.filter(({ analysis }) => analysis)).toHaveLength(23)
})

test('a helper that keeps ending is given up on after a few photos', async () => {
  const photos = Array.from({ length: 40 }, (_, index) => photo(`p${index}`, null))
  let starts = 0
  const dying = () => {
    starts += 1
    return new Worker('process.exit(1)', { eval: true })
  }
  const { analysed, failed } = await analysePhotos(photos, {
    worker: dying,
    read: () => Buffer.from('a photo'),
    save: () => {},
  })
  expect(analysed).toBe(0)
  expect(new Set(failed)).toEqual(new Set(photos.map(({ id }) => id)))
  expect(starts).toBeLessThan(8)
})

test('a photo analysed before tones were measured is analysed again, and only that one', async () => {
  const preview = await asPreview(await sharpScene(3))
  const { tones, ...older } = await analysePicture(preview)
  const [old, done] = [photo('old', older), photo('done', { ...older, tones: tones! })]
  const saved: Record<string, PhotoAnalysis> = {}
  await analysePhotos([old, done], {
    worker,
    read: () => preview,
    save: (id, analysis) => (saved[id] = analysis),
  })
  expect(Object.keys(saved)).toEqual(['old'])
  expect(saved.old?.tones).toEqual(tones)
})

test('one photo takes under 150 milliseconds', async () => {
  const preview = await asPreview(await sharpScene(2))
  await analysePicture(preview)
  const tries: number[] = []
  for (let round = 0; round < 20; round++) {
    const from = performance.now()
    await analysePicture(preview)
    tries.push(performance.now() - from)
  }
  expect(Math.min(...tries)).toBeLessThan(150)
})
