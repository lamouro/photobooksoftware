import { createBook } from '@photobook/core'
import { expect, test } from 'vitest'
import { spec } from '../../../../../packages/core/tests/sample-book.ts'
import { desk } from '../../../tests/books/testing.ts'
import { copyPhotos } from './copy-photos.ts'
import { fingerprintOf } from './photo-store.ts'

test('photos go to another book with their original, and missing ones are named', async () => {
  const { create } = desk()
  const from = await create(createBook(spec, { title: 'From' }))
  const to = await create(createBook(spec, { title: 'To' }))
  const files = {
    original: Buffer.from('original'),
    preview: Buffer.from('preview'),
    thumbnail: Buffer.from('thumbnail'),
  }
  const whole = fingerprintOf(files.original)
  const reduced = fingerprintOf(files.preview)
  const missing = fingerprintOf(files.thumbnail)
  from.photos.put(whole, files)
  from.photos.put(reduced, { preview: files.preview, thumbnail: files.thumbnail })
  expect(copyPhotos(from.photos, to.photos, [whole, reduced, missing])).toEqual([missing])
  for (const kind of ['original', 'preview', 'thumbnail'] as const) {
    expect(Buffer.from(to.photos.read(whole, kind)!)).toEqual(files[kind])
  }
  expect(to.photos.has(reduced, 'preview')).toBe(true)
  expect(to.photos.has(reduced, 'original')).toBe(false)
  expect(copyPhotos(undefined, to.photos, [whole])).toEqual([whole])
})
