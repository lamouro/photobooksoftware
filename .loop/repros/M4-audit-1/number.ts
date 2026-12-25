import { describePage } from '../../../packages/render/src/index.ts'
import { book, fonts } from './setup.ts'
const body = book.styles['body']!
const big = { ...book, spec: { ...book.spec, trim: { width: 360, height: 360 } }, styles: { body: { ...body, text: { ...body.text, size: 300 } } } }
const { items } = describePage(big, { ...book.pages[0]!, objects: [] }, fonts)
const lines = items.flatMap((item) => (item.kind === 'text' ? item.lines : []))
const lost = lines.some(({ fits }) => !fits) && !items.some(({ kind }) => kind === 'overflow')
console.log(lines.map(({ text, fits }) => ({ text, fits })), { lost })
process.exit(lost ? 1 : 0)
