import { join } from 'node:path'
import { importPhotos } from '../../../packages/photos/src/index.ts'
let most = 0
const watch = setInterval(() => {
  most = Math.max(most, process.memoryUsage.rss())
}, 20)
const { counts } = await importPhotos([join(import.meta.dirname, '200-megapixels.heic')], {
  worker: new URL('../../../packages/photos/src/worker.ts', import.meta.url),
  has: () => false,
  add: () => undefined,
})
clearInterval(watch)
const megabytes = Math.round(most / 1024 ** 2)
console.log(counts, `${megabytes} MB at most`)
if (megabytes > 1536) process.exit(1)
