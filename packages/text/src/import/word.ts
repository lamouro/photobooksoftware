import type { ParagraphLook } from '@photobook/core'
import { Draft, type ImportedText, type LeftOut, type Marks, UnreadableText } from './draft.ts'
import { symbolLetter } from './symbols.ts'
import { child, findIn, nodesIn, readXml, wordsIn, type XmlNode } from './xml.ts'

type Parts = Record<string, Uint8Array>
type Relation = { target: string; isExternal: boolean; type: string }
type Style = { name: string; look: XmlNode | undefined; run: XmlNode | undefined; from: string }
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
      .map((node) => [
        node.attributes['w:styleId'] ?? '',
        {
          name: (valueOf(child(node, 'w:name')) ?? '').toLowerCase(),
          look: child(node, 'w:pPr'),
          run: child(node, 'w:rPr'),
          from: valueOf(child(node, 'w:basedOn')) ?? '',
        },
      ]),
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

function chainOf(styles: Map<string, Style>, id: string | undefined): Style[] {
  const chain: Style[] = []
  let style = styles.get(id ?? '')
  while (style && chain.length < longestChain) {
    chain.push(style)
    style = styles.get(style.from)
  }
  return chain
}

const firstOf = <T>(items: T[], find: (item: T) => string | undefined) => {
  for (const item of items) {
    const found = find(item)
    if (found !== undefined) return found
  }
  return undefined
}

class Reader {
  private readonly draft = new Draft()
  private readonly sources: Sources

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

  private paragraph(node: XmlNode): void {
    const { styles } = this.sources
    const own = child(node, 'w:pPr')
    const chain = chainOf(styles, valueOf(child(own, 'w:pStyle')))
    if (chain.some(({ name }) => /^toc \d$/.test(name))) {
      this.draft.leftOut.contents = 1
      return
    }
    const looks = [own, ...chain.map(({ look }) => look)]
    const outline =
      firstOf(looks, (look) => valueOf(child(look, 'w:outlineLvl'))) ??
      firstOf(chain, ({ name }) =>
        /^heading (\d)$/.exec(name)?.[1]?.replace(/\d/, (n) => `${+n - 1}`),
      )
    const level = outline === undefined || Number(outline) > 8 ? null : Number(outline)
    const styleId = firstOf(chain, ({ name }) => styleNames.get(name))
    const align = aligns.get(firstOf(looks, (look) => valueOf(child(look, 'w:jc'))) ?? '')
    if (looks.some((look) => flag(look, 'w:pageBreakBefore'))) this.draft.startPage()
    const usual = level === null && !styleId ? chain.map(({ run }) => run) : []
    this.inline(node, usual)
    this.draft.endParagraph({
      level,
      ...(styleId && { styleId }),
      ...(align && level === null && !styleId && { align }),
      list: level === null ? this.listOf(looks) : 'none',
    })
  }

  private listOf(looks: (XmlNode | undefined)[]): List {
    const list = looks.map((look) => child(look, 'w:numPr')).find(Boolean)
    const levels = this.sources.lists.get(valueOf(child(list, 'w:numId')) ?? '')
    return levels?.get(valueOf(child(list, 'w:ilvl')) ?? '0') ?? 'none'
  }

  private inline(parent: XmlNode, usual: (XmlNode | undefined)[]): void {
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

  private run(node: XmlNode, usual: (XmlNode | undefined)[]): void {
    const own = child(node, 'w:rPr')
    const chain = chainOf(this.sources.styles, valueOf(child(own, 'w:rStyle')))
    const looks = [own, ...chain.map(({ run }) => run), ...usual]
    const isOn = (name: string) =>
      looks.map((look) => flag(look, name)).find((on) => on !== undefined)
    if (isOn('w:vanish')) return
    const raised = firstOf(looks, (look) => valueOf(child(look, 'w:vertAlign')))
    const marks: Marks = {
      bold: isOn('w:b') ?? false,
      italic: isOn('w:i') ?? false,
      underline: isOn('w:u') ?? false,
      capitals: isOn('w:caps') ?? false,
      baseline: raised === 'superscript' ? 'raised' : raised === 'subscript' ? 'lowered' : 'normal',
    }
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
        if (base) this.inline(base, [])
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
