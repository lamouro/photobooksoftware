import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import { type Guard, isId, isOneOf, isWhole } from '@photobook/core'
import { checkPdfFile } from '@photobook/export'
import { windowsName } from '@photobook/photos'
import { pdfChannels as channels } from '../shared/pdfs.ts'
import type { Library } from './books/library.ts'
import type { BookSession } from './books/session.ts'
import type { PhotoAdder } from './photos/requests.ts'
import { handle } from './requests.ts'

const largestToPlace = 512 * 1024 ** 2
const largestPicture = 128 * 1024 ** 2
const isPicture: Guard<Uint8Array> = (value): value is Uint8Array =>
  value instanceof Uint8Array && value.length <= largestPicture
const beside = (path: string) => join(import.meta.dirname, path)
const parts = { worker: beside('../export/worker.js'), assets: '', fonts: '' }

export function answerPdfs(library: Library, photos: PhotoAdder, workIn: string): void {
  const chosen = new WeakMap<BookSession, string>()

  handle(channels.check, [isId, isOneOf('pages', 'cover')], async (sender, id, part) => {
    const session = library.own(sender, id)
    const window = BrowserWindow.fromWebContents(sender)
    if (!window) return null
    const { filePaths } = await dialog.showOpenDialog(window, {
      properties: ['openFile'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    const [path] = filePaths
    if (!path) return null
    chosen.delete(session)
    const report = await checkPdfFile(parts, { path, spec: session.book.spec, part })
    if (report.pages) chosen.set(session, path)
    return { name: basename(path), report }
  })
  handle(channels.read, [isId], async (sender, id) => {
    const path = chosen.get(library.own(sender, id))
    if (!path) throw new Error('No PDF was checked')
    const { size } = await stat(path)
    if (size > largestToPlace) throw new Error('The PDF is too large to place')
    return readFile(path)
  })
  handle(
    channels.addPage,
    [isId, isWhole(1, 10_000), isPicture],
    async (sender, id, page, bytes) => {
      const path = chosen.get(library.own(sender, id))
      if (!path) throw new Error('No PDF was checked')
      await mkdir(workIn, { recursive: true })
      const folder = await mkdtemp(join(workIn, 'pdf-'))
      try {
        const name = windowsName(basename(path, extname(path)).slice(0, 100))
        const file = join(folder, `${name} page ${page}.jpg`)
        await writeFile(file, bytes)
        return await photos.add(sender, id, [file], { sourceKind: 'pdf' })
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    },
  )
}
