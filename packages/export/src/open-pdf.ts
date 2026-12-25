import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { type Command, type Dictionary, readCommands, type Value } from './read-pdf.ts'
import { TooComplex, unpackers } from './unpack.ts'

type Stored = { value: Value; start: number | null; data: Buffer }
export type PdfPage = { dictionary: Dictionary; inherited: Dictionary }

const largestFile = 1024 ** 3
const mostUnpacked = 1024 ** 3
const mostObjects = 2_000_000
const mostPages = 10_000
const longestValue = 32 * 1024 ** 2
const firstLook = 2048
const passedDown = ['Resources', 'MediaBox', 'CropBox', 'Rotate']

export class NotReadable extends Error {}

const isRoot = ({ Pages }: Dictionary) => Pages !== undefined
const isReference = (value: Value | undefined): value is { reference: number } =>
  typeof value === 'object' && value !== null && 'reference' in value

function readAll(path: string): Buffer {
  const file = openSync(path, 'r')
  try {
    const { size } = fstatSync(file)
    if (size > largestFile) throw new TooComplex('The file is too large')
    const bytes = Buffer.allocUnsafe(size)
    let done = 0
    while (done < size) {
      const count = readSync(file, bytes, done, Math.min(size - done, 2 ** 30), done)
      if (!count) break
      done += count
    }
    return bytes.subarray(0, done)
  } finally {
    closeSync(file)
  }
}

export class OpenPdf {
  readonly #objects = new Map<number, Stored>()
  readonly #trailers: Dictionary[] = []
  readonly isComplete: boolean
  readonly size: number
  #unpacked = 0

  constructor(path: string) {
    const bytes = readAll(path)
    if (!bytes.subarray(0, 1024).includes('%PDF-')) throw new NotReadable('This is not a PDF')
    this.size = bytes.length
    this.isComplete = bytes.subarray(-1024).includes('%%EOF')
    this.#scan(bytes)
  }

