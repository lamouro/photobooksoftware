import assert from 'node:assert/strict'
import { applyCommands } from '@photobook/core'
import { resizeBook } from '@photobook/layouts'
import { coverPicture, scan, withBarcode } from './read-barcode.ts'

const read = async (book: Parameters<typeof coverPicture>[0]) =>
  (await scan(await coverPicture(book), { formats: ['EAN13'], maxNumberOfSymbols: 1 })).map(({ text }) => text)
const book = withBarcode('trade-8x10', 'softcover')
assert.deepEqual(await read(book), ['9783161484100'])
const resized = resizeBook(book, { size: 'trade-5x8', cover: 'softcover', paper: 'standard' }, [])
if ('problem' in resized) throw new Error(resized.problem)
assert.deepEqual(await read(applyCommands(book, resized.commands)), ['9783161484100'])
