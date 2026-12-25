import type { ParagraphLook } from '@photobook/core'
import { decodeAs } from './decode.ts'
import { Draft, type ImportedText, type Marks, UnreadableText } from './draft.ts'

type Target =
  'text' | 'skipped' | 'fonts' | 'styles' | 'lists' | 'listChoices' | 'picture' | 'shape'
type State = {
  target: Target
  marks: Marks
  isHidden: boolean
  isDeleted: boolean
  font: number
  skipAfterCode: number
}
type Block = {
  align: ParagraphLook['align']
  style: number
  outline: number | null
  list: ParagraphLook['list'] | null
  listId: number | null
  listLevel: number
  isInTable: boolean
}
type Picture = { isKnown: boolean; hex: string; binary: Uint8Array | null }

const deepest = 2000
const charsets = new Map([
  [0, 'windows-1252'],
  [128, 'shift_jis'],
  [129, 'euc-kr'],
  [134, 'gbk'],
  [136, 'big5'],
  [161, 'windows-1253'],
  [162, 'windows-1254'],
  [163, 'windows-1258'],
  [177, 'windows-1255'],
  [178, 'windows-1256'],
  [186, 'windows-1257'],
  [204, 'windows-1251'],
  [222, 'windows-874'],
  [238, 'windows-1250'],
])
const codePages = new Map([
  [932, 'shift_jis'],
  [936, 'gbk'],
  [949, 'euc-kr'],
  [950, 'big5'],
  [10000, 'macintosh'],
  [65001, 'utf-8'],
])
const letters = new Map([
  ['tab', '\t'],
  ['line', '\n'],
  ['emdash', '—'],
  ['endash', '–'],
  ['lquote', '‘'],
  ['rquote', '’'],
  ['ldblquote', '“'],
  ['rdblquote', '”'],
  ['bullet', '•'],
  ['emspace', '\u2003'],
  ['enspace', '\u2002'],
  ['~', '\u00a0'],
  ['_', '\u2011'],
])
const aligns = new Map<string, ParagraphLook['align']>([
  ['ql', 'left'],
  ['qc', 'center'],
  ['qr', 'right'],
  ['qj', 'justify'],
])
const targets = new Map<string, Target>([
  ['fonttbl', 'fonts'],
  ['stylesheet', 'styles'],
  ['listtable', 'lists'],
  ['listoverridetable', 'listChoices'],
  ['pict', 'picture'],
  ['shppict', 'text'],
  ['shpinst', 'shape'],
  ['shpgrp', 'shape'],
  ['do', 'shape'],
  ['shprslt', 'skipped'],
  ['fldrslt', 'text'],
  ['colortbl', 'skipped'],
  ['info', 'skipped'],
  ['fldinst', 'skipped'],
  ['nonshppict', 'skipped'],
  ['listtext', 'skipped'],
  ['pntext', 'skipped'],
  ['objdata', 'skipped'],
  ['bkmkstart', 'skipped'],
  ['bkmkend', 'skipped'],
  ['xe', 'skipped'],
  ['tc', 'skipped'],
])
const skippedWithCount = new Map([
  ['footnote', 'notes'],
  ['annotation', 'comments'],
  ['header', 'headers'],
  ['headerl', 'headers'],
  ['headerr', 'headers'],
  ['headerf', 'headers'],
  ['footer', 'headers'],
  ['footerl', 'headers'],
  ['footerr', 'headers'],
  ['footerf', 'headers'],
  ['shptxt', 'textBoxes'],
  ['dptxbxtext', 'textBoxes'],
  ['mmath', 'equations'],
] as const)
const token = /([{}])|\\'([\da-f]{2})|\\([a-z]+)(-?\d{1,10})? ?|\\([^a-z])|([^\\{}]+)|\\/gi
const chunk = 8192

function latinOf(bytes: Uint8Array): string {
  const parts: string[] = []
  for (let at = 0; at < bytes.length; at += chunk)
    parts.push(String.fromCharCode(...bytes.subarray(at, at + chunk)))
  return parts.join('')
}

const bytesOf = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0))
const bytesFrom = (hex: string) =>
  Uint8Array.from({ length: hex.length >> 1 }, (_, at) =>
    Number.parseInt(hex.slice(2 * at, 2 * at + 2), 16),
  )
const plainBlock = (): Block => ({
  align: 'left',
  style: 0,
  outline: null,
  list: null,
  listId: null,
  listLevel: 0,
  isInTable: false,
})

class Reader {
  private readonly draft = new Draft()
  private readonly fonts = new Map<number, string>()
  private readonly styles = new Map<number, string>()
  private readonly lists = new Map<number, ParagraphLook['list'][]>()
  private readonly listChoices = new Map<number, number>()
  private codePage = 'windows-1252'
  private state: State = {
    target: 'text',
    marks: {},
    isHidden: false,
    isDeleted: false,
    font: -1,
    skipAfterCode: 1,
  }
  private readonly stack: State[] = []
  private block = plainBlock()
  private isInTable = false
  private toSkip = 0
  private isOptional = false
  private waiting: number[] = []
  private picture: Picture | null = null
  private isShapeEmpty = false
  private table = { font: -1, style: 0, name: '', levels: [] as ParagraphLook['list'][], id: 0 }

