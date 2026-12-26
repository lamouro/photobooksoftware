import type { ParagraphLook } from '@photobook/core'
import { Draft, type ImportedText, type LeftOut, type Marks, UnreadableText } from './draft.ts'
import { symbolLetter } from './symbols.ts'
import { child, findIn, nodesIn, readXml, wordsIn, type XmlNode } from './xml.ts'

type Parts = Record<string, Uint8Array>
type Relation = { target: string; isExternal: boolean; type: string }
type Optional<T> = { [K in keyof T]?: T[K] | undefined }
type RunLook = Optional<{
  isHidden: boolean
  bold: boolean
  italic: boolean
  underline: boolean
  capitals: boolean
  raised: string
}>
type BlockLook = Optional<{
  isContents: boolean
  outline: string
  heading: string
  styleId: string
  align: string
  newPage: boolean
  list: XmlNode
}>
type Style = { block: BlockLook; run: RunLook; from: string }
type List = ParagraphLook['list']
type Sources = {
  parts: Parts
  relations: Map<string, Relation>
  styles: Map<string, Style>
  lists: Map<string, Map<string, List>>
}

const aligns = new Map<string, ParagraphLook['align']>(
  Object.entries({
    left: 'left',
    start: 'left',
    center: 'center',
    right: 'right',
    end: 'right',
    both: 'justify',
  }),
)
const styleNames = new Map<string, string>(
  Object.entries({
    title: 'title',
    subtitle: 'subtitle',
    quote: 'quote',
    'intense quote': 'quote',
    caption: 'caption',
  }),
)
const passedThrough = new Set([
  'w:hyperlink',
  'w:ins',
  'w:moveTo',
  'w:smartTag',
  'w:customXml',
  'w:sdtContent',
  'w:fldSimple',
  'w:dir',
  'w:bdo',
])
const counted = new Map<string, LeftOut>(
  Object.entries({
    'w:del': 'deleted',
    'm:oMath': 'equations',
    'm:oMathPara': 'equations',
    'w:footnoteReference': 'notes',
    'w:endnoteReference': 'notes',
    'w:commentReference': 'comments',
  }),
)
const letters = new Map<string, string>(
  Object.entries({
    'w:tab': '\t',
    'w:ptab': '\t',
    'w:cr': '\n',
    'w:noBreakHyphen': '\u2011',
  }),
)

const longestChain = 64
const symbolFrom = 0xf000

const valueOf = (node: XmlNode | undefined): string | undefined => node?.attributes['w:val']

function flag(look: XmlNode | undefined, name: string): boolean | undefined {
  const node = child(look, name)
  return node && !/^(?:0|false|off|none)$/.test(valueOf(node) ?? '')
}

const runLookOf = (node: XmlNode | undefined): RunLook =>
  node
    ? {
        isHidden: flag(node, 'w:vanish'),
        bold: flag(node, 'w:b'),
        italic: flag(node, 'w:i'),
        underline: flag(node, 'w:u'),
        capitals: flag(node, 'w:caps'),
        raised: valueOf(child(node, 'w:vertAlign')),
      }
    : {}

const blockLookOf = (node: XmlNode | undefined): BlockLook => ({
  outline: valueOf(child(node, 'w:outlineLvl')),
  align: valueOf(child(node, 'w:jc')),
  newPage: flag(node, 'w:pageBreakBefore'),
  list: child(node, 'w:numPr'),
})

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)

function resolved(folder: string, target: string): string {
  const steps: string[] = []
  const whole = target.startsWith('/') ? target : folder + target
  for (const step of whole.split('/')) {
    if (step === '..') steps.pop()
    else if (step && step !== '.') steps.push(step)
  }
  return steps.join('/')
}

function relationsOf(parts: Parts, path: string): Map<string, Relation> {
  const folder = folderOf(path)
  const bytes = parts[`${folder}_rels/${path.slice(folder.length)}.rels`]
  const relations = bytes ? nodesIn(readXml(bytes)) : []
  return new Map(
    relations.map(({ attributes: { Id = '', Target = '', TargetMode, Type = '' } }) => {
      const isExternal = TargetMode === 'External'
      return [
        Id,
        { target: isExternal ? Target : resolved(folder, Target), isExternal, type: Type },
      ]
    }),
  )
}

const optional = (parts: Parts, relations: Map<string, Relation>, ending: string) => {
  const found = [...relations.values()].find(({ type }) => type.endsWith(`/${ending}`))
  const bytes = found && !found.isExternal ? parts[found.target] : undefined
  return bytes && readXml(bytes)
}

