import {
  type Book,
  bounds,
  center,
  type PageObject,
  shorten,
  type Spread,
  spreadObjects,
  spreadPages,
  trimBox,
} from '@photobook/core'
import { text } from './text.ts'
import { words } from './text/words.ts'

export function nameOf(book: Book, object: PageObject): string {
  if (object.name) return object.name
  if (object.kind === 'photo') {
    const photo = object.photoId ? book.photos[object.photoId] : undefined
    return photo?.name.replace(/\.\w+$/, '') ?? text.emptyFrame
  }
  if (object.kind === 'text') {
    const content = (book.stories[object.storyId]?.paragraphs ?? [])
      .flatMap(({ runs }) =>
        runs.map((run) => ('text' in run ? run.text : words.fields[run.field])),
      )
      .join(' ')
      .trim()
    return shorten(content, 40) || text.kinds.text
  }
  return text.kinds[object.kind]
}

const third = (at: number, size: number) => Math.min(2, Math.max(0, Math.floor((at / size) * 3)))

export function describeObjects(book: Book, spread: Spread) {
  const objects = spreadObjects(book, spread).filter(({ object }) => !object.hidden)
  return objects.map(({ object, pageId }) => {
    const alike = objects.filter(({ object: { kind } }) => kind === object.kind)
    const page = spreadPages(spread).find(({ id }) => id === pageId)
    const middle = center(bounds(object))
    const { x: left, width, height } = page ? trimBox(book, page) : { x: 0, ...book.spec.trim }
    const place = text.places[third(middle.y, height)]?.[third(middle.x - left, width)] ?? ''
    const index = alike.findIndex(({ object: { id } }) => id === object.id) + 1
    const kind = text.kinds[object.kind]
    const name = nameOf(book, object)
    return {
      id: object.id,
      words: text.describeObject(kind, index, alike.length, name === kind ? '' : name, place),
    }
  })
}
