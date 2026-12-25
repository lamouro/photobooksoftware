import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createBook, type Photo, usualEnhance } from '@photobook/core'
import sharp from 'sharp'
import { expect, test } from 'vitest'
import { spec } from '../../../../../packages/core/tests/sample-book.ts'
import { desk } from '../../../tests/books/testing.ts'
import { importInto } from './importing.ts'

const worker = join(import.meta.dirname, '../../../../../packages/photos/src/worker.ts')

test.for([
  [true, usualEnhance],
  [false, undefined],
] as const)('auto-enhance %s gives new photos the strength %s', async ([autoEnhance, enhance]) => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const folder = join(at.settings.booksFolder, '../Camera')
  mkdirSync(folder, { recursive: true })
  const create = { width: 60, height: 40, channels: 3, background: '#805030' } as const
  writeFileSync(join(folder, 'one.png'), await sharp({ create }).png().toBuffer())
  const photos: Photo[] = []
  const { lastPhotos } = await importInto(session, [folder], {
    worker,
    seen: new Map(),
    skipDuplicates: true,
    autoEnhance,
    signal: new AbortController().signal,
    onProgress: () => {},
    onAdded: (added) => photos.push(...added),
  })
  expect([...photos, ...lastPhotos].map((photo) => photo.enhance)).toEqual([enhance])
})