const readStyles = (root: XmlNode | undefined): Map<string, Style> =>
  new Map(
    (root ? nodesIn(root) : [])
      .filter(({ name }) => name === 'w:style')
      .map((node) => {
        const name = (valueOf(child(node, 'w:name')) ?? '').toLowerCase()
        const heading = /^heading (\d)$/.exec(name)?.[1]
        const block = {
          ...blockLookOf(child(node, 'w:pPr')),
          isContents: /^toc \d$/.test(name) || undefined,
          heading: heading && `${Number(heading) - 1}`,
          styleId: styleNames.get(name),
        }
        const from = valueOf(child(node, 'w:basedOn')) ?? ''
        return [
          node.attributes['w:styleId'] ?? '',
          { block, run: runLookOf(child(node, 'w:rPr')), from },
        ]
      }),
  )

function readLists(root: XmlNode | undefined): Sources['lists'] {
  const nodes = root ? nodesIn(root) : []
  const shapes = new Map(
    nodes
      .filter(({ name }) => name === 'w:abstractNum')
      .map((node) => [
        node.attributes['w:abstractNumId'],
        new Map(
          nodesIn(node)
            .filter(({ name }) => name === 'w:lvl')
            .map((level): [string, List] => {
              const format = valueOf(child(level, 'w:numFmt')) ?? 'decimal'
              const list = format === 'none' || format === 'bullet' ? format : 'number'
              return [level.attributes['w:ilvl'] ?? '0', list]
            }),
        ),
      ]),
  )
  return new Map(
    nodes
      .filter(({ name }) => name === 'w:num')
      .map((node) => [
        node.attributes['w:numId'] ?? '',
        shapes.get(valueOf(child(node, 'w:abstractNumId'))) ?? new Map<string, List>(),
      ]),
  )
}

function nearest<T extends object>(looks: T[]): T {
  const [first, ...rest] = looks
  const found = { ...first } as T
  for (const look of rest) {
    for (const key in look) found[key] ??= look[key]
  }
  return found
}

function inherited(styles: Map<string, Style>, id: string): Omit<Style, 'from'> {
  const chain: Style[] = []
  let style = styles.get(id)
  while (style && chain.length < longestChain) {
    chain.push(style)
    style = styles.get(style.from)
  }
  return {
    block: nearest(chain.map(({ block }) => block)),
    run: nearest(chain.map(({ run }) => run)),
  }
}

class Reader {
  private readonly draft = new Draft()
  private readonly sources: Sources
  private readonly whole = new Map<string, Omit<Style, 'from'>>()

  constructor(sources: Sources) {
    this.sources = sources
  }

  read(body: XmlNode): ImportedText {
    this.blocks(body)
    const kinds = [...this.sources.relations.values()].map(({ type }) => type)
    if (kinds.some((type) => /\/(?:header|footer)$/.test(type))) this.draft.skip('headers')
    return this.draft.finish()
  }

  private blocks(parent: XmlNode): void {
    for (const node of nodesIn(parent)) {
      if (node.name === 'w:p') this.paragraph(node)
      else if (node.name === 'w:tbl') this.draft.skip('tables')
      else if (node.name === 'w:sdt') this.control(node)
      else if (/^w:(?:ins|moveTo|customXml|sdtContent)$/.test(node.name)) this.blocks(node)
      else if (node.name.startsWith('m:oMath')) this.draft.skip('equations')
    }
  }

  private control(node: XmlNode): void {
    const about = child(node, 'w:sdtPr')
    const gallery = about && findIn(about, ({ name }) => name === 'w:docPartGallery')
    if (valueOf(gallery)?.toLowerCase() === 'table of contents') this.draft.skip('contents')
    else {
      const content = child(node, 'w:sdtContent')
      if (content) this.blocks(content)
    }
  }

  private styleOf(node: XmlNode | undefined): Omit<Style, 'from'> {
    const id = valueOf(node) ?? ''
    const known = this.whole.get(id) ?? inherited(this.sources.styles, id)
    this.whole.set(id, known)
    return known
  }

  private paragraph(node: XmlNode): void {
    const own = child(node, 'w:pPr')
    const style = this.styleOf(child(own, 'w:pStyle'))
    const look = nearest([blockLookOf(own), style.block])
    if (look.isContents) {
      this.draft.leftOut.contents = 1
      return
    }
    const outline = look.outline ?? look.heading
    const level = outline === undefined || Number(outline) > 8 ? null : Number(outline)
    const { styleId } = look
    const align = aligns.get(look.align ?? '')
    if (look.newPage) this.draft.startPage()
    this.inline(node, level === null && !styleId ? style.run : {})
    this.draft.endParagraph({
      level,
      ...(styleId && { styleId }),
      ...(align && level === null && !styleId && { align }),
      list: level === null ? this.listOf(look.list) : 'none',
    })
  }

