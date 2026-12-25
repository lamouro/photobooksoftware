import { type Book, type Id, photosOn } from '@photobook/core'
import { printedColor } from '@photobook/render'
import {
  checkBook,
  type CheckInput,
  describeBook,
  type Pixels,
  withLook,
} from '@photobook/render/check'
import type { FontFace } from '@photobook/text'
import { photoAddress } from '../book/address.ts'
import { fonts, readFont } from '../fonts.ts'
import { newCanvas } from './drawing.ts'

export type CheckRequest = {
  book: Book
  sessionId: Id
  missingOriginals: Id[]
  colors: Uint8Array | null
}

type Job = CheckRequest & { faces: FontFace[] }

const side = 48
const known = new Map<string, Pixels | null>()

async function readPixels(address: string): Promise<Pixels | null> {
  const reply = await fetch(address)
  if (!reply.ok) return null
  const picture = await createImageBitmap(await reply.blob(), {
    resizeWidth: side,
    resizeHeight: side,
    resizeQuality: 'medium',
  })
  const { context } = newCanvas(side, side)
  context.drawImage(picture, 0, 0)
  picture.close()
  return { width: side, height: side, data: context.getImageData(0, 0, side, side).data }
}

async function check({ book, sessionId, missingOriginals, colors, faces }: Job) {
  fonts.use(faces)
  await fonts.load(book.styles, Object.values(book.stories), readFont)
  for (const id of photosOn(book)) {
    const photo = book.photos[id]
    if (!photo || known.has(photo.fingerprint)) continue
    const pixels = await readPixels(photoAddress(sessionId, photo, 'thumbnail')).catch(() => null)
    known.set(photo.fingerprint, pixels)
  }
  const pixels: CheckInput['pixels'] = (item) => {
    const found = known.get(book.photos[item.photoId]?.fingerprint ?? '')
    return found ? withLook(found, item) : null
  }
  return checkBook({
    book,
    drawings: describeBook(book, fonts),
    fonts,
    missingOriginals,
    pixels,
    ...(colors && { printed: (color) => printedColor(colors, color) }),
  })
}

globalThis.addEventListener('message', ({ data }: MessageEvent<Job>) => {
  void check(data).then(
    (warnings) => globalThis.postMessage(warnings),
    (error: unknown) => {
      globalThis.postMessage(null)
      throw error
    },
  )
})
