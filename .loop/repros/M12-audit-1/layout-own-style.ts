import { layoutFromPage, layOut, readLayoutFile, writeLayoutFile } from '../../../packages/layouts/src/index.ts'
import { addText, assert, run, sampleBook } from './setup.ts'

const plain = sampleBook()
const styled = run(plain, [{ type: 'putStyles', styles: [{ ...plain.styles.body!, id: 'my-style', name: 'Letters' }] }])
const book = addText(styled, styled.pages[1]!.id, 'box', 'Dear all', {}, 'my-style')
const layout = readLayoutFile(writeLayoutFile(layoutFromPage(book, book.pages[1]!, 'Letter page')))
assert.ok(layout, 'the file is read')
const other = sampleBook()
const next = run(other, layOut(other, other.pages[1]!.id, layout))
assert.equal(next.pages[1]!.objects.length, 1)
