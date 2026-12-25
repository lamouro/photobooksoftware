import { copyFileSync, mkdtempSync, readFileSync, rmSync, truncateSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importPhotos } from '../../../packages/photos/src/index.ts'

const dir = mkdtempSync(join(tmpdir(), 'memory-'))
const samples = join(import.meta.dirname, '../../../packages/photos/samples')
const names = ['640x480-turn1-8bit-srgb', '480x640-turn1-8bit-srgb', '320x240-turn2-8bit-srgb']
for (const name of names) {
  copyFileSync(join(samples, `${name}.heic`), join(dir, `${name}.heic`))
  truncateSync(join(dir, `${name}.heic`), 700_000_000)
}
let most = 0
const watch = setInterval(() => {
  most = Math.max(most, process.memoryUsage.rss())
}, 20)
const { counts } = await importPhotos([dir], {
  worker: new URL('../../../packages/photos/src/worker.ts', import.meta.url),
  has: () => false,
  add: () => undefined,
})
clearInterval(watch)
rmSync(dir, { recursive: true })
const megabytes = Math.round(most / 1024 ** 2)
console.log(counts, `${megabytes} MB at most`)
if (megabytes > 1536) process.exit(1)
