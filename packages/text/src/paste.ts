import type { Paragraph, Run, TextLook, TextStyle } from '@photobook/core'

export type PastedNode = {
  nodeType: number
  nodeName: string
  textContent: string | null
  childNodes: Iterable<PastedNode>
  getAttribute?: (name: string) => string | null
}
type Marks = { bold: boolean; italic: boolean }

const boldWeight = 700
const isBold = (weight: number) => weight >= 600
const ignored = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'TEMPLATE', 'META', 'LINK'])
const blocks = new Set(
  'ADDRESS ARTICLE ASIDE BLOCKQUOTE DD DIV DL DT FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TR UL'.split(
    ' ',
  ),
)
const cleaned = (text: string) => text.replaceAll(/(?![\t\n])[\p{Cc}\ufffc]/gu, '')

export const pastedText = (text: string): Run[][] =>
  text.split(/\r\n|[\r\n\u2028\u2029]/).map((line) => {
    const kept = cleaned(line)
    return kept ? [{ text: kept }] : []
  })

export const withoutStyling = (html: string): string =>
  html
    .replaceAll(/<style[\s\S]*?<\/style>/gi, '')
    .replaceAll(/<[^>]*>/g, (tag) => tag.replaceAll(/\sstyle\s*=/gi, ' data-look='))

function marksOf(node: PastedNode, { bold, italic }: Marks): Marks {
  const style = node.getAttribute?.('data-look') ?? ''
  const weight = /font-weight\s*:\s*(\w+)/i.exec(style)?.[1]?.toLowerCase()
  const slant = /font-style\s*:\s*(\w+)/i.exec(style)?.[1]?.toLowerCase()
  const isHeavy = weight ? weight.startsWith('bold') || isBold(Number(weight)) : null
  return {
    bold: isHeavy ?? (/^(B|STRONG|TH|H[1-6])$/.test(node.nodeName) || bold),
    italic: slant ? slant !== 'normal' : /^(I|EM|CITE)$/.test(node.nodeName) || italic,
  }
}

export function pastedPage(root: PastedNode): Run[][] {
  const paragraphs: Run[][] = [[]]
  let isFresh = true
  const breakHere = () => {
    if (!isFresh) paragraphs.push([])
    isFresh = true
  }
  const write = (text: string, { bold, italic }: Marks) => {
    if (!text) return
    const look: Partial<TextLook> = {
      ...(bold && { weight: boldWeight }),
      ...(italic && { italic }),
    }
    paragraphs.at(-1)?.push({ text, ...((bold || italic) && { look }) })
    isFresh = false
  }
  const visit = (node: PastedNode, marks: Marks, isExact: boolean) => {
    if (node.nodeType === 3) {
      const text = cleaned(node.textContent ?? '')
      const before = paragraphs.at(-1)?.at(-1)
      const follows = !before || ('text' in before && /\s$/.test(before.text))
      const plain = isExact ? text : text.replaceAll(/[ \t\n]+/g, ' ')
      write(!isExact && follows ? plain.replace(/^ /, '') : plain, marks)
      return
    }
    const name = node.nodeName.toUpperCase()
    if (ignored.has(name) || (node.nodeType !== 1 && node.nodeType !== 9)) return
    if (name === 'BR') {
      write('\n', marks)
      return
    }
    const isBlock = blocks.has(name)
    if (isBlock) breakHere()
    const inner = marksOf(node, marks)
    for (const child of node.childNodes) visit(child, inner, isExact || name === 'PRE')
    if (/^T[DH]$/.test(name)) write(' ', marks)
    if (isBlock) breakHere()
  }
  visit(root, { bold: false, italic: false }, false)
  const trimmed = paragraphs.map((runs) => {
    const last = runs.at(-1)
    return last && 'text' in last
      ? [...runs.slice(0, -1), { ...last, text: last.text.replace(/\s+$/, '') }]
      : runs
  })
  return trimmed.length > 1 && !trimmed.at(-1)?.length ? trimmed.slice(0, -1) : trimmed
}

const escaped = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '<br>')

export function writeHtml(
  paragraphs: Paragraph[],
  styles: Record<string, TextStyle>,
  textOf: (run: Run) => string,
): string {
  return paragraphs
    .map(({ styleId, runs }) => {
      const words = runs.map((run) => {
        const { weight = 400, italic = false } = { ...styles[styleId]?.text, ...run.look }
        const text = escaped(textOf(run))
        const slanted = italic ? `<i>${text}</i>` : text
        return isBold(weight) ? `<b>${slanted}</b>` : slanted
      })
      return `<p>${words.join('')}</p>`
    })
    .join('')
}
