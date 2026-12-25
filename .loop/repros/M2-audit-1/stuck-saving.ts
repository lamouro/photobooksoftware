import { type Change, createBook, createEditor, type SaveReply } from '@photobook/core'
import { photoRecord, spec } from '../../../packages/core/tests/sample-book.ts'
import { check } from './help.ts'
const wait = (time: number) => new Promise((done) => setTimeout(done, time))
const stored = new Set<string>()
let full = true
const save = async (change: Change): Promise<SaveReply> => {
  if (full) return { saved: false, reason: 'full' }
  Object.keys(change.photos).forEach((id) => stored.add(id))
  return { saved: true, lowSpace: false }
}
const editor = createEditor(createBook(spec), save)
editor.edit([{ type: 'changeBook', values: { title: 'One' } }])
await wait(300)
full = false
const elsewhere = editor.retry(async (change) => {
  await wait(600)
  return save(change)
})
await wait(100)
const photo = photoRecord('a'.repeat(64))
editor.changePhotosQuietly({ [photo.id]: photo })
check(await elsewhere, 'the retry works')
await wait(2000)
check(stored.has(photo.id), `2 s after the retry the photo is not saved, status ${editor.state().status}`)
