import { existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron, expect, test } from '@playwright/test'
import { pageBook, png, samplePixels } from './drawing/samples.ts'

test('the app makes both exports outside the window while it stays usable', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(240_000)
  const linux = process.platform === 'linux' ? ['--no-sandbox'] : []
  const app = await _electron.launch({
    args: [...linux, `--user-data-dir=${info.outputPath('data')}`, 'dist/app'],
  })
  try {
    const home = await app.firstWindow()
    await expect(home.getByRole('heading')).toBeVisible()
    const book = pageBook(8)
    const photos = Object.values(book.photos).map((photo) => [
      photo.fingerprint,
      png(photo.width, photo.height, samplePixels(photo)).toString('base64'),
    ])
    const exporting = app.evaluate(
      async (_electronParts, { entry, parts, folder, sample, files }) => {
        const { createRequire } = process.getBuiltinModule('node:module')
        const { exportPrint, exportForIllustrator } = createRequire(entry)(entry)
        const found = new Map(files as [string, string][])
        const request = {
          book: sample,
          folder,
          parts,
          readPhoto: (fingerprint: string) => Buffer.from(found.get(fingerprint) ?? '', 'base64'),
        }
        return [await exportPrint(request), await exportForIllustrator(request)]
      },
      {
        entry: resolve('packages/export/src/index.ts'),
        parts: {
          worker: resolve('dist/app/export/worker.js'),
          assets: resolve('dist/app/export/assets'),
          fonts: resolve('dist/app/renderer/fonts'),
        },
        folder: info.outputPath('exports'),
        sample: book,
        files: photos,
      },
    )
    const finished = exporting.then(() => true)
    const waits: number[] = []
    do {
      const start = performance.now()
      expect(await home.evaluate(() => window.photobook.version())).toBeTruthy()
      waits.push(performance.now() - start)
    } while (!(await Promise.race([finished, home.waitForTimeout(100)])))
    const results = await exporting
    expect(results).toMatchObject([{ kind: 'done' }, { kind: 'done' }])
    expect(Math.max(...waits)).toBeLessThan(1000)
    const folder = info.outputPath('exports')
    expect(readdirSync(folder).toSorted()).toEqual([
      'A week by the sea for Illustrator',
      'pages.pdf',
    ])
    expect(
      existsSync(join(folder, 'A week by the sea for Illustrator', 'Build in Illustrator.jsx')),
    ).toBe(true)
  } finally {
    await app.close()
  }
})
