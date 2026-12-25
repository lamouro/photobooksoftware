import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import type { ExportResult, HomeLayout } from '@photobook/export'
import type { PrintReply } from '../shared/exports.ts'

const page = (files: string[]) => `<!doctype html>
<meta charset="utf-8">
<title>Photo book</title>
<style>
@page { margin: 0 }
body { margin: 0 }
img {
  display: block;
  box-sizing: border-box;
  width: 100vw;
  height: 100vh;
  padding: 0.25in;
  object-fit: contain;
  break-after: page;
}
img:last-child { break-after: auto }
</style>
${files.map((file) => `<img src="${file}" alt="">`).join('\n')}
`

const wasCancelled = /cancel/i

export async function printSheets(
  layout: HomeLayout,
  makeSheets: (folder: string) => Promise<ExportResult>,
): Promise<PrintReply> {
  const folder = await mkdtemp(join(app.getPath('temp'), 'photo-book-print-'))
  try {
    const result = await makeSheets(folder)
    if (result.kind !== 'done') return result
    const { paths, files } = result
    const [sheets = folder] = paths
    const file = join(sheets, 'print.html')
    await writeFile(file, page(files.map((each) => each.file)))
    const window = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    })
    try {
      await window.loadFile(file)
      return await new Promise<PrintReply>((finish) => {
        const options = {
          silent: false,
          printBackground: true,
          landscape: layout !== 'fit',
          ...(layout === 'booklet' ? { duplexMode: 'shortEdge' as const } : {}),
        }
        window.webContents.print(options, (isPrinted, detail) => {
          if (isPrinted) finish({ kind: 'printed' })
          else if (wasCancelled.test(detail)) finish({ kind: 'cancelled' })
          else finish({ kind: 'failed', reason: 'broken', detail })
        })
      })
    } finally {
      window.destroy()
    }
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 10 })
  }
}
