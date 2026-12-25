import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { importPhotos } from '../../../packages/photos/src/index.ts'
import { rawFile } from '../../../packages/photos/tests/files.ts'

const dir = mkdtempSync(join(tmpdir(), 'raw-hang-'))
const starts = 2_000_000
const segments = 2_000_000
const body = Buffer.alloc(starts * 6 + segments * 4)
for (let n = 0; n < starts; n++) {
  const at = n * 6
  body.write('ffd8ffe1', at, 'hex')
  body.writeUInt16BE((at + 4 + 65532 < starts * 6 ? 65532 : starts * 6 - at - 4) || 2, at + 4)
}
for (let n = 0; n < segments; n++) body.write('ffe10002', starts * 6 + n * 4, 'hex')
writeFileSync(join(dir, 'a-hostile.nef'), rawFile(body, 1))
writeFileSync(
  join(dir, 'b-good.jpg'),
  await sharp({ create: { width: 400, height: 300, channels: 3, background: '#a53' } })
    .jpeg()
    .toBuffer(),
)
const cancel = new AbortController()
const timer = setTimeout(() => cancel.abort(), 90_000)
const from = Date.now()
const { counts } = await importPhotos([dir], {
  worker: new URL('../../../packages/photos/src/worker.ts', import.meta.url),
  has: () => false,
  add: () => undefined,
  signal: cancel.signal,
  timeLimit: 5000,
})
clearTimeout(timer)
rmSync(dir, { recursive: true })
console.log(counts, `${Date.now() - from} ms`)
if (counts.cancelled) {
  console.log('One 20 MB file held the import for 90 seconds although timeLimit was 5 seconds')
  process.exit(1)
}
