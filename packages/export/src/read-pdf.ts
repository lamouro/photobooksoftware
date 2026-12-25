import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

export type Dictionary = { [key: string]: Value }
export type Value =
  | null
  | boolean
  | number
  | string
  | { reference: number }
  | { text: string }
  | Value[]
  | { dictionary: Dictionary }
export type Command = { command: string; values: Value[]; end: number }
export type PdfObject = { value: Value; stream: Buffer | null }

const token =
  /\s*(?:%[^\n\r]*(?:[\n\r]\s*|$))*(<<|>>|\[|\]|\/[^\s<>[\]()/%{}]*|<[\da-fA-F\s]*>|\(|[^\s<>[\]()/%{}]+)/y
const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }
const constants: Record<string, null | boolean> = { null: null, true: true, false: false }

function* commandsIn(text: string): Generator<Command> {
  let at = 0
  const stack: Value[][] = [[]]
  const top = () => stack.at(-1) ?? []
  const string = () => {
    let result = ''
    for (let depth = 1; at < text.length; at++) {
      const character = text[at] ?? ''
      if (character === '\\') {
        const next = text[++at] ?? ''
        result += escapes[next] ?? next
        continue
      }
      depth += Number(character === '(') - Number(character === ')')
      if (!depth) break
      result += character
    }
    at++
    return result
  }
  for (;;) {
    token.lastIndex = at
    const [, part = ''] = token.exec(text) ?? []
    if (!part) return
    at = token.lastIndex
    if (part === '<<' || part === '[') stack.push([])
    else if (part === '>>' || part === ']') {
      const list = stack.pop() ?? []
      if (part === ']') top().push(list)
      else {
        const dictionary: Dictionary = {}
        for (let index = 0; index < list.length; index += 2) {
          const key = list[index]
          if (typeof key === 'string') dictionary[key.slice(1)] = list[index + 1] ?? null
        }
        top().push({ dictionary })
      }
    } else if (part === '(') top().push({ text: string() })
    else if (part.startsWith('<')) {
      top().push({ text: Buffer.from(part.replaceAll(/[<>\s]/g, ''), 'hex').toString('latin1') })
    } else if (part.startsWith('/')) top().push(part)
    else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(part)) top().push(Number(part))
    else if (part in constants) top().push(constants[part] ?? null)
    else if (part === 'R') {
      const [reference] = top().splice(-2)
      top().push({ reference: Number(reference) })
    } else {
      yield { command: part, values: top().splice(0), end: at }
    }
  }
}

export const readCommands = (content: Buffer): Iterable<Command> =>
  commandsIn(content.toString('latin1'))

export class PdfFile {
  readonly #file: number
  readonly #offsets: number[]
  readonly #ends: number[]
  readonly trailer: Dictionary
  readonly header: string

  constructor(path: string) {
    this.#file = openSync(path, 'r')
    try {
      const { size } = fstatSync(this.#file)
      this.header = this.#read(0, 8).toString('latin1')
      const tail = this.#read(Math.max(0, size - 64), Math.min(64, size)).toString('latin1')
      const start = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail)?.[1])
      if (!(start < size)) throw new Error('The PDF has no end')
      const table = this.#read(start, size - start).toString('latin1')
      this.#offsets = Array.from(table.matchAll(/^(\d{10}) \d{5} [nf]/gm), ([, at]) => Number(at))
      this.#ends = [...this.#offsets.slice(1), start].toSorted((a, b) => a - b)
      const [found] = commandsIn(table.slice(table.indexOf('trailer') + 'trailer'.length))
      this.trailer = this.entries(found?.values[0] ?? null)
    } catch (error) {
      this.close()
      throw error
    }
  }

  #read(at: number, length: number): Buffer {
    const bytes = Buffer.alloc(length)
    let done = 0
    while (done < length) {
      const count = readSync(this.#file, bytes, done, length - done, at + done)
      if (!count) throw new Error('The PDF ends too early')
      done += count
    }
    return bytes
  }

  object(id: number): PdfObject {
    const at = this.#offsets[id] ?? 0
    const end = this.#ends.find((each) => each > at) ?? at
    const bytes = this.#read(at, end - at)
    const text = bytes.toString('latin1', 0, 1_048_576)
    for (const { command, values, end: after } of commandsIn(text)) {
      if (command === 'obj') continue
      const [value = null] = values
      if (command !== 'stream') return { value, stream: null }
      const { Length = 0, Filter } = this.entries(value)
      const from = after + (text[after] === '\r' ? 2 : 1)
      const data = bytes.subarray(from, from + Number(Length))
      return { value, stream: Filter === '/FlateDecode' ? inflateSync(data) : data }
    }
    throw new Error('The PDF has a broken object')
  }

  value(value: Value | undefined): Value {
    return value && typeof value === 'object' && 'reference' in value
      ? this.object(value.reference).value
      : (value ?? null)
  }

  entries(value: Value | undefined): Dictionary {
    const found = this.value(value)
    return found && typeof found === 'object' && 'dictionary' in found ? found.dictionary : {}
  }

  list(value: Value | undefined): Value[] {
    const found = this.value(value)
    return Array.isArray(found) ? found : []
  }

  stream(value: Value | undefined): Buffer {
    const found =
      value && typeof value === 'object' && 'reference' in value && this.object(value.reference)
    if (!found || !found.stream) throw new Error('The PDF has no such part')
    return found.stream
  }

  close(): void {
    closeSync(this.#file)
  }
}
