import type { Paragraph, Run, TextLook, TextStyle } from '@photobook/core'

export type PastedNode = {
  nodeType: number
  nodeName: string
  textContent: string | null
  childNodes: Iterable<PastedNode>
  getAttribute?: (name: string) => string | null
}
type Marks = { bold: boolean; italic: boolean; exact: boolean }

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
    .replaceAll(/<!--(?:-?>|[^]*?(?:--!?>|$))|<style[\s>][^]*?(?:<\/style>|$)/gi, '')
    .replaceAll(/<[^<>]*>/g, (tag) => tag.replaceAll(/\sstyle\s*=/gi, ' data-look='))

function marksOf(node: PastedNode, { bold, italic, exact }: Marks): Marks {
  const style = node.getAttribute?.('data-look') ?? ''
  const weight = /font-weight\s*:\s*(\w+)/i.exec(style)?.[1]?.toLowerCase()
  const slant = /font-style\s*:\s*(\w+)/i.exec(style)?.[1]?.toLowerCase()
  const spaces = /white-space\s*:\s*([\w-]+)/i.exec(style)?.[1]?.toLowerCase()
  const isHeavy = weight ? weight.startsWith('bold') || isBold(Number(weight)) : null
  return {
    bold: isHeavy ?? (/^(B|STRONG|TH|H[1-6])$/.test(node.nodeName) || bold),
    italic: slant ? slant !== 'normal' : /^(I|EM|CITE)$/.test(node.nodeName) || italic,
    exact: spaces ? /^(pre|pre-wrap|break-spaces)$/.test(spaces) : node.nodeName === 'PRE' || exact,
  }
}

export function pastedPage(root: PastedNode): Run[][] {
  const paragraphs: Run[][] = [[]]
  let isFresh = true
  let isExact = false
  const breakHere = () => {
    if (isFresh) return
    const runs = paragraphs.at(-1) ?? []
    const last = runs.pop()
    if (last && 'text' in last) {
      const text = isExact ? last.text.replace(/\n$/, '') : last.text.trimEnd()
      if (text) runs.push({ ...last, text })
    }
    paragraphs.push([])
    isFresh = true
  }
  const write = (text: string, { bold, italic, exact }: Marks) => {
    if (!text) return
    const look: Partial<TextLook> = {
      ...(bold && { weight: boldWeight }),
      ...(italic && { italic }),
    }
    paragraphs.at(-1)?.push({ text, ...((bold || italic) && { look }) })
    isFresh = false
    isExact = exact
  }
  const visit = (node: PastedNode, marks: Marks) => {
    if (node.nodeType === 3) {
      const text = cleaned(node.textContent ?? '')
      const before = paragraphs.at(-1)?.at(-1)
      const follows = !before || ('text' in before && /\s$/.test(before.text))
      const plain = marks.exact ? text : text.replaceAll(/[ \t\n]+/g, ' ')
      write(!marks.exact && follows ? plain.replace(/^ /, '') : plain, marks)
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
    for (const child of node.childNodes) visit(child, inner)
    if (/^T[DH]$/.test(name)) write(' ', marks)
    if (isBlock) breakHere()
  }
  visit(root, { bold: false, italic: false, exact: false })
  breakHere()
  return paragraphs.length > 1 ? paragraphs.slice(0, -1) : paragraphs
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
      const isOpen = /(^|\n)$/.test(runs.map(textOf).join(''))
      return `<p style="white-space: pre-wrap">${words.join('')}${isOpen ? '<br>' : ''}</p>`
    })
    .join('')
}
