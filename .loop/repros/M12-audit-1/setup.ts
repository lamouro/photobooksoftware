import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyCommands, type Book, type Command, type PageObject, type PhotoFrame, type TextBox } from '../../../packages/core/src/index.ts'
import { applyLayout, layouts } from '../../../packages/layouts/src/index.ts'
import { plainFrame, plainText } from '../../../packages/layouts/src/objects.ts'
import { bundledFaces, Fonts } from '../../../packages/text/src/index.ts'
import { sampleBook, samplePhoto, shapes } from '../../../packages/layouts/tests/samples.ts'

export { assert, samplePhoto, shapes, sampleBook, layouts }
export const fonts = new Fonts()
for (const face of bundledFaces) fonts.add(face, readFileSync(`packages/text/fonts/${face.file}`))
export const run = (book: Book, commands: Command[]) => applyCommands(book, commands)
export const layoutNamed = (id: string) => layouts.find((layout) => layout.id === id)!
export const lay = (book: Book, index: number, id: string, photoIds: string[]) =>
  run(book, applyLayout(book, book.pages[index]!.id, layoutNamed(id), { photoIds }).commands)
export const isPhoto = (object: PageObject): object is PhotoFrame => object.kind === 'photo'
export const isText = (object: PageObject): object is TextBox => object.kind === 'text'
export const framesOn = (book: Book, index: number) => book.pages[index]!.objects.filter(isPhoto)
export const textsOn = (book: Book, index: number) => book.pages[index]!.objects.filter(isText)
export const wordsOf = (book: Book) =>
  Object.values(book.stories)
    .flatMap(({ paragraphs }) => paragraphs.flatMap(({ runs }) => runs.map((r) => ('text' in r ? r.text : `<${r.field}>`))))
    .join('|')
export const typed = (book: Book, storyId: string, text: string) => {
  const story = book.stories[storyId]!
  const paragraphs = story.paragraphs.map((paragraph) => ({ ...paragraph, runs: [{ text }] }))
  return run(book, [{ type: 'putStories', stories: [{ ...story, paragraphs }] }])
}
export const frame = (values: Partial<PhotoFrame>): PhotoFrame =>
  ({ ...plainFrame, id: 'frame', x: 100, y: 100, width: 200, height: 150, ...values }) as PhotoFrame
export const addText = (book: Book, pageId: string, id: string, text: string, values: Partial<TextBox> = {}, styleId = 'body') =>
  run(book, [
    { type: 'putStories', stories: [{ id: `${id}-story`, paragraphs: [{ styleId, runs: [{ text }] }] }] },
    { type: 'addObjects', pageId, objects: [{ ...plainText, id, storyId: `${id}-story`, x: 50, y: 50, width: 200, height: 60, ...values } as TextBox] },
  ])
