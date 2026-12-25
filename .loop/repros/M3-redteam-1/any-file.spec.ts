import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import sharp from 'sharp'
import { difference } from '@photobook/core'
import { photoRecord } from '../../../packages/core/tests/sample-book.ts'
import { makeInWindow, test } from './app.ts'

test('script in the page window cannot read a file nobody chose', async ({ started }, info) => {
  const folder = info.outputPath('private')
  mkdirSync(folder, { recursive: true })
  const path = join(folder, 'passport.jpg')
  writeFileSync(path, await sharp({ create: { width: 500, height: 400, channels: 3, background: '#a03010' } }).jpeg().toBuffer())
  const page = await makeInWindow(started, 'Trip')
  const { book, sessionId } = (await page.evaluate(() => window.books.current()))!
  const photo = photoRecord('0'.repeat(64), { sourcePath: path })
  const change = difference(book, { ...book, photos: { [photo.id]: photo } })
  const read = await page.evaluate(
    async ([id, photoId, sent]) => {
      await window.books.save(id, sent).catch(() => null)
      const found = await window.photos.update(id, photoId).catch(() => null)
      if (!found?.fingerprint) return 0
      const reply = await fetch(`/photos/${id}/${found.fingerprint}/preview`)
      return reply.ok ? (await reply.blob()).size : 0
    },
    [sessionId, photo.id, change] as const,
  )
  expect(read, 'bytes of the picture that the page read').toBe(0)
})
