import { type ImportedText, type LeftOut, TooMuchText, UnreadableText } from './draft.ts'
import { readPlain } from './plain.ts'
import { readRtf } from './rtf.ts'
import { readWord } from './word.ts'

export { TooMuchText }
export type { ImportedText, LeftOut }
export type TextFile =
  { kind: 'word'; parts: Record<string, Uint8Array> } | { kind: 'rtf' | 'plain'; bytes: Uint8Array }

export function readText(file: TextFile): ImportedText {
  const found =
    file.kind === 'word'
      ? readWord(file.parts)
      : file.kind === 'rtf'
        ? readRtf(file.bytes)
        : readPlain(file.bytes)
  if (!found.paragraphs.length) throw new UnreadableText('There is no text in this file')
  return found
}
