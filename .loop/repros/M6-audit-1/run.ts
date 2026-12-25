import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { type ImportedPhoto, importPhotos } from '../../../packages/photos/src/index.ts'

let shade = 0
export const picture = (width = 400, height = 300) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 40, b: ++shade } } })

export async function run(
  files: Record<string, Buffer | string>,
  prepare: (dir: string) => void = () => undefined,
) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-'))
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dir, name), bytes)
  prepare(dir)
  const added: Record<string, ImportedPhoto> = {}
  const result = await importPhotos([dir], {
    worker: new URL('../../../packages/photos/src/worker.ts', import.meta.url),
    has: () => false,
    add: (each) => {
      added[each.photo.name] = each
    },
  })
  rmSync(dir, { recursive: true })
  return { added, result }
}

export function expect(label: string, got: unknown, want: unknown) {
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'right' : 'WRONG'} ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
  if (!same) process.exitCode = 1
}
