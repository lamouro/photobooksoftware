import { applyCommands, photosOn } from '../../../packages/core/src/index.ts'
import { draftBook, usualChoices } from '../../../packages/layouts/src/index.ts'
import { assert, sampleBook, samplePhoto, shapes } from '../M12-audit-1/setup.ts'

const sizes = [56, 8, 8, 8]
const photos = sizes.flatMap((size, chapter) =>
  Array.from({ length: size }, (_, at) => {
    const taken = Date.UTC(2024, 5, 1 + chapter * 10, 9) + at * 60_000
    return samplePhoto(chapter * 100 + at, { takenAt: new Date(taken).toISOString().slice(0, 19), dateFrom: 'photo' })
  }),
)
const book = sampleBook(shapes.portrait, photos)
const choices = { ...usualChoices, into: 'replace' as const, density: 'full' as const }
const { commands, placed, leftOut } = draftBook(book, choices)
const known = new Set([...placed, ...leftOut.map(({ photoId }) => photoId)])
const next = applyCommands(book, commands)
const shown = photosOn(next)
console.log({ photos: photos.length, placed: placed.length, leftOut: leftOut.length, inBook: shown.size })
assert.equal(known.size, photos.length, 'every photo is placed or listed as left out')
