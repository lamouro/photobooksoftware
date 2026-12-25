import { applyLayout, changeSpec } from '../../../packages/layouts/src/index.ts'
import { assert, isPhoto, layoutNamed, run, sampleBook, shapes } from '../M12-audit-1/setup.ts'

const plain = sampleBook({ ...shapes.portrait, cover: 'dustjacket' })
const book = run(plain, applyLayout(plain, plain.cover.id, layoutNamed('cover-wraparound'), { photoIds: ['photo-0'] }).commands)
const away = run(book, changeSpec(book, { cover: 'hardcover' }))
const back = run(away, changeSpec(away, { cover: 'dustjacket' }))
const [before, after] = [book, back].map(({ cover }) => cover.objects.find(isPhoto)!.width)
assert.ok(Math.abs(before! - after!) < 0.5, `the photo covers the flaps again: ${before} and ${after}`)
