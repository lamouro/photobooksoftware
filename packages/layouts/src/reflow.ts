import {
  type Book,
  type Box,
  type Command,
  foldIn,
  handCrop,
  type Id,
  keepFaces,
  type Layout,
  type ObjectValues,
  type PageObject,
  partCrop,
  smartCrop,
  type Spacing,
} from '@photobook/core'
import { arrange } from './layout.ts'
import { isFrame, isText, pagesFor } from './objects.ts'

const near = (a: number, b: number) => Math.abs(a - b) < 0.5

export function reflow(
  book: Book,
  pageId: Id,
  layout: Layout,
  from: Spacing,
  to: Spacing,
): { commands: Command[]; pageIds: Id[] } | null {
  const pages = pagesFor(book, pageId, layout.kind)
  if (!pages.length || pages.some(({ locked }) => locked)) return null
  const changes = new Map<Id, Record<Id, ObjectValues>>(pages.map(({ id }) => [id, {}]))
  const next = arrange(book, pageId, layout, to)
  const move = (at: Id, { id }: PageObject, values: ObjectValues) => {
    const page = changes.get(at)
    if (page) page[id] = values
  }
  for (const [index, { slot, parts }] of arrange(book, pageId, layout, from).entries()) {
    const target = next[index]
    if (!target) return null
    for (const [which, { pageId: at, box }] of parts.entries()) {
      const page = pages.find(({ id }) => id === at)
      if (!page) return null
      const { objects } = page
      const part = target.parts[which]
      const object = objects.find(
        (item) =>
          item.kind === slot.kind &&
          !Object.hasOwn(changes.get(at) ?? {}, item.id) &&
          near(item.x, box.x) &&
          near(item.y, box.y) &&
          near(item.width, box.width) &&
          item.height < box.height + 0.5,
      )
      if (!object && slot.kind === 'text') continue
      if (!object || !part) return null
      const below = box.height - object.height
      const values: ObjectValues & Box = {
        ...part.box,
        height: Math.max(1, part.box.height - below),
      }
      const photo = isFrame(object) && object.photoId ? book.photos[object.photoId] : undefined
      if (photo && isFrame(object) && parts.length > 1) {
        const whole = {
          ...target.whole,
          x: target.whole.x - (which ? book.spec.trim.width : 0),
        }
        const fold = foldIn(book, { ...target.whole, x: target.whole.x - book.spec.trim.width })
        const { angle, quarterTurns, fit } = object.crop
        const isTurned = angle !== 0 || quarterTurns !== 0 || fit === 'whole'
        const isSameSize = near(object.width, values.width) && near(object.height, values.height)
        if (!isTurned && !isSameSize) {
          const hand = handCrop(book, page, object, photo)
          const crop = hand ? keepFaces(photo, whole, hand, fold) : smartCrop(photo, whole, fold)
          Object.assign(values, { crop: partCrop(photo, whole, part.box, crop) })
        }
      } else if (photo && isFrame(object)) {
        Object.assign(values, { crop: keepFaces(photo, values, object.crop) })
      }
      move(at, object, values)
      const caption = isFrame(object) && objects.find(({ id }) => id === object.captionId)
      if (caption && isText(caption) && near(caption.x, box.x) && below > 1) {
        const up = box.y + box.height - caption.y
        const y = part.box.y + part.box.height - up
        move(at, caption, { x: part.box.x, y, width: part.box.width })
      }
    }
  }
  return {
    pageIds: pages.map(({ id }) => id),
    commands: [...changes].flatMap(([at, objects]): Command[] => [
      { type: 'changeObjects', pageId: at, objects },
      { type: 'changePage', pageId: at, values: { spacing: to } },
    ]),
  }
}
