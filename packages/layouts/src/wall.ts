import {
  type Book,
  type Command,
  type Id,
  keepFaces,
  type ObjectValues,
  type Page,
  pageSheet,
  type Wall,
} from '@photobook/core'

const near = 0.5

const stretch = (start: number, size: number, whole: number, [old, next]: [number, number]) => {
  const first = start <= near - old ? 0 - next : start
  const last = start + size >= whole + old - near ? whole + next : start + size
  return [first, last - first] as const
}

export function changeWall(book: Book, page: Page, wall: Wall): Command[] {
  const { trim, bleed: from } = pageSheet(book, page)
  const { bleed: to } = pageSheet({ ...book, wall }, page)
  const objects = page.objects.flatMap((object): [Id, ObjectValues][] => {
    if (object.angle % 180 !== 0) return []
    const reach: [number, number] = [from.left, to.left]
    const [x, width] = stretch(object.x, object.width, trim.width, reach)
    const [y, height] = stretch(object.y, object.height, trim.height, reach)
    const box = { x, y, width, height }
    if (width === object.width && height === object.height) return []
    const photo =
      object.kind === 'photo' && object.photoId ? book.photos[object.photoId] : undefined
    return [
      [
        object.id,
        photo && object.kind === 'photo'
          ? { ...box, crop: keepFaces(photo, box, object.crop) }
          : box,
      ],
    ]
  })
  return [
    { type: 'changeBook', values: { wall } },
    ...(objects.length
      ? [
          {
            type: 'changeObjects' as const,
            pageId: page.id,
            objects: Object.fromEntries(objects),
          },
        ]
      : []),
  ]
}
