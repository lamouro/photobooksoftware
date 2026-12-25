import type { Color } from '@photobook/core'

declare const DecompressionStream: new (format: 'gzip') => object
declare const Response: new (body: unknown) => {
  body: { pipeThrough(change: object): unknown }
  text(): Promise<string>
}

export type EmojiPart = {
  color: Color
  stroke: number | null
  path: [command: string, ...values: number[]][]
}

export const emojiFile = 'emoji/emoji.txt.gz'

const drawnInColor = /\p{Emoji_Presentation}|\ufe0f/u

export const wantsPicture = (text: string): boolean => drawnInColor.test(text)
export const mayHoldEmoji = (text: string): boolean =>
  /\p{Extended_Pictographic}|\ufe0f/u.test(text)

const codesOf = (text: string) =>
  Array.from(text, (part) => part.codePointAt(0) ?? 0)
    .filter((code) => code !== 0xfe0f)
    .map((code) => code.toString(16).padStart(4, '0'))
    .join('-')

function readPart(line: string): EmojiPart {
  const [hex = '', stroke = '', ...rest] = line.split(' ')
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
  return {
    color: { space: 'rgb', r, g, b },
    stroke: stroke ? Number(stroke) : null,
    path: Array.from(rest.join(' ').matchAll(/([MLCZ])([^MLCZ]*)/g), ([, command = '', values]) => [
      command,
      ...(values ? values.split(' ').map(Number) : []),
    ]),
  }
}

export class EmojiPictures {
  readonly #lines: Map<string, string>
  readonly #known = new Map<string, EmojiPart[] | null>()

  constructor(words: string) {
    this.#lines = new Map(
      words.split('\n').map((line) => {
        const end = line.indexOf('|')
        return [line.slice(0, end), line.slice(end + 1)]
      }),
    )
  }

  static async read(bytes: Uint8Array): Promise<EmojiPictures> {
    const open = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
    return new EmojiPictures(await new Response(open).text())
  }

  find(text: string): EmojiPart[] | null {
    const codes = codesOf(text)
    const known = this.#known.get(codes)
    if (known !== undefined) return known
    const found = this.#lines.get(codes)?.split('|').map(readPart) ?? null
    this.#known.set(codes, found)
    return found
  }
}
