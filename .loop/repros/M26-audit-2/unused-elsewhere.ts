import assert from 'node:assert/strict'
import { applyCommands } from '@photobook/core'
import { changePhotoCount, layouts } from '@photobook/layouts'
import { heldOn, sorted } from './sorted.ts'

const book = sorted(80, [4], 80)
const change = (from: typeof book, index: number, count: number) =>
  applyCommands(from, changePhotoCount(from, from.pages[index]!.id, count, layouts))
assert.equal(heldOn(book, 3).length, 4)
assert.equal(heldOn(book, 7).length, 4)
const fewer = change(book, 3, 1)
const used = new Set(fewer.pages.flatMap((_, index) => heldOn(fewer, index)))
assert.equal(Object.keys(fewer.photos).filter((id) => !used.has(id)).length, 3)
assert.equal(heldOn(change(fewer, 7, 6), 7).length, 6)
