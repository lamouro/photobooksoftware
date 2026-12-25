import { readFileSync } from 'node:fs'
import {
  applyCommands,
  type Book,
  type Box,
  countLostFaces,
  createBook,
  type Photo,
  type PhotoAnalysis,
  type PhotoFrame,
  plainCrop,
  smartCrop,
} from '@photobook/core'
import { blurryPhotos, draftBook, usualChoices } from '@photobook/layouts'
import sharp from 'sharp'
import { beforeAll, expect, test } from 'vitest'
import wabt from 'wabt'
import { samplePhoto, shapes } from '../../layouts/tests/samples.ts'
import { analysePicture } from '../src/analysis.ts'
import { loadFinder } from '../src/faces.ts'
import { sharpScene } from './labeled-scenes.ts'
import { type FaceScene, faceScene } from './face-scenes.ts'

const near = (found: Box, wanted: Box) =>
  Math.abs(found.x + found.width / 2 - wanted.x - wanted.width / 2) < wanted.width / 2 &&
  Math.abs(found.y + found.height / 2 - wanted.y - wanted.height / 2) < wanted.height / 2

const count = 48
const scenes: (FaceScene & { analysis: PhotoAnalysis })[] = []
let photos: Photo[] = []

beforeAll(async () => {
  const finder = loadFinder()
  for (let seed = 0; seed < count; seed++) {
    const scene = await faceScene(seed)
    scenes.push({ ...scene, analysis: await analysePicture(scene.bytes, finder) })
  }
  photos = scenes.map(({ width, height, analysis }, index) =>
    samplePhoto(index, { width: width * 4, height: height * 4, analysis }),
  )
}, 120_000)

test('the mixer in the app is the one in the source', async () => {
  const parser = await wabt()
  const file = 'mixer.wat'
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const { buffer } = parser.parseWat(file, source, { simd: true }).toBinary({})
  const shipped = readFileSync(new URL('../assets/mixer.wasm', import.meta.url))
  expect(Buffer.from(buffer).equals(shipped)).toBe(true)
})

test('most faces are found, and nothing else is taken for one', () => {
  const people = scenes.flatMap(({ people: placed, analysis }) =>
    placed.map((wanted) => analysis.faces.some((found) => near(found, wanted))),
  )
  expect(people.filter(Boolean).length / people.length).toBeGreaterThanOrEqual(0.85)
  const wrong = scenes.flatMap(({ people: placed, analysis }) =>
    analysis.faces.filter((found) => !placed.some((wanted) => near(found, wanted))),
  )
  expect(wrong).toEqual([])
})

test('a photo with a soft face looks blurry even when the rest is sharp', async () => {
  const finder = loadFinder()
  const soft: Photo[] = []
  for (const [index, { bytes, people, width, height }] of scenes.slice(0, 16).entries()) {
    const parts = await Promise.all(
      people.map(async (face) => {
        const left = Math.floor(Math.max(0, face.x - face.width * 0.4) * width)
        const top = Math.floor(Math.max(0, face.y - face.height * 0.4) * height)
        const size = {
          width: Math.min(width - left, Math.ceil(face.width * width * 1.8)),
          height: Math.min(height - top, Math.ceil(face.height * height * 1.8)),
        }
        const cut = sharp(bytes).extract({ left, top, ...size })
        return { left, top, input: await cut.blur(4).png().toBuffer() }
      }),
    )
    const sharpBehind = await sharp(await sharpScene(index + 1))
      .resize(width, height, { fit: 'cover' })
      .toBuffer()
    const picture = await sharp(sharpBehind).composite(parts).jpeg({ quality: 90 }).toBuffer()
    const analysis = await analysePicture(picture, finder)
    if (analysis.faces.length) soft.push(samplePhoto(100 + index, { analysis }))
  }
  expect(soft.length).toBeGreaterThan(6)
  const sizes = { width: 4000, height: 3000 }
  const flagged = blurryPhotos([...photos, ...soft].map((photo) => ({ ...photo, ...sizes })))
  expect(soft.filter(({ id }) => flagged.has(id)).length / soft.length).toBeGreaterThanOrEqual(0.9)
  expect(photos.filter(({ id }) => flagged.has(id)).length / count).toBeLessThanOrEqual(0.05)
}, 60_000)

const frames = [
  [300, 300],
  [300, 200],
  [200, 300],
  [400, 300],
  [300, 400],
  [480, 270],
  [240, 360],
  [585, 738],
].map(([width = 0, height = 0]) => ({ width, height }))

const reach = ({ analysis }: Photo, from: 'x' | 'y', size: 'width' | 'height') => {
  const faces = analysis?.faces ?? []
  return (
    Math.max(...faces.map((face) => face[from] + face[size])) -
    Math.min(...faces.map((face) => face[from]))
  )
}

test('no first crop cuts a face that its shape has room for', () => {
  let [cut, cutWithRoom, cutInMiddle] = [0, 0, 0]
  for (const photo of photos.filter(({ analysis }) => analysis?.faces.length)) {
    for (const frame of frames) {
      const scale = Math.max(frame.width / photo.width, frame.height / photo.height)
      const hasRoom =
        reach(photo, 'x', 'width') <= frame.width / scale / photo.width &&
        reach(photo, 'y', 'height') <= frame.height / scale / photo.height
      const isCut = countLostFaces(photo, frame, smartCrop(photo, frame)) > 0
      if (isCut) cut++
      if (isCut && hasRoom) cutWithRoom++
      if (countLostFaces(photo, frame, plainCrop)) cutInMiddle++
    }
  }
  expect(cutWithRoom).toBe(0)
  expect(cut).toBeLessThan(cutInMiddle / 2)
})

test('at least 95% of the crops in a drafted book cut no face', () => {
  const shares = Object.values(shapes).map((shape) => {
    const start: Book = {
      ...createBook(shape),
      photos: Object.fromEntries(photos.map((photo) => [photo.id, photo])),
    }
    const { commands } = draftBook(start, { ...usualChoices, skipPoor: false })
    const crops = Map.groupBy(
      applyCommands(start, commands).pages.flatMap(({ objects }) =>
        objects.filter((object) => object.kind === 'photo' && object.photoId !== null),
      ) as PhotoFrame[],
      ({ photoId }) => photoId ?? '',
    )
    const withFaces = photos.filter(({ id, analysis }) => crops.has(id) && analysis?.faces.length)
    const cut = withFaces.filter((photo) =>
      photo.analysis?.faces.some((face) =>
        crops.get(photo.id)?.every((frame) => {
          const alone = { ...photo, analysis: { ...photo.analysis!, faces: [face] } }
          return countLostFaces(alone, frame, frame.crop) > 0
        }),
      ),
    )
    return 1 - cut.length / withFaces.length
  })
  expect(Math.min(...shares)).toBeGreaterThanOrEqual(0.95)
})
