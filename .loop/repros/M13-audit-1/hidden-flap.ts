import { changeSpec } from '../../../packages/layouts/src/index.ts'
import { addText, assert, run, sampleBook, shapes } from '../M12-audit-1/setup.ts'

const plain = sampleBook({ ...shapes.portrait, cover: 'dustjacket' })
const book = addText(plain, plain.cover.id, 'flap', 'Old draft of the flap text', { x: 20, y: 100, width: 150, hidden: true })
const away = run(book, changeSpec(book, { cover: 'hardcover' }))
const back = run(away, changeSpec(away, { cover: 'dustjacket' }))
assert.equal(back.cover.objects[0]!.hidden, true, 'what the person hid stays hidden')
