import { findText } from '../../../packages/text/src/index.ts'
import { addText, assert, sampleBook } from '../M12-audit-1/setup.ts'

const empty = sampleBook()
const book = addText(empty, empty.pages[1]!.id, 'box', 'We met at the cafe\u0301 again.')
const options = { matchCase: false, wholeWords: false }
assert.equal(findText(book, 'caf\u00e9', options).length, 1, 'a word pasted with a separate accent is not found')
