import { createWriteStream, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Book } from '@photobook/core'
import { printedItems } from '@photobook/render'
import { ZipFile } from 'yazl'
import type { EbookLeaves, Leaf } from './leaves.ts'
import type { Output } from './raster.ts'
import { writePictures } from './share.ts'

const density = 200
const language = 'en'
const marks: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

const xml = (text: string): string =>
  text
    .toWellFormed()
    .replaceAll(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll(/[&<>"]/g, (mark) => marks[mark] ?? mark)

const xhtml = (title: string, head: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}" xml:lang="${language}">
<head><meta charset="UTF-8"/><title>${xml(title)}</title>${head}</head>
<body>${body}</body>
</html>`

function words({ parts }: Leaf): string {
  return parts
    .flatMap(({ drawing, x, y }) =>
      printedItems(drawing).map((item) => {
        if (item.kind !== 'text') return ''
        const lines = item.lines.filter(({ fits, text, width }) => fits && text.trim() && width > 0)
        if (!lines.length) return ''
        const spans = lines.map(
          (line) =>
            `<tspan x="${line.x}" y="${line.baseline}" font-size="${line.runs[0]?.size ?? line.height}" textLength="${line.width}">${xml(line.text.trimEnd())}</tspan>`,
        )
        return `<text transform="translate(${x} ${y}) matrix(${item.matrix.join(' ')})">${spans.join(' ')}</text>`
      }),
    )
    .join('')
}

function captions({ photos }: Book, { parts }: Leaf): string[] {
  const shown = parts.flatMap(({ drawing }) =>
    printedItems(drawing).flatMap((item) =>
      item.kind === 'photo' ? (photos[item.photoId]?.caption ?? '') : [],
    ),
  )
  return [...new Set(shown.filter(Boolean))]
}

function pageFile(book: Book, leaf: Leaf, name: string, picture: string): string {
  const [width, height] = [Math.round(leaf.width), Math.round(leaf.height)]
  const text = words(leaf)
  const style = `<style>html,body{margin:0;padding:0}body{position:relative;width:${width}px;height:${height}px;overflow:hidden}img,svg{position:absolute;left:0;top:0;width:100%;height:100%}text{fill:transparent;white-space:pre}</style>`
  const alt = [name, ...captions(book, leaf)].join('. ')
  return xhtml(
    name,
    `<meta name="viewport" content="width=${width}, height=${height}"/>${style}`,
    `<img src="${picture}" alt="${xml(alt)}"/>${text && `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${leaf.width} ${leaf.height}">${text}</svg>`}`,
  )
}

type Entry = { id: string; name: string; side: string; picture: string; hasText: boolean }

function packageFile({ id, title, author, subtitle, changedAt }: Book, entries: Entry[]): string {
  const items = entries.flatMap((entry, index) => [
    `<item id="${entry.id}" href="${entry.id}.xhtml" media-type="application/xhtml+xml"${entry.hasText ? ' properties="svg"' : ''}/>`,
    `<item id="${entry.id}-picture" href="${entry.picture}" media-type="image/jpeg"${index ? '' : ' properties="cover-image"'}/>`,
  ])
  const spine = entries.map((entry) => `<itemref idref="${entry.id}" properties="${entry.side}"/>`)
  const known = [
    author.trim() && `<dc:creator>${xml(author)}</dc:creator>`,
    subtitle.trim() && `<dc:description>${xml(subtitle)}</dc:description>`,
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${language}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${xml(`urn:uuid:${id}`)}</dc:identifier>
<dc:title>${xml(title)}</dc:title>
<dc:language>${language}</dc:language>
${known.filter(Boolean).join('\n')}
<meta property="dcterms:modified">${new Date(changedAt).toISOString().slice(0, 19)}Z</meta>
<meta property="rendition:layout">pre-paginated</meta>
<meta property="rendition:spread">auto</meta>
</metadata>
<manifest>
<item id="contents" href="contents.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${items.join('\n')}
</manifest>
<spine page-progression-direction="ltr">
${spine.join('\n')}
</spine>
</package>`
}

function contentsFile(book: Book, leaves: EbookLeaves, entries: Entry[]): string {
  const links = leaves.pages.flatMap(({ pageId }, index) => {
    const entry = entries[index]
    if (!entry) return []
    const started = book.chapters.filter(({ startPageId }) => startPageId === pageId)
    return started.map(({ name }) => [entry.id, name.trim() || entry.name])
  })
  const first = entries.slice(0, 1).map(({ id }) => [id, book.title])
  const list = [...first, ...links].map(
    ([id = '', name = '']) => `<li><a href="${id}.xhtml">${xml(name)}</a></li>`,
  )
  return xhtml(book.title, '', `<nav epub:type="toc"><ol>${list.join('')}</ol></nav>`)
}

const container = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="book/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`

type EbookJob = {
  path: string
  working: string
  book: Book
  leaves: EbookLeaves
  output: Output
  onLeaf: () => void
}

export async function writeEbook(job: EbookJob): Promise<void> {
  const { path, book, leaves, output, onLeaf } = job
  const folder = join(job.working, 'pictures')
  mkdirSync(folder)
  const ids = leaves.pages.map((_, index) => `page-${String(index + 1).padStart(4, '0')}`)
  const pictures = await writePictures({
    folder,
    leaves,
    names: ids,
    format: 'jpg',
    density,
    output,
    onLeaf,
  })
  const zip = new ZipFile()
  const add = (file: string, text: string, compress = true) =>
    zip.addBuffer(Buffer.from(text), file, {
      compress,
      mtime: new Date(book.changedAt),
      forceDosTimestamp: true,
    })
  add('mimetype', 'application/epub+zip', false)
  add('META-INF/container.xml', container)
  const entries = leaves.pages.map(({ name, side }, index): Entry => {
    const [id = '', picture = ''] = [ids[index], pictures[index]]
    const text = pageFile(book, leaves.at(index), name, picture)
    add(`book/${id}.xhtml`, text)
    zip.addFile(join(folder, picture), `book/${picture}`, { compress: false })
    return { id, name, side, picture, hasText: text.includes('<svg ') }
  })
  add('book/book.opf', packageFile(book, entries))
  add('book/contents.xhtml', contentsFile(book, leaves, entries))
  zip.end()
  await pipeline(zip.outputStream, createWriteStream(path))
  rmSync(folder, { recursive: true })
}
