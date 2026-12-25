import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { applyChange, type Change, createEditor, type SaveReply } from '../src/index.ts'
import { photoRecord, sampleBook } from './sample-book.ts'

const rename = (title: string) => [{ type: 'changeBook' as const, values: { title } }]
const fine: SaveReply = { saved: true, lowSpace: false }

function setUp() {
  const start = sampleBook()
  const disk = { book: start, replies: [] as (SaveReply | Error)[], saves: 0 }
  const save = async (change: Change): Promise<SaveReply> => {
    disk.saves += 1
    const reply = disk.replies.shift() ?? fine
    if (reply instanceof Error) throw reply
    if (reply.saved) disk.book = applyChange(disk.book, change)
    return reply
  }
  return { start, disk, save, editor: createEditor(start, save) }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

test('changes made without a pause are saved well inside a second', async () => {
  const { disk, editor } = setUp()
  for (let time = 0; time < 3000; time += 10) {
    editor.edit(rename(`At ${time}`), { merge: { key: 'typing' } })
    expect(editor.state().status).toBe('saving')
    await vi.advanceTimersByTimeAsync(10)
    if (time > 250) expect(Number(disk.book.title.slice(3))).toBeGreaterThanOrEqual(time - 250)
  }
  await vi.advanceTimersByTimeAsync(300)
  expect(editor.state().status).toBe('saved')
  expect(disk.book).toEqual(editor.state().history.book)
  expect(disk.saves).toBeLessThan(20)
})

test('undo is saved like any other change', async () => {
  const { start, disk, editor } = setUp()
  editor.edit(rename('One'))
  await editor.flush()
  editor.undo()
  await editor.flush()
  expect(disk.book).toEqual(start)
  expect(editor.undo()).toBe(false)
})

test('a failed save pauses editing until a retry works', async () => {
  const { disk, editor } = setUp()
  disk.replies = [{ saved: false, reason: 'full' }, new Error('lost')]
  editor.edit(rename('Kept'))
  await vi.advanceTimersByTimeAsync(300)
  expect(editor.state()).toMatchObject({ status: 'failed', failure: 'full' })
  expect(editor.edit(rename('Refused'))).toBe(false)
  expect(editor.undo()).toBe(false)
  expect(await editor.retry()).toBe(false)
  expect(editor.state().failure).toBe('failed')
  expect(await editor.retry()).toBe(true)
  expect(editor.state()).toMatchObject({ status: 'saved', failure: null })
  expect(disk.book.title).toBe('Kept')
  expect(editor.edit(rename('Again'))).toBe(true)
})

test('a change can be saved another way', async () => {
  const { disk, editor } = setUp()
  disk.replies = [{ saved: false, reason: 'moved' }]
  editor.edit(rename('Kept'))
  await editor.flush()
  expect(await editor.retry(() => Promise.resolve(null))).toBe(false)
  expect(editor.state().failure).toBe('moved')
  const elsewhere = vi.fn(async (_change: Change) => fine)
  expect(await editor.retry(elsewhere)).toBe(true)
  expect(elsewhere.mock.calls[0]?.[0].values).toEqual({ title: 'Kept' })
})

test('a photo result that arrives during a retry is saved soon after it', async () => {
  const { disk, save, editor } = setUp()
  disk.replies = [{ saved: false, reason: 'full' }]
  editor.edit(rename('Kept'))
  await editor.flush()
  const slow = Promise.withResolvers<void>()
  const retried = editor.retry(async (change) => {
    await slow.promise
    return save(change)
  })
  await vi.advanceTimersByTimeAsync(100)
  const photo = photoRecord('a'.repeat(64))
  editor.changePhotosQuietly({ [photo.id]: photo })
  await vi.advanceTimersByTimeAsync(500)
  slow.resolve()
  expect(await retried).toBe(true)
  await vi.advanceTimersByTimeAsync(300)
  expect(disk.book.photos[photo.id]).toEqual(photo)
  expect(editor.state().status).toBe('saved')
})

test('listeners hear about low space and can stop listening', async () => {
  const { disk, editor } = setUp()
  const listener = vi.fn()
  const stop = editor.subscribe(listener)
  disk.replies = [{ saved: true, lowSpace: true }]
  editor.edit(rename('One'))
  await editor.flush()
  expect(editor.state().lowSpace).toBe(true)
  expect(listener).toHaveBeenCalledTimes(2)
  stop()
  editor.undo()
  expect(listener).toHaveBeenCalledTimes(2)
  await editor.flush()
})