  #scan(bytes: Buffer): void {
    let trailer = bytes.indexOf('trailer')
    for (let at = bytes.indexOf('obj'); at >= 0; at = bytes.indexOf('obj', at)) {
      for (; trailer >= 0 && trailer < at; trailer = bytes.indexOf('trailer', trailer + 1)) {
        this.#keepTrailer(this.#valueAt(bytes, trailer + 'trailer'.length)?.values[0])
      }
      const before = bytes.toString('latin1', Math.max(0, at - 24), at)
      at += 'obj'.length
      const id = /(\d+)\s+\d+\s+$/.exec(before)?.[1]
      const found = id && this.#valueAt(bytes, at)
      if (!found) continue
      const { command, values, end } = found
      const [value = null] = values
      const isStream = command === 'stream'
      const start = isStream ? at + end + (bytes[at + end] === 13 ? 2 : 1) : null
      at += end
      if (start !== null) at = this.#endOf(bytes, start, value)
      this.#keep(Number(id), { value, start, data: bytes.subarray(start ?? 0, at) })
    }
    for (; trailer >= 0; trailer = bytes.indexOf('trailer', trailer + 1)) {
      this.#keepTrailer(this.#valueAt(bytes, trailer + 'trailer'.length)?.values[0])
    }
  }

  #valueAt(bytes: Buffer, at: number): Command | undefined {
    for (let length = firstLook; ; length *= 8) {
      const [found] = readCommands(bytes.subarray(at, at + length))
      const isCut = !found || found.end > length - 16
      if (!isCut || at + length >= bytes.length || length > longestValue) return found
    }
  }

  #endOf(bytes: Buffer, start: number, value: Value): number {
    const { Length } = this.entries(value)
    const end = start + (typeof Length === 'number' ? Length : -1)
    const isRight =
      end >= start && /^\s*endstream/.test(bytes.toString('latin1', end, Math.max(0, end) + 14))
    const found = isRight ? end : bytes.indexOf('endstream', start)
    return found < 0 ? bytes.length : found
  }

  #keep(id: number, stored: Stored): void {
    if (this.#objects.size >= mostObjects) throw new TooComplex('There are too many parts')
    this.#objects.set(id, stored)
    if (stored.start === null) return
    const about = this.entries(stored.value)
    if (about.Type === '/XRef') this.#keepTrailer(stored.value)
    if (about.Type !== '/ObjStm') return
    const text = this.#unpack(about, stored.data)
    if (!text) return
    const first = Number(about.First)
    const numbers = text.toString('latin1', 0, first).trim().split(/\s+/).map(Number)
    for (let index = 0; index + 1 < numbers.length; index += 2) {
      const from = first + (numbers[index + 1] ?? 0)
      const next = numbers[index + 3]
      const part = text.subarray(from, next === undefined ? undefined : first + next)
      const [inside] = readCommands(Buffer.concat([part, Buffer.from(' endobj ')]))
      const value = inside?.values[0] ?? null
      this.#keep(numbers[index] ?? 0, { value, start: null, data: part })
    }
  }

  #keepTrailer(value: Value | undefined): void {
    this.#trailers.push(this.entries(value))
  }

  #filters(about: Dictionary): Value[] {
    return [this.value(about.Filter)].flat().map((filter) => this.value(filter))
  }

  #unpack(about: Dictionary, data: Buffer, last?: string): Buffer | null {
    const filters = this.#filters(about).filter((filter) => filter !== null)
    const choices = [this.value(about.DecodeParms)].flat()
    if (choices.some((each) => Number(this.value(this.entries(each).Predictor)) > 1)) return null
    let bytes = data
    for (const [index, filter] of filters.entries()) {
      if (filter === last && index === filters.length - 1) break
      const unpack = typeof filter === 'string' && unpackers.get(filter)
      const unpacked = unpack && (bytes.length ? unpack(bytes) : bytes)
      if (!unpacked) return null
      bytes = unpacked
      this.#unpacked += bytes.length
      if (this.#unpacked > mostUnpacked) throw new TooComplex('The parts are too large')
    }
    return bytes
  }

  get isLocked(): boolean {
    return this.#trailers.some(({ Encrypt }) => Encrypt)
  }

  get root(): Dictionary {
    const roots = this.#trailers.flatMap(({ Root }) => (Root ? [this.entries(Root)] : []))
    const found = roots.findLast(isRoot)
    if (found) return found
    for (const { value } of this.#objects.values()) {
      const entries = this.entries(value)
      if (entries.Type === '/Catalog' && isRoot(entries)) return entries
    }
    throw new NotReadable('The PDF has no pages')
  }

  value(value: Value | undefined): Value {
    let found = value
    for (let step = 0; isReference(found) && step < 32; step++) {
      found = this.#objects.get(found.reference)?.value
    }
    return isReference(found) ? null : (found ?? null)
  }

  entries(value: Value | undefined): Dictionary {
    const found = this.value(value)
    return found && typeof found === 'object' && 'dictionary' in found ? found.dictionary : {}
  }

  list(value: Value | undefined): Value[] {
    const found = this.value(value)
    return Array.isArray(found) ? found : []
  }

  numbers(value: Value | undefined): number[] {
    return this.list(value).map((each) => Number(this.value(each)))
  }

  stream(value: Value | undefined, last?: string): Buffer | null {
    const stored = isReference(value) ? this.#objects.get(value.reference) : undefined
    if (!stored || stored.start === null) return null
    return this.#unpack(this.entries(stored.value), stored.data, last)
  }

  isPacked(value: Value | undefined, how: string): boolean {
    return this.#filters(this.entries(value)).includes(how)
  }

  pages(): { pages: PdfPage[]; isWhole: boolean } {
    const pages: PdfPage[] = []
    const seen = new Set<number>()
    let isWhole = true
    const waiting: { node: Value; inherited: Dictionary }[] = [
      { node: this.root.Pages ?? null, inherited: {} },
    ]
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const { node, inherited } = next
      const isNew = isReference(node) && !seen.has(node.reference)
      const dictionary = this.entries(node)
      if (!isNew || !Object.keys(dictionary).length) {
        isWhole = false
        continue
      }
      seen.add(node.reference)
      const own = Object.entries(dictionary).filter(([key]) => passedDown.includes(key))
      const passed = { ...inherited, ...Object.fromEntries(own) }
      if (dictionary.Kids === undefined) pages.push({ dictionary, inherited: passed })
      else {
        const kids = this.list(dictionary.Kids)
        waiting.push(...kids.toReversed().map((kid) => ({ node: kid, inherited: passed })))
      }
      if (pages.length > mostPages) throw new TooComplex('There are too many pages')
    }
    return { pages, isWhole }
  }
}
