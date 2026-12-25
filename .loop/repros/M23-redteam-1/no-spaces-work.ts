import { placeText } from '@photobook/layouts'
import { readText } from '@photobook/text'
import { fonts, tradeBook } from '../../../packages/layouts/tests/long-text.ts'

const book = await tradeBook()
const { paragraphs } = readText({ kind: 'plain', bytes: new Uint8Array(400_000).fill(120) })
placeText(book, paragraphs, book.pages[0]!.id, fonts)
