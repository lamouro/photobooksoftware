import { decodeAs } from './decode.ts'
import { Draft, type ImportedText } from './draft.ts'

const marks: [encoding: string, bytes: number[]][] = [
  ['utf-8', [0xef, 0xbb, 0xbf]],
  ['utf-16le', [0xff, 0xfe]],
  ['utf-16be', [0xfe, 0xff]],
]
const number = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve'
const numbered = new RegExp(`^(?:chapter|part|book) (?:\\d+|[ivxlc]+|${number})\\b.{0,80}$`, 'i')
const named =
  /^(?:prologue|epilogue|preface|foreword|introduction|afterword|acknowledge?ments|appendix)$/i
const [narrowest, widest] = [40, 100]
const mostlyWrapped = 0.8

function decode(bytes: Uint8Array): string {
  const found = marks.find(([, mark]) => mark.every((byte, index) => bytes[index] === byte))
  if (found) return decodeAs(found[0], bytes)
  try {
    return decodeAs('utf-8', bytes, true)
  } catch {
    return decodeAs('windows-1252', bytes)
  }
}

function isHardWrapped(blocks: string[][]): boolean {
  const inner = blocks.flatMap((lines) => lines.slice(0, -1))
  const wrapped = inner.filter(({ length }) => length >= narrowest && length <= widest)
  return blocks.length > 1 && wrapped.length > 2 && wrapped.length >= inner.length * mostlyWrapped
}

export function readPlain(bytes: Uint8Array): ImportedText {
  const draft = new Draft()
  const pages = decode(bytes)
    .replaceAll(/\r\n?|[\u2028\u2029]/g, '\n')
    .split('\f')
    .map((page) =>
      page
        .split(/\n[ \t]*(?:\n[ \t]*)*\n/)
        .map((block) =>
          block
            .split('\n')
            .map((line) => line.trimEnd())
            .filter(Boolean),
        )
        .filter((lines) => lines.length),
    )
  const isWrapped = isHardWrapped(pages.flat())
  for (const [index, blocks] of pages.entries()) {
    if (index) draft.startPage()
    for (const lines of blocks) {
      for (const line of isWrapped ? [lines.map((each) => each.trim()).join(' ')] : lines) {
        const isHeading = numbered.test(line.trim()) || named.test(line.trim())
        draft.write(isHeading ? line.trim() : line)
        draft.endParagraph(isHeading ? { level: 0 } : {})
      }
    }
  }
  return draft.finish()
}
