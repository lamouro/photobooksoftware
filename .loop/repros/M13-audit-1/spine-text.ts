import { blankPage } from '../../../packages/core/src/index.ts'
import { spineText, withCover } from '../../../packages/layouts/src/index.ts'
import { layoutBox } from '../../../packages/render/src/index.ts'
import { assert, fonts, isText, run, sampleBook } from '../M12-audit-1/setup.ts'

const plain = sampleBook()
const long = run(plain, [{ type: 'addPages', at: 1, pages: Array.from({ length: 280 }, () => blankPage()) }])
const book = run(long, spineText(long, fonts).commands)
const cutOff = (from: typeof book) => from.cover.objects.filter(isText).filter((box) => layoutBox(from, from.cover, box, fonts).overflow).length
assert.equal(cutOff(book), 0)
const pageIds = book.pages.slice(1, 181).map(({ id }) => id)
const shorter = run(book, withCover(book, [{ type: 'deletePages', pageIds }]))
assert.equal(spineText(shorter, fonts).leftOff, null, 'the narrower spine still has room for smaller text')
assert.equal(cutOff(shorter), 0, 'the spine text shrank to fit')