  read(source: string): ImportedText {
    token.lastIndex = 0
    for (let found = token.exec(source); found; found = token.exec(source)) {
      const [, brace, code, word, value, symbol, words] = found
      if (code !== undefined) {
        if (this.toSkip) this.toSkip--
        else this.waiting.push(Number.parseInt(code, 16))
        continue
      }
      this.sendWaiting()
      if (brace === '{') this.enter()
      else if (brace === '}') {
        if (!this.stack.length) break
        this.leave()
      } else if (word === 'bin') {
        const length = Math.max(0, Number(value ?? 0))
        const bytes = source.slice(token.lastIndex, token.lastIndex + length)
        if (this.picture && this.state.target === 'picture') this.picture.binary = bytesOf(bytes)
        token.lastIndex += length
      } else if (word !== undefined) this.control(word, value === undefined ? null : Number(value))
      else if (symbol !== undefined) this.symbol(symbol)
      else if (words !== undefined) this.words(words.replaceAll(/[\r\n]/g, ''))
    }
    this.sendWaiting()
    const { isInTable: _isInTable, ...kind } = this.kind()
    return this.draft.finish(kind)
  }

  private enter(): void {
    this.stack.push(this.state)
    this.state = { ...this.state }
    this.toSkip = 0
    if (this.stack.length > deepest) throw new UnreadableText('This file is nested too deeply')
  }

  private leave(): void {
    const { target } = this.state
    this.state = this.stack.pop()!
    this.toSkip = 0
    if (target === 'picture' && this.state.target !== 'picture') this.keepPicture()
    if (target === 'styles') this.keepName()
    if (target === 'shape' && this.state.target !== 'shape' && this.isShapeEmpty)
      this.draft.skip('drawings')
  }

  private sendWaiting(): void {
    if (!this.waiting.length) return
    const encoding = this.fonts.get(this.state.font) ?? this.codePage
    const bytes = Uint8Array.from(this.waiting)
    this.waiting = []
    this.words(decodeAs(encoding, bytes))
  }

  private words(text: string): void {
    const kept = this.toSkip ? text.slice(this.toSkip) : text
    this.toSkip = Math.max(0, this.toSkip - text.length)
    const { target, marks, isHidden, isDeleted } = this.state
    if (target === 'styles') this.table.name += kept
    else if (target === 'picture' && this.picture) this.picture.hex += kept.replaceAll(/\s/g, '')
    else if (target === 'text' && !isHidden && !isDeleted && !this.block.isInTable)
      this.draft.write(kept, marks)
  }

  private symbol(symbol: string): void {
    if (symbol === '*') {
      if (this.isOpen()) this.state.target = 'skipped'
      this.isOptional = true
    } else if (symbol === '\n' || symbol === '\r') this.endParagraph()
    else if ('\\{}'.includes(symbol)) this.words(symbol)
    else {
      const letter = letters.get(symbol)
      if (letter) this.words(letter)
    }
  }

  private control(word: string, value: number | null): void {
    const isOptional = this.isOptional
    this.isOptional = false
    const { state } = this
    const target = targets.get(word)
    const count = skippedWithCount.get(word as 'footnote')
    if (count && (this.isOpen() || isOptional)) {
      this.isShapeEmpty = false
      if (count !== 'headers') this.draft.skip(count)
      else this.draft.leftOut.headers = 1
    }
    if (count) state.target = 'skipped'
    else if (target) this.aim(target, isOptional)
    else if (state.target === 'fonts') this.readFont(word, value)
    else if (state.target === 'styles') {
      if (word === 's') this.table.style = value ?? 0
      if (word === 'cs' || word === 'ts') this.table.style = -1
      if (word === 'u') this.unicode(value ?? 0)
    } else if (state.target === 'lists' || state.target === 'listChoices')
      this.readList(word, value)
    else if (state.target === 'picture') {
      if (/^(?:png|jpeg)blip$/.test(word) && this.picture) this.picture.isKnown = true
    } else if (state.target === 'text' || word.startsWith('pnlvl')) this.textControl(word, value)
  }

  private isOpen(): boolean {
    return this.state.target === 'text' || this.state.target === 'shape'
  }

  private aim(target: Target, isOptional: boolean): void {
    const before = this.stack.at(-1)?.target
    if (isOptional && before) this.state.target = before
    const isInShape = this.state.target === 'shape'
    if (!this.isOpen() || (isInShape && target !== 'picture' && target !== 'skipped')) return
    this.state.target = target
    if (target === 'shape') this.isShapeEmpty = true
    if (target === 'picture') this.picture = { isKnown: false, hex: '', binary: null }
  }

  private readFont(word: string, value: number | null): void {
    if (word === 'f') this.table.font = value ?? 0
    const encoding = word === 'fcharset' ? charsets.get(value ?? 0) : undefined
    if (encoding) this.fonts.set(this.table.font, encoding)
  }

