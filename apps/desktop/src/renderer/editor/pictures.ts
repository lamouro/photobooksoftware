import type { Photo } from '@photobook/core'
import { applyLook, changesPixels, type PhotoItem, type ShownLook } from '@photobook/render'
import { useEffect, useState } from 'react'

type Kind = 'thumbnail' | 'preview'
export type PhotoAddress = (photo: Photo, kind: Kind) => string
type Sized = { bitmap: ImageBitmap; width: number }
type Kept = Sized & { base: string }

const smallest = 64
const roomInBytes = 128 * 1024 * 1024
const fewestKept = 48
const mostFiles = 48

const isAskedFor = (size: number) => 2 ** Math.ceil(Math.log2(Math.max(size, smallest)))

const bytesOf = ({ bitmap }: Sized) => 4 * bitmap.width * bitmap.height

const lookKey = (look: ShownLook) => (changesPixels(look) ? JSON.stringify(look) : '')

export function withLook(bitmap: ImageBitmap, look: ShownLook): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No canvas')
  context.drawImage(bitmap, 0, 0)
  const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height)
  applyLook(pixels.data, 4, look, pixels.width)
  return createImageBitmap(pixels)
}

class Pictures {
  private readonly address: PhotoAddress
  private readonly files = new Map<string, Promise<Blob>>()
  private readonly sized = new Map<string, Kept>()
  private readonly best = new Map<string, Sized>()
  private onReady: () => void = () => {}
  private readonly asked = new Set<string>()
  private readonly awaited = new Set<string>()
  private used = 0

  constructor(address: PhotoAddress) {
    this.address = address
  }

  watch(work: () => void): () => void {
    this.onReady = work
    return () => {
      this.onReady = () => {}
    }
  }

  find(photo: Photo, item: PhotoItem, pixelsPerPoint: number, isShown = true): ImageBitmap | null {
    const [a, b] = item.picture
    const width = isAskedFor(Math.hypot(a, b) * pixelsPerPoint)
    const base = `${photo.fingerprint} ${lookKey(item.look)}`
    const key = `${base} ${width}`
    const found = this.sized.get(key)
    if (found) {
      this.sized.delete(key)
      this.sized.set(key, found)
      return found.bitmap
    }
    if (isShown) this.awaited.add(key)
    if (!this.asked.has(key)) {
      this.asked.add(key)
      const show = (made: Sized | null, name: string, of: string) => {
        if (!made) return
        this.keep(name, of, made)
        if (this.awaited.has(key)) this.onReady()
      }
      const plain = `${photo.fingerprint} `
      void this.make(photo, item.look, width, (small) => {
        if (!this.best.has(base) && !this.best.has(plain)) show(small, `${plain} small`, plain)
      }).then((made) => {
        show(made, key, base)
        this.awaited.delete(key)
      })
    }
    return this.best.get(base)?.bitmap ?? this.best.get(`${photo.fingerprint} `)?.bitmap ?? null
  }

  private keep(key: string, base: string, made: Sized): void {
    this.drop(key)
    this.sized.set(key, { ...made, base })
    this.used += bytesOf(made)
    if (made.width >= (this.best.get(base)?.width ?? 0)) this.best.set(base, made)
    for (const old of this.sized.keys()) {
      if (this.used <= roomInBytes || this.sized.size <= fewestKept) return
      this.drop(old)
    }
  }

  private drop(key: string): void {
    const old = this.sized.get(key)
    if (!old) return
    this.sized.delete(key)
    this.asked.delete(key)
    this.used -= bytesOf(old)
    if (this.best.get(old.base)?.bitmap === old.bitmap) this.best.delete(old.base)
  }

  private file(photo: Photo, kind: Kind): Promise<Blob> {
    const address = this.address(photo, kind)
    const known = this.files.get(address)
    if (known) return known
    const file = fetch(address).then((reply) => {
      if (!reply.ok) throw new Error(`No ${kind}`)
      return reply.blob()
    })
    this.files.set(address, file)
    for (const old of this.files.keys()) {
      if (this.files.size <= mostFiles) break
      this.files.delete(old)
    }
    return file
  }

  private async make(
    photo: Photo,
    look: ShownLook,
    width: number,
    onSmall: (small: Sized) => void,
  ): Promise<Sized | null> {
    try {
      const small = await this.file(photo, 'thumbnail').then(createImageBitmap)
      if (small.width < width) onSmall({ bitmap: small, width: small.width })
      const source =
        small.width >= width
          ? small
          : await this.file(photo, 'preview').then(createImageBitmap, () => small)
      const size = Math.min(width, source.width)
      const bitmap = await createImageBitmap(source, {
        resizeWidth: size,
        resizeHeight: Math.max(1, Math.round((size * source.height) / source.width)),
        resizeQuality: 'high',
      })
      if (source !== small) source.close()
      if (!changesPixels(look)) return { bitmap, width: size }
      const looked = await withLook(bitmap, look)
      bitmap.close()
      return { bitmap: looked, width: size }
    } catch {
      return null
    }
  }
}

export type FindPicture = (
  photo: Photo,
  item: PhotoItem,
  pixelsPerPoint: number,
  isShown?: boolean,
) => ImageBitmap | null

const finder =
  (pictures: Pictures): FindPicture =>
  (photo, item, pixelsPerPoint, isShown) =>
    pictures.find(photo, item, pixelsPerPoint, isShown)

export function usePictures(address: PhotoAddress): FindPicture {
  const [pictures] = useState(() => new Pictures((photo, kind) => address(photo, kind)))
  const [find, setFind] = useState(() => finder(pictures))
  useEffect(() => pictures.watch(() => setFind(() => finder(pictures))), [pictures])
  return find
}
