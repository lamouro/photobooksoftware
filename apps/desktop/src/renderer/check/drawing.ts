import type { Book, Id, Photo } from '@photobook/core'
import type { Fonts } from '@photobook/text'

export const photoAddress = (
  sessionId: Id,
  { fingerprint }: Pick<Photo, 'fingerprint'>,
  kind: 'thumbnail' | 'preview',
): string => `/photos/${sessionId}/${fingerprint}/${kind}`

async function readFont(file: string): Promise<Uint8Array> {
  const reply = await fetch(`/fonts/${file}`)
  if (!reply.ok) throw new Error(`${file} is not in the app`)
  return new Uint8Array(await reply.arrayBuffer())
}

export const loadFonts = (fonts: Fonts, { styles, stories }: Book): Promise<void> =>
  fonts.load(styles, Object.values(stories), readFont)

export function newCanvas(width: number, height: number) {
  const canvas = new OffscreenCanvas(Math.max(1, width), Math.max(1, height))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No canvas')
  return { canvas, context }
}
