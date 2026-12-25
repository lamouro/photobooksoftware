import type { Book, Id, Page, PageObject } from './book.ts'
import type { Command } from './commands.ts'
import { blankPages, newId } from './create.ts'
import { pagesToAdd } from './limits.ts'
import { type Spread, spreadPages, spreadsOf } from './spread.ts'

export function addSpread(book: Book, index: number): Command[] {
  const at = Math.min(book.pages.length, Math.max(0, 2 * index - 1))
  return [{ type: 'addPages', at, pages: blankPages(pagesToAdd(book, 1)) }]
}

export const isWholeSpread = ({ left, right }: Spread): boolean =>
  left?.kind === 'page' && right?.kind === 'page'

export function deleteSpread(spread: Spread): Command[] {
  return isWholeSpread(spread)
    ? [{ type: 'deletePages', pageIds: spreadPages(spread).map(({ id }) => id) }]
    : []
}

function copyPages(book: Book, pages: Page[]): Command[] {
  const ids = new Map<Id, Id>()
  const fresh = (id: Id): Id => {
    const known = ids.get(id) ?? newId()
    ids.set(id, known)
    return known
  }
  const stories = pages.flatMap(({ objects }) =>
    objects.flatMap((object) => {
      const story = object.kind === 'text' ? book.stories[object.storyId] : undefined
      if (!story) return []
      const { addsPages: _addsPages, ...copied } = story
      return [{ ...copied, id: fresh(story.id) }]
    }),
  )
  const copy = (object: PageObject): PageObject => {
    const placed = {
      ...object,
      id: fresh(object.id),
      groupId: object.groupId && fresh(object.groupId),
    }
    if (placed.kind === 'text') return { ...placed, storyId: fresh(placed.storyId) }
    return placed.kind === 'photo'
      ? { ...placed, captionId: placed.captionId && fresh(placed.captionId) }
      : placed
  }
  const last = pages.at(-1)
  const at = last ? last.order + 1 : 0
  const copies = pages.map((page) => ({
    ...page,
    id: newId(),
    objects: page.objects.map(copy),
  }))
  const spare = blankPages(pagesToAdd(book, copies.length) - copies.length)
  const before = copies.length % 2
  return [
    ...(stories.length ? [{ type: 'putStories' as const, stories }] : []),
    {
      type: 'addPages',
      at,
      pages: [...spare.slice(0, before), ...copies, ...spare.slice(before)],
    },
  ]
}

export const duplicateSpread = (book: Book, spread: Spread): Command[] =>
  copyPages(
    book,
    spreadPages(spread).filter(({ kind }) => kind === 'page'),
  )

export function moveSpread(book: Book, from: number, to: number): Command[] {
  const spreads = spreadsOf(book)
  const [moving, target] = [spreads[from], spreads[to]]
  if (from === to || !moving || !target || !isWholeSpread(moving) || !isWholeSpread(target))
    return []
  const pageIds = spreadPages(moving).map(({ id }) => id)
  return [{ type: 'movePages', pageIds, to: 2 * to - 1 }]
}

export function isJoined({ left, right }: Spread): boolean {
  const groups = new Set(left?.objects.map(({ groupId }) => groupId))
  return right?.objects.some(({ groupId }) => groupId !== null && groups.has(groupId)) ?? false
}

const near = 0.5

export function swapSides(book: Book, spread: Spread): Command[] {
  const { left, right } = spread
  if (!left || !right || isJoined(spread)) return []
  const { width } = book.spec.trim
  const { inside, outside } = book.spec.profile.bleed
  const refit = ({ id, objects }: Page, from: [number, number], to: [number, number]): Command => ({
    type: 'changeObjects',
    pageId: id,
    objects: Object.fromEntries(
      objects.flatMap((object) => {
        const isUpright = object.angle % 180 === 0
        const end = object.x + object.width
        const x = object.x <= near - from[0] ? -to[0] : object.x
        const next = end >= width + from[1] - near ? width + to[1] : end
        const isSame = x === object.x && next === end
        return isUpright && !isSame && next - x >= 1 ? [[object.id, { x, width: next - x }]] : []
      }),
    ),
  })
  return [
    { type: 'swapPages', pageIds: [left.id, right.id] },
    refit(left, [outside, inside], [inside, outside]),
    refit(right, [inside, outside], [outside, inside]),
    ...[left, right].flatMap((page): Command[] =>
      page.layoutId?.startsWith('spread-')
        ? [{ type: 'changePage', pageId: page.id, values: { layoutId: null } }]
        : [],
    ),
  ]
}
