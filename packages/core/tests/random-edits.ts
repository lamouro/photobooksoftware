import { allPages, type Book, type Command, newId, pageLimits } from '../src/index.ts'
import {
  black,
  crop,
  photoFrame,
  photoRecord,
  spec,
  storyOf,
  textBox,
  twoPages,
} from './sample-book.ts'

export type Random = () => number

export function randomFrom(seed: number): Random {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export function randomEdit(book: Book, random: Random): Command[] {
  const whole = (limit: number) => Math.floor(random() * limit)
  const one = <T>(items: T[]): T => items[whole(items.length)]!
  const photos = Object.values(book.photos)
  const stories = Object.values(book.stories)
  const styles = Object.values(book.styles)
  const page = one(allPages(book))
  const inside = one(book.pages)
  const objects = page.objects.map(({ id }) => id)
  const some = objects.filter(() => random() < 0.5)
  const pair = whole(book.pages.length / 2) * 2
  const pairIds = book.pages.slice(pair, pair + 2).map(({ id }) => id)
  const { least, most } = pageLimits(book.spec)
  const story = storyOf(`Story ${whole(1e9)}`)

  const edits: (() => Command[] | undefined)[] = [
    () =>
      book.pages.length < Math.min(most, 60)
        ? [{ type: 'addPages', at: whole(book.pages.length + 1), pages: twoPages() }]
        : undefined,
    () => (book.pages.length > least ? [{ type: 'deletePages', pageIds: pairIds }] : undefined),
    () => [{ type: 'movePages', pageIds: pairIds, to: whole(book.pages.length - 1) }],
    () => [{ type: 'swapPages', pageIds: [inside.id, one(book.pages).id] }],
    () => [
      {
        type: 'changePage',
        pageId: page.id,
        values: {
          locked: random() < 0.5,
          background: photos.length
            ? { kind: 'photo', photoId: one(photos).id, fade: random(), crop }
            : { kind: 'color', color: black },
        },
      },
    ],
    () =>
      photos.length
        ? [{ type: 'addObjects', pageId: page.id, objects: [photoFrame(one(photos).id)] }]
        : undefined,
    () => [
      { type: 'putStories', stories: [story] },
      { type: 'addObjects', pageId: page.id, objects: [textBox(story.id)], at: 0 },
    ],
    () => [
      {
        type: 'changeObjects',
        pageId: page.id,
        objects: Object.fromEntries(
          some.map((id) => [id, { x: random() * 500, angle: random() * 360 }]),
        ),
      },
    ],
    () => [{ type: 'deleteObjects', pageId: page.id, objectIds: some }],
    () => [{ type: 'reorderObjects', pageId: page.id, objectIds: some, to: whole(4) }],
    () => [
      {
        type: 'groupObjects',
        pageId: page.id,
        objectIds: some,
        groupId: random() < 0.5 ? newId() : null,
      },
    ],
    () =>
      stories.length
        ? [{ type: 'putStories', stories: [storyOf(`Typed ${random()}`, one(stories).id)] }]
        : undefined,
    () => [
      {
        type: 'putStyles',
        styles: [{ ...one(styles), id: random() < 0.5 ? one(styles).id : newId() }],
      },
    ],
    () => {
      const old = one(styles)
      const others = styles.filter(({ id }) => id !== old.id && id !== 'body')
      return others.length && old.id !== 'body'
        ? [{ type: 'deleteStyle', styleId: old.id, replaceWith: one(others).id }]
        : undefined
    },
    () => [
      { type: 'putPhotos', photos: [photoRecord(newId().replaceAll('-', '').padEnd(64, '0'))] },
    ],
    () =>
      photos.length
        ? [{ type: 'putPhotos', photos: [{ ...one(photos), rating: whole(6) }] }]
        : undefined,
    () => (photos.length > 3 ? [{ type: 'deletePhotos', photoIds: [one(photos).id] }] : undefined),
    () => [
      {
        type: 'changeBook',
        values: {
          title: `Title ${whole(1e9)}`,
          spec: { ...spec, trim: { width: 500 + whole(100), height: 720 } },
          chapters: [...book.chapters, { id: newId(), name: 'Next', startPageId: inside.id }].slice(
            -8,
          ),
          notes: [...book.notes, { id: newId(), pageId: inside.id, text: story.id }].slice(-8),
          albums: [
            ...book.albums,
            { id: newId(), name: 'More', photoIds: photos.slice(0, 3).map(({ id }) => id) },
          ].slice(-8),
        },
      },
    ],
  ]
  return one(edits)() ?? randomEdit(book, random)
}
