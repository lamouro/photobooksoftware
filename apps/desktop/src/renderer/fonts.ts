import type { Book, Story } from '@photobook/core'
import { bundledFaces, Fonts } from '@photobook/text'

type Text = { styles: Book['styles']; stories: Book['stories'] | Story[] }

export const fonts = new Fonts()
let isListed = false
let listing: Promise<void> | null = null

export const listFonts = (): Promise<void> =>
  (listing ??= window.editing
    .fonts()
    .catch(() => [])
    .then((faces) => {
      fonts.use([...bundledFaces, ...faces])
      isListed = true
    }))

export async function readFont(file: string): Promise<Uint8Array> {
  const reply = await fetch(`/fonts/${file}`)
  if (!reply.ok) throw new Error(`${file} is not in the app`)
  return new Uint8Array(await reply.arrayBuffer())
}

export const areFontsReady = ({ styles, stories }: Text): boolean =>
  isListed && fonts.isReady(styles, Object.values(stories))

export async function loadFonts({ styles, stories }: Text): Promise<void> {
  await listFonts()
  await fonts.load(styles, Object.values(stories), readFont)
}
