import type { Book, Id, PageObject, Photo, Point, Side, Story, TextStyle } from './book.ts'
import { moveObjects } from './arrange.ts'
import { applyCommands, type Command, type ObjectValues } from './commands.ts'
import { newId } from './create.ts'
import type { Added } from './frames.ts'
import { type Guard, isId, isListOf, isOneOf, isShape } from './guards.ts'
import {
  changeOnSpread,
  type Spread,
  spreadIndexOf,
  spreadObjects,
  spreadPages,
  spreadAt,
} from './spread.ts'
import { isPageObject, isPhoto, isStory, isStyle } from './valid.ts'

export type Clip = {
  bookId: Id
  objects: { side: Side; object: PageObject }[]
  stories: Story[]
  photos: Photo[]
  styles: TextStyle[]
}

export const isClip: Guard<Clip> = isShape({
  bookId: isId,
  objects: isListOf(isShape({ side: isOneOf('left', 'right'), object: isPageObject }), 10_000),
  stories: isListOf(isStory),
  photos: isListOf(isPhoto),
  styles: isListOf(isStyle),
})

const present = <T>(ids: (Id | null)[], items: Record<Id, T>): T[] =>
  [...new Set(ids)].flatMap((id) => (id && items[id] ? [items[id]] : []))

export function copyObjects(book: Book, spread: Spread, ids: Id[]): Clip {
  const objects = spreadPages(spread).flatMap((page) =>
    page.objects
      .filter(({ id }) => ids.includes(id))
      .map((object) => ({
        side: page === spread.left ? ('left' as const) : ('right' as const),
        object,
      })),
  )
  const stories = present(
    objects.map(({ object }) => (object.kind === 'text' ? object.storyId : null)),
    book.stories,
  )
  return {
    bookId: book.id,
    objects,
    stories,
    photos: present(
      [
        ...objects.map(({ object }) => (object.kind === 'photo' ? object.photoId : null)),
        ...stories.flatMap(({ paragraphs }) => paragraphs.map(({ photoId }) => photoId ?? null)),
      ],
      book.photos,
    ),
    styles: present(
      stories.flatMap(({ paragraphs }) => paragraphs.map(({ styleId }) => styleId)),
      book.styles,
    ),
  }
}

export function pasteObjects(book: Book, spread: Spread, clip: Clip, by: Point): Added {
  const known = new Map<Id, Id>()
  const fresh = (id: Id): Id => {
    const made = known.get(id) ?? newId()
    known.set(id, made)
    return made
  }
  const byFingerprint = new Map(
    Object.values(book.photos).map(({ fingerprint, id }) => [fingerprint, id]),
  )
  const photos = clip.photos.filter(({ fingerprint }) => !byFingerprint.has(fingerprint))
  const photoIds = new Map(
    clip.photos.map(({ id, fingerprint }) => [
      id,
      byFingerprint.get(fingerprint) ?? (Object.hasOwn(book.photos, id) ? fresh(id) : id),
    ]),
  )
  const copied = new Set(clip.objects.map(({ object }) => object.id))
  const paste = (object: PageObject): PageObject => {
    const placed = {
      ...object,
      id: fresh(object.id),
      groupId: object.groupId && fresh(object.groupId),
    }
    if (placed.kind === 'text') return { ...placed, storyId: fresh(placed.storyId) }
    if (placed.kind !== 'photo') return placed
    const { photoId, captionId } = placed
    return {
      ...placed,
      photoId: photoId && (photoIds.get(photoId) ?? null),
      captionId: captionId && copied.has(captionId) ? fresh(captionId) : null,
    }
  }
  const pages = Map.groupBy(clip.objects, ({ side }) => spread[side] ?? spreadPages(spread)[0]!)
  const ids = clip.objects.map(({ object }) => fresh(object.id))
  const commands: Command[] = [
    ...(photos.length
      ? [
          {
            type: 'putPhotos' as const,
            photos: photos.map((photo) => ({ ...photo, id: photoIds.get(photo.id)! })),
          },
        ]
      : []),
    {
      type: 'putStyles',
      styles: clip.styles.filter(({ id }) => !Object.hasOwn(book.styles, id)),
    },
    {
      type: 'putStories',
      stories: clip.stories.map(({ addsPages: _addsPages, ...story }) => ({
        ...story,
        id: fresh(story.id),
        paragraphs: story.paragraphs.map(({ photoId, ...paragraph }) => {
          const placed = photoId && photoIds.get(photoId)
          return placed ? { ...paragraph, photoId: placed } : paragraph
        }),
      })),
    },
    ...[...pages].map(([page, items]): Command => ({
      type: 'addObjects',
      pageId: page.id,
      objects: items.map(({ object }) => paste(object)),
    })),
  ]
  const [first] = spreadPages(spread)
  const placed = applyCommands(book, commands)
  const target = first && spreadAt(placed, spreadIndexOf(book, first.id))
  if (!target) return { ids, commands }
  const objects = spreadObjects(placed, target).map(({ object }) => object)
  const moves = moveObjects(
    objects.filter(({ id }) => ids.includes(id)),
    by,
  )
  return { ids, commands: [...commands, ...changeOnSpread(placed, target, moves)] }
}

export const pasteStep = 12

export function freePasteStep(spread: Spread, clip: Clip): number {
  const taken = spreadPages(spread).flatMap(({ objects }) => objects)
  const isTaken = (by: number) =>
    clip.objects.some(({ object }) =>
      taken.some(
        ({ kind, x, y, width, height }) =>
          kind === object.kind &&
          x === object.x + by &&
          y === object.y + by &&
          width === object.width &&
          height === object.height,
      ),
    )
  let by = 0
  while (isTaken(by)) by += pasteStep
  return by
}

export type StyleClip =
  | { kind: 'photo'; values: ObjectValues }
  | { kind: 'text'; values: ObjectValues; paragraph: Story['paragraphs'][number] | null }

export function copyStyle(book: Book, object: PageObject): StyleClip | null {
  if (object.kind === 'photo') {
    const { shape, cornerRadius, border, shadow, look, background } = object
    return { kind: 'photo', values: { shape, cornerRadius, border, shadow, look, background } }
  }
  if (object.kind !== 'text') return null
  const { verticalAlign, inset, background, columns, columnGap, storyId } = object
  return {
    kind: 'text',
    values: { verticalAlign, inset, background, columns, columnGap },
    paragraph: book.stories[storyId]?.paragraphs[0] ?? null,
  }
}

export function pasteStyle(book: Book, spread: Spread, ids: Id[], clip: StyleClip): Command[] {
  const targets = spreadObjects(book, spread)
    .map(({ object }) => object)
    .filter(({ id, kind, locked }) => ids.includes(id) && kind === clip.kind && !locked)
  const model = clip.kind === 'text' ? clip.paragraph : null
  const styleId = model && Object.hasOwn(book.styles, model.styleId) ? model.styleId : null
  const stories = targets.flatMap((object) => {
    const story = object.kind === 'text' && book.stories[object.storyId]
    if (!story || !model || !styleId) return []
    const look = model.runs[0]?.look
    return [
      {
        ...story,
        paragraphs: story.paragraphs.map(({ runs }) => ({
          styleId,
          ...(model.look && { look: model.look }),
          runs: runs.map(({ look: _look, ...run }) => ({ ...run, ...(look && { look }) })),
        })),
      },
    ]
  })
  return [
    ...changeOnSpread(book, spread, Object.fromEntries(targets.map(({ id }) => [id, clip.values]))),
    ...(stories.length ? [{ type: 'putStories' as const, stories }] : []),
  ]
}
