import type { Id, Story, TextLook, TextStyle } from '@photobook/core'
import { create, type Font } from 'fontkit'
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
  readonly faces: FontFace[]
  readonly #bytes = new Map<string, Uint8Array>()
  readonly #choices = new Map<string, FontFace[]>()
  readonly #fonts = new Map<string, Font>()

  constructor(faces: FontFace[] = bundledFaces) {
    this.faces = faces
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

  async load(
    styles: Record<Id, TextStyle>,
    stories: Iterable<Story>,
    read: ReadFont,
  ): Promise<void> {
    const wanted = new Map<string, FontFace>()
    const want = (look: FaceChoice) => {
      for (const face of this.choices(look)) wanted.set(face.file, face)
    }
    for (const { text } of Object.values(styles)) want(text)
    for (const story of stories) {
      for (const { styleId, runs } of story.paragraphs) {
        const style = styles[styleId]
        if (style) for (const { look } of runs) want({ ...style.text, ...look })
      }
    }
    await Promise.all(
      [...wanted.values()]
        .filter(({ file }) => !this.#bytes.has(file))
        .map(async (face) => this.add(face, await read(face.file))),
    )
  }
}
