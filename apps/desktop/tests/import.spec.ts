import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron, expect, test } from '@playwright/test'
import { mixedCounts, writeMixedFolder } from '../../../packages/photos/tests/mixed-folder.ts'

test('the window stays usable while 500 mixed files are imported', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(180_000)
  const folder = info.outputPath('photos')
  mkdirSync(folder)
  await writeMixedFolder(folder)
  writeFileSync(join(folder, 'one more.txt'), 'not a photo')
  const linux = process.platform === 'linux' ? ['--no-sandbox'] : []
  const app = await _electron.launch({
    args: [...linux, `--user-data-dir=${info.outputPath('data')}`, 'dist/app'],
  })
  try {
    const home = await app.firstWindow()
    await expect(home.getByRole('heading')).toBeVisible()
    await home.evaluate(() => {
      const frames: number[] = []
      const next = (time: number) => {
        frames.push(time)
        requestAnimationFrame(next)
      }
      requestAnimationFrame(next)
      Object.assign(window, { frames })
    })
    const importing = app.evaluate(
      async (_electronParts, { photos, worker, folder: from }) => {
        const { createRequire } = process.getBuiltinModule('node:module')
        const { importPhotos } = createRequire(photos)(photos)
        const added = new Set<string>()
        const { counts } = await importPhotos([from], {
          worker,
          has: (fingerprint: string) => added.has(fingerprint),
          add: ({ photo }: { photo: { fingerprint: string } }) => added.add(photo.fingerprint),
        })
        return counts
      },
      {
        photos: resolve('packages/photos/src/index.ts'),
        worker: resolve('dist/app/photos/worker.js'),
        folder,
      },
    )
    const finished = importing.then(() => true)
    const waits: number[] = []
    do {
      const start = performance.now()
      await home.getByRole('button', { name: 'Open book' }).hover()
      expect(await home.evaluate(() => window.photobook.version())).toBeTruthy()
      waits.push(performance.now() - start)
    } while (!(await Promise.race([finished, home.waitForTimeout(100)])))
    expect(await importing).toEqual({ ...mixedCounts, skipped: mixedCounts.skipped + 1 })
    const gaps = await home.evaluate(() => {
      const { frames } = window as unknown as { frames: number[] }
      return frames.slice(1).map((time, index) => time - (frames[index] ?? 0))
    })
    const late = gaps.filter((gap) => gap > 100).length / gaps.length
    info.annotations.push({
      type: 'window',
      description: `longest wait ${Math.max(...waits).toFixed()} ms, longest frame ${Math.max(...gaps).toFixed()} ms, ${waits.length} checks`,
    })
    expect(waits.length).toBeGreaterThan(5)
    expect(Math.max(...waits)).toBeLessThan(1000)
    expect(late).toBeLessThan(0.05)
  } finally {
    await app.close()
  }
})
