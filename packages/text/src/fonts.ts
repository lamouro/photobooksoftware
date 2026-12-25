import type { Id, Story, TextLook, TextStyle } from '@photobook/core'
import { create, type Font } from 'fontkit'
import { emojiFile, type EmojiPart, EmojiPictures, mayHoldEmoji } from './emoji.ts'
import { bundledFaces, type FontFace } from './faces.ts'

const fallbackFamilies = ['Lato', 'Cardo', 'IBM Plex Mono']

type FaceChoice = Pick<TextLook, 'family' | 'weight' | 'italic'>
type ReadFont = (file: string) => Promise<Uint8Array>

function nearest(faces: FontFace[], { weight, italic }: FaceChoice): FontFace | undefined {
  const slanted = faces.filter((face) => face.italic === italic)
  const lighterFirst = weight < 450
  const distance = (face: FontFace) =>
    Math.abs(face.weight - weight) * 2 + Number(face.weight < weight !== lighterFirst)
  return (slanted.length ? slanted : faces).toSorted((a, b) => distance(a) - distance(b))[0]
}

export class Fonts {
  #faces: FontFace[]
  #emoji: EmojiPictures | null = null
  #version = 0
  readonly #bytes = new Map<string, Uint8Array>()
  readonly #choices = new Map<string, FontFace[]>()
  readonly #fonts = new Map<string, Font>()

  constructor(faces: FontFace[] = bundledFaces) {
    this.#faces = faces
  }

  get faces(): FontFace[] {
    return this.#faces
  }

  get version(): number {
    return this.#version
  }

  use(faces: FontFace[]): void {
    this.#version++
    this.#faces = faces
    this.#choices.clear()
  }

  has(family: string): boolean {
    return this.faces.some((face) => face.family === family)
  }

  choices(look: FaceChoice): FontFace[] {
    const key = `${look.family}|${look.weight}|${look.italic}`
    const known = this.#choices.get(key)
    if (known) return known
    const choices = [look.family, ...fallbackFamilies].flatMap(
      (family) =>
        nearest(
          this.faces.filter((face) => face.family === family),
          look,
        ) ?? [],
    )
    this.#choices.set(key, choices)
    return choices
  }

  add(face: FontFace, bytes: Uint8Array): void {
    this.#bytes.set(face.file, bytes)
  }

  bytes(face: FontFace): Uint8Array {
    const bytes = this.#bytes.get(face.file)
    if (!bytes) throw new Error(`The font ${face.family} ${face.weight} is not loaded`)
    return bytes
  }

  font(face: FontFace): Font {
    const known = this.#fonts.get(face.file)
    if (known) return known
    const font = create(this.bytes(face))
    if (!('layout' in font)) throw new Error(`${face.file} holds several fonts`)
    this.#fonts.set(face.file, font)
    return font
  }

  emoji(text: string): EmojiPart[] | null {
    return this.#emoji?.find(text) ?? null
  }

  #missing(styles: Record<Id, TextStyle>, stories: Iterable<Story>) {
    const wanted = new Map<string, FontFace>()
    let wantsEmoji = false
    const want = (look: FaceChoice) => {
      for (const face of this.choices(look)) wanted.set(face.file, face)
    }
    for (const { text } of Object.values(styles)) want(text)
    for (const story of stories) {
      for (const { styleId, runs } of story.paragraphs) {
        const style = styles[styleId]
        for (const run of runs) {
          if (style && run.look) want({ ...style.text, ...run.look })
          wantsEmoji ||= 'field' in run || mayHoldEmoji(run.text)
        }
      }
    }
    return {
      faces: [...wanted.values()].filter(({ file }) => !this.#bytes.has(file)),
      emoji: wantsEmoji && !this.#emoji,
    }
  }

  isReady(styles: Record<Id, TextStyle>, stories: Iterable<Story>): boolean {
    const { faces, emoji } = this.#missing(styles, stories)
    return !faces.length && !emoji
  }

  async load(
    styles: Record<Id, TextStyle>,
    stories: Iterable<Story>,
    read: ReadFont,
  ): Promise<void> {
    const { faces, emoji } = this.#missing(styles, stories)
    const broken: FontFace[] = []
    await Promise.all([
      ...faces.map(async (face) => {
        try {
          this.add(face, await read(face.file))
          this.font(face)
        } catch (error) {
          if (bundledFaces.includes(face)) throw error
          broken.push(face)
        }
      }),
      emoji &&
        read(emojiFile)
          .then((bytes) => EmojiPictures.read(bytes))
          .then((pictures) => {
            this.#emoji = pictures
            this.#version++
          }),
    ])
    if (!broken.length) return
    this.use(this.faces.filter((face) => !broken.includes(face)))
    await this.load(styles, stories, read)
  }
}