  private readList(word: string, value: number | null): void {
    const { table } = this
    if (word === 'list') table.levels = []
    else if (word === 'levelnfc') {
      table.levels.push(value === 23 ? 'bullet' : value === 255 ? 'none' : 'number')
    } else if (word === 'listid') {
      if (this.state.target === 'lists') this.lists.set(value ?? 0, table.levels)
      table.id = value ?? 0
    } else if (word === 'ls') this.listChoices.set(value ?? 0, table.id)
  }

  private keepName(): void {
    const name = this.table.name.replace(/;$/, '').trim().toLowerCase()
    if (name) this.styles.set(this.table.style, name)
    this.table.name = ''
    this.table.style = 0
  }

  private textControl(word: string, value: number | null): void {
    const { state, block } = this
    const isOn = value !== 0
    const mark = (marks: Marks) => {
      state.marks = { ...state.marks, ...marks }
    }
    const letter = letters.get(word)
    const align = aligns.get(word)
    if (letter) this.words(letter)
    else if (align) block.align = align
    else if (word === 'b') mark({ bold: isOn })
    else if (word === 'i') mark({ italic: isOn })
    else if (word === 'ul') mark({ underline: isOn })
    else if (word === 'ulnone') mark({ underline: false })
    else if (word === 'caps') mark({ capitals: isOn })
    else if (word === 'super') mark({ baseline: isOn ? 'raised' : 'normal' })
    else if (word === 'sub') mark({ baseline: isOn ? 'lowered' : 'normal' })
    else if (word === 'nosupersub') mark({ baseline: 'normal' })
    else if (word === 'plain') {
      state.marks = {}
      state.isHidden = false
    } else if (word === 'v') state.isHidden = isOn
    else if (word === 'deleted') {
      state.isDeleted = isOn
      if (isOn) this.draft.skip('deleted')
    } else if (word === 'f') state.font = value ?? 0
    else if (word === 'uc') state.skipAfterCode = Math.max(0, value ?? 1)
    else if (word === 'u') this.unicode(value ?? 0)
    else if (word === 'ansicpg')
      this.codePage = codePages.get(value ?? 0) ?? this.windowsPage(value)
    else if (word === 'mac') this.codePage = 'macintosh'
    else if (word === 'pard') this.block = plainBlock()
    else if (word === 's') block.style = value ?? 0
    else if (word === 'outlinelevel') block.outline = value
    else if (word === 'ls') block.listId = value
    else if (word === 'ilvl') block.listLevel = value ?? 0
    else if (word === 'pnlvlblt') block.list = 'bullet'
    else if (word === 'pnlvlbody') block.list = 'number'
    else if (word === 'intbl') block.isInTable = true
    else if (word === 'row') this.countTable()
    else if (word === 'par' || word === 'sect') this.endParagraph()
    else if (word === 'page' || word === 'pagebb') this.draft.startPage()
  }

  private windowsPage(value: number | null): string {
    return value !== null && ((value >= 1250 && value <= 1258) || value === 874)
      ? `windows-${value}`
      : this.codePage
  }

  private unicode(value: number): void {
    this.words(String.fromCharCode(value & 0xffff))
    this.toSkip = this.state.skipAfterCode
  }

  private kind() {
    const { align, style, outline, list, listId, listLevel, isInTable } = this.block
    const name = this.styles.get(style) ?? ''
    const own = /^heading (\d)$/.exec(name)?.[1]
    const level = outline ?? (own ? Number(own) - 1 : null)
    const styleId = level === null && /^(?:title|subtitle|quote)$/.test(name) ? name : undefined
    const levels = this.lists.get(this.listChoices.get(listId ?? 0) ?? 0)
    return {
      isInTable,
      level,
      ...(styleId && { styleId }),
      ...(level === null && !styleId && { align }),
      list: level === null ? (list ?? levels?.[listLevel] ?? ('none' as const)) : ('none' as const),
    }
  }

  private endParagraph(): void {
    if (this.state.target !== 'text') return
    const { isInTable, ...kind } = this.kind()
    if (isInTable) {
      this.countTable()
      return
    }
    this.draft.endParagraph(kind)
    this.isInTable = false
  }

  private countTable(): void {
    if (!this.isInTable) this.draft.skip('tables')
    this.isInTable = true
  }

  private keepPicture(): void {
    const { picture } = this
    this.picture = null
    this.isShapeEmpty = false
    if (!picture || this.block.isInTable) return
    if (picture.isKnown) {
      const bytes = picture.binary ?? bytesFrom(picture.hex)
      if (bytes.length) this.draft.addPicture(bytes)
    } else this.draft.skip('pictures')
  }
}

export function readRtf(bytes: Uint8Array): ImportedText {
  const source = latinOf(bytes)
  if (!source.startsWith('{\\rtf')) throw new UnreadableText('This is not an RTF file')
  return new Reader().read(source)
}
