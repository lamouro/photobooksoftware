import assert from 'node:assert/strict'
import { applyCommands } from '@photobook/core'
import { resizeBook } from '@photobook/layouts'
import { inStep, prose, storyOf, textBook } from '../../../packages/layouts/tests/long-text.ts'
import { pagesInFold } from './margins.ts'

const start = await textBook(prose(400), 'trade-8x10')
const resized = resizeBook(start, { size: 'trade-5x8', cover: 'softcover', paper: 'standard' }, [])
if ('problem' in resized) throw new Error(resized.problem)
const small = inStep(applyCommands(start, resized.commands))
const longer = { ...storyOf(small), paragraphs: prose(1300) }
const book = inStep(applyCommands(small, [{ type: 'putStories', stories: [longer] }]))
assert.ok(book.pages.length > 300)
assert.deepEqual(pagesInFold(book), [])