  private listOf(list: XmlNode | undefined): List {
    const levels = this.sources.lists.get(valueOf(child(list, 'w:numId')) ?? '')
    return levels?.get(valueOf(child(list, 'w:ilvl')) ?? '0') ?? 'none'
  }

  private inline(parent: XmlNode, usual: RunLook): void {
    for (const node of nodesIn(parent)) {
      const { name, attributes } = node
      if (name === 'w:r') this.run(node, usual)
      else if (passedThrough.has(name)) {
        const link = this.sources.relations.get(attributes['r:id'] ?? '')
        if (name === 'w:hyperlink' && link?.isExternal) this.draft.skip('links')
        this.inline(node, usual)
      } else if (name === 'w:sdt') {
        const content = child(node, 'w:sdtContent')
        if (content) this.inline(content, usual)
      } else this.count(name)
    }
  }

  private run(node: XmlNode, usual: RunLook): void {
    const own = child(node, 'w:rPr')
    const look = own
      ? nearest([runLookOf(own), this.styleOf(child(own, 'w:rStyle')).run, usual])
      : usual
    if (look.isHidden) return
    const { bold = false, italic = false, underline = false, capitals = false, raised } = look
    const baseline =
      raised === 'superscript' ? 'raised' : raised === 'subscript' ? 'lowered' : 'normal'
    const marks: Marks = { bold, italic, underline, capitals, baseline }
    this.runParts(node, marks)
  }

  private runParts(parent: XmlNode, marks: Marks): void {
    for (const node of nodesIn(parent)) {
      const { name, attributes } = node
      const letter = letters.get(name)
      if (name === 'w:t') this.draft.write(wordsIn(node), marks)
      else if (letter) this.draft.write(letter, marks)
      else if (name === 'w:br') {
        if (attributes['w:type'] === 'page') this.draft.startPage()
        else this.draft.write('\n', marks)
      } else if (name === 'w:sym') {
        const code = Number.parseInt(attributes['w:char'] ?? '', 16)
        const isPrivate = code >= symbolFrom && code < symbolFrom + 0x100
        const symbol = isPrivate
          ? attributes['w:font']?.toLowerCase() === 'symbol' && symbolLetter(code - symbolFrom)
          : code >= 0x20 && code < 0xd800 && String.fromCodePoint(code)
        if (symbol) this.draft.write(symbol, marks)
        else this.draft.skip('symbols')
      } else if (name === 'w:ruby') {
        const base = child(node, 'w:rubyBase')
        if (base) this.inline(base, {})
      } else if (name === 'mc:AlternateContent') {
        const choice = child(node, 'mc:Choice') ?? child(node, 'mc:Fallback')
        if (choice) this.runParts(choice, marks)
      } else if (/^w:(?:drawing|pict|object)$/.test(name)) this.picture(node)
      else this.count(name)
    }
  }

  private count(name: string): void {
    const what = counted.get(name)
    if (what) this.draft.skip(what)
  }

  private picture(node: XmlNode): void {
    if (findIn(node, ({ name }) => name === 'w:txbxContent')) {
      this.draft.skip('textBoxes')
      return
    }
    const blip = findIn(node, ({ name }) => name === 'a:blip' || name === 'v:imagedata')
    if (!blip) {
      this.draft.skip('drawings')
      return
    }
    const id = blip.attributes['r:embed'] ?? blip.attributes['r:id'] ?? ''
    const relation = this.sources.relations.get(id)
    const bytes = relation && !relation.isExternal ? this.sources.parts[relation.target] : undefined
    if (bytes && !/\.(?:emf|wmf)$/i.test(relation!.target)) this.draft.addPicture(bytes)
    else this.draft.skip('pictures')
  }
}

export function readWord(parts: Parts): ImportedText {
  const start = [...relationsOf(parts, '').values()].find(({ type }) =>
    type.endsWith('/officeDocument'),
  )
  const path = start?.target ?? 'word/document.xml'
  const bytes = parts[path]
  if (!bytes || start?.isExternal) throw new UnreadableText('There is no document in this file')
  const body = child(readXml(bytes), 'w:body')
  if (!body) throw new UnreadableText('There is no text in this file')
  const relations = relationsOf(parts, path)
  return new Reader({
    parts,
    relations,
    styles: readStyles(optional(parts, relations, 'styles')),
    lists: readLists(optional(parts, relations, 'numbering')),
  }).read(body)
}
