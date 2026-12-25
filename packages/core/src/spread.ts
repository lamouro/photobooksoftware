import type { Book, Box, Id, Page, PageObject } from './book.ts'
import { bounds, center, touches, type Turned, union } from './boxes.ts'
import type { Command, ObjectValues } from './commands.ts'
import { coverGeometry, coverSheet, sheetOf } from './cover.ts'
import { insideMargin } from './margins.ts'
import { bleedBox, sideOf } from './sheet.ts'

export type Spread = { left: Page | null; right: Page | null }
export type SpreadObject = { pageId: Id; object: PageObject }
export type ObjectChanges = Record<Id, ObjectValues>

export function spreadsOf(book: Book): Spread[] {
  if (book.wall) return [{ left: null, right: book.pages[0] ?? null }]
  const { front = null, back = null } = book.insideCovers ?? {}
  const pages = [front, ...book.pages, back]
  return Array.from({ length: Math.ceil((book.pages.length + 1) / 2) }, (_, index) => ({
    left: pages[index * 2] ?? null,
    right: pages[index * 2 + 1] ?? null,
  }))
}

export const spreadPages = ({ left, right }: Spread): Page[] =>
  [left, right].filter((page) => page !== null)

export const coverSpread = ({ cover }: Book): Spread => ({ left: null, right: cover })

export const spreadAt = (book: Book, index: number): Spread | undefined =>
  index < 0 ? coverSpread(book) : spreadsOf(book)[index]

export const spreadIndexOf = (book: Book, pageId: Id): number =>
  pageId === book.cover.id
    ? -1
    : pageId === book.insideCovers?.back.id
      ? book.pages.length / 2
      : Math.ceil(book.pages.findIndex(({ id }) => id === pageId) / 2)

export const pageLeft = (book: Book, page: Page): number =>
  page.kind !== 'cover' && sideOf(book, page) === 'left' ? -book.spec.trim.width : 0

export function facingPages(book: Book, pageId: Id): [Page, Page] | null {
  const index = book.pages.findIndex(({ id }) => id === pageId)
  const left = index % 2 ? index : index - 1
  const [first, second] = [book.pages[left], book.pages[left + 1]]
  return index > 0 && first && second ? [first, second] : null
}

export const trimBox = (book: Book, page: Page): Box => ({
  x: pageLeft(book, page),
  y: 0,
  ...(page.kind === 'cover' ? coverSheet(book).trim : book.spec.trim),
})

export function safeBox(book: Book, page: Page): Box {
  if (page.kind === 'cover') return coverGeometry(book).safe.front
  const { x, y, width, height } = trimBox(book, page)
  const margin = Math.min(book.spec.profile.safeMargin, width / 2, height / 2)
  const inside = Math.min(insideMargin(book), width - margin)
  const left = sideOf(book, page) === 'right' ? inside : margin
  return {
    x: x + left,
    y: y + margin,
    width: width - inside - margin,
    height: height - 2 * margin,
  }
}

export function printedBox(book: Book, spread: Spread): Box {
  return union(
    spreadPages(spread).map((page) => {
      const box = bleedBox(sheetOf(book, page))
      return { ...box, x: box.x + pageLeft(book, page) }
    }),
  )
}

const shifted = <T extends Box>(object: T, by: number): T => ({
  ...object,
  x: object.x + by,
})

export const spreadObjects = (book: Book, spread: Spread): SpreadObject[] =>
  spreadPages(spread).flatMap((page) =>
    page.objects.map((object) => ({
      pageId: page.id,
      object: shifted(object, pageLeft(book, page)),
    })),
  )

export const pageUnder = ({ left, right }: Spread, x: number): Page => {
  const page = x < 0 ? (left ?? right) : (right ?? left)
  if (!page) throw new Error('This spread has no pages')
  return page
}

function cluster(page: Page, id: Id): PageObject[] {
  const found = new Set([id])
  for (let size = 0; size !== found.size;) {
    size = found.size
    const groups = new Set(
      page.objects.flatMap((object) =>
        found.has(object.id) && object.groupId ? [object.groupId] : [],
      ),
    )
    for (const object of page.objects) {
      const caption = object.kind === 'photo' ? object.captionId : null
      if (object.groupId && groups.has(object.groupId)) found.add(object.id)
      if (caption && found.has(object.id)) found.add(caption)
      if (caption && found.has(caption)) found.add(object.id)
    }
  }
  return page.objects.filter((object) => found.has(object.id))
}

const placeOf = (objects: Turned[], left: number): Box => shifted(union(objects.map(bounds)), left)

const same = (object: PageObject, values: ObjectValues): boolean =>
  Object.entries(values).every(([key, value]) => object[key as keyof PageObject] === value)

export function changeOnSpread(book: Book, spread: Spread, changes: ObjectChanges): Command[] {
  const reach = book.spec.profile.bleed.inside + 0.01
  const isAcross = ({ x, width }: Box) => x < -reach && x + width > reach
  return spreadPages(spread).flatMap((page) => {
    const left = pageLeft(book, page)
    const placed = page.objects.flatMap((object) => {
      const values = changes[object.id]
      if (!values) return []
      const local = values.x === undefined ? values : { ...values, x: values.x - left }
      return same(object, local) ? [] : [{ object, local }]
    })
    const moving = new Set(
      placed.filter(({ local }) => local.x !== undefined).map(({ object }) => object.id),
    )
    const homes = new Map(
      placed.map(({ object }) => {
        const all = cluster(page, object.id)
        if (!all.every(({ id }) => moving.has(id))) return [object.id, page]
        const next = all.map((item) => ({
          ...item,
          ...placed.find((each) => each.object.id === item.id)?.local,
        }))
        const [before, after] = [placeOf(all, left), placeOf(next, left)]
        const stays = isAcross(before) && isAcross(after)
        return [object.id, stays ? page : pageUnder(spread, center(after).x)]
      }),
    )
    const staying = placed.filter(({ object }) => homes.get(object.id) === page)
    const leaving = placed.filter(({ object }) => homes.get(object.id) !== page)
    const target = leaving[0] && homes.get(leaving[0].object.id)
    const above =
      target?.id === spread.right?.id
        ? target?.objects.findIndex((object) =>
            leaving.some((item) => touches(shifted(bounds(item.object), left), bounds(object))),
          )
        : undefined
    return [
      ...(staying.length
        ? [
            {
              type: 'changeObjects' as const,
              pageId: page.id,
              objects: Object.fromEntries(staying.map(({ object, local }) => [object.id, local])),
            },
          ]
        : []),
      ...(target
        ? [
            {
              type: 'deleteObjects' as const,
              pageId: page.id,
              objectIds: leaving.map(({ object }) => object.id),
            },
            {
              type: 'addObjects' as const,
              pageId: target.id,
              objects: leaving.map(({ object, local }) =>
                shifted({ ...object, ...local } as PageObject, left - pageLeft(book, target)),
              ),
              ...(above !== undefined && above >= 0 && { at: above }),
            },
          ]
        : []),
    ]
  })
}
