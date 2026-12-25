import { resizeBook } from '../../../packages/layouts/src/index.ts'
import { addText, assert, layouts, run, sampleBook, shapes } from '../M12-audit-1/setup.ts'

const plain = sampleBook(shapes.square)
const added = addText(plain, plain.pages[1]!.id, 'box', 'Dear all')
const story = added.stories['box-story']!
const book = run(added, [{ type: 'putStories', stories: [{ ...story, paragraphs: story.paragraphs.map((paragraph) => ({ ...paragraph, look: { spaceBefore: 20, firstLineIndent: 30 } })) }] }])
const resized = resizeBook(book, { size: '12x12', cover: 'hardcover', paper: 'standard' }, layouts)
assert.ok('commands' in resized)
const next = run(book, resized.commands)
const scale = next.styles.body!.paragraph.spaceAfter / book.styles.body!.paragraph.spaceAfter
assert.ok(scale > 1.5)
const look = next.stories['box-story']!.paragraphs[0]!.look!
assert.ok(Math.abs(look.firstLineIndent! - 30 * scale) < 0.1, `the indent grows with the page: ${look.firstLineIndent}`)
