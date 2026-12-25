import {
  applyCommands,
  allPages,
  blankPage,
  blankPages,
  type Book,
  type Box,
  type Chapter,
  type Command,
  facingPages,
  inSteps,
  type Id,
  isJoined,
  type LinkedBox,
  linkedBoxes,
  newId,
  type Page,
  pageLimits,
  pagesToAdd,
  type Paragraph,
  type Story,
  type TextBox,
  textArea,
} from '@photobook/core'
import { boxHolding, flowOf, flowThrough } from '@photobook/render'
import { type Fonts, paragraphText, placeIn, textIn, wholeRange } from '@photobook/text'
import { plainText } from './objects.ts'

const near = 0.5
const mostRounds = 8
const chapterStyle = 'chapter'
const pageCounts = [150, 300, 500]

const isBlank = ({ objects, background, locked, tray }: Page) =>
  !objects.length && !background && !locked && !tray?.length

const isSamePlace = (a: Box, b: Box) =>
  (['x', 'y', 'width', 'height'] as const).every((key) => Math.abs(a[key] - b[key]) < near)

const boxOn = (book: Book, { page, box }: LinkedBox, index: number): TextBox => {
  const isFacing = (index - book.pages.indexOf(page)) % 2 !== 0
  return {
    ...box,
    ...(isFacing && { x: book.spec.trim.width - box.x - box.width }),
    id: newId(),
    groupId: null,
    locked: false,
    name: null,
  }
}

function boxesAfter(book: Book, last: LinkedBox, count: number): Command[] {
  const next = book.pages.indexOf(last.page) + 1
  const waiting = book.pages.slice(next, next + count)
  const taken = waiting.findIndex((page) => !isBlank(page))
  const free = taken < 0 ? waiting : waiting.slice(0, taken)
  const filled = free.map(({ id }, place): Command => ({
    type: 'addObjects',
    pageId: id,
    objects: [boxOn(book, last, next + place)],
  }))
  const missing = count - free.length
  const after = next + free.length
  const facing = facingPages(book, book.pages[after]?.id ?? '')
  const isSplit = after % 2 === 0 && facing && isJoined({ left: facing[0], right: facing[1] })
  const at = isSplit ? after + 1 : after
  const room = pageLimits(book.spec).most - book.pages.length
  const added = missing ? Math.min(room, pagesToAdd(book, missing)) : 0
  if (added < 1) return filled
  const pages = Array.from({ length: added }, (_, place) => ({
    ...blankPage(),
    objects: place < missing ? [boxOn(book, last, at + place)] : [],
  }))
  return [...filled, { type: 'addPages', at, pages }]
}

const lastBox = (book: Book, storyId: Id): LinkedBox | undefined =>
  linkedBoxes(book, storyId).findLast(({ page }) => page.kind === 'page')

export function continueOnNextPage(book: Book, storyId: Id): Command[] {
  const last = lastBox(book, storyId)
  const commands = last ? boxesAfter(book, last, 1) : []
  if (!commands.length) throw new Error(pageLimits(book.spec).reason)
  return commands
}

const mirrored = ({ spec }: Book, box: Box): Box => ({
  ...box,
  x: spec.trim.width - box.x - box.width,
})

const isInTextArea = (book: Book, page: Page, box: Box): boolean =>
  [box, mirrored(book, box)].some((each) =>
    pageCounts.some((count) => isSamePlace(each, textArea(book, page, count))),
  )

function moveToMargins(book: Book, storyId: Id, next = book): Command[] {
  return linkedBoxes(book, storyId).flatMap(({ page, box }): Command[] => {
    if (page.kind !== 'page') return []
    const area = textArea(next, page)
    const isMoving = !isSamePlace(area, box) && isInTextArea(book, page, box)
    return isMoving ? [{ type: 'changeObjects', pageId: page.id, objects: { [box.id]: area } }] : []
  })
}

export const followMargins = (book: Book, next: Book): Command[] =>
  Object.values(book.stories).flatMap(({ id, addsPages }) =>
    addsPages ? moveToMargins(book, id, next) : [],
  )

function addMissing(book: Book, storyId: Id, fonts: Fonts): Command[] {
  const links = linkedBoxes(book, storyId)
  const last = lastBox(book, storyId)
  if (!last || !flowOf(book, storyId, fonts).isOver) return []
  const more = Array.from({ length: pageLimits(book.spec).most }, () => last)
  const { used } = flowThrough(book, storyId, [...links, ...more], fonts)
  return boxesAfter(book, last, used - links.length)
}

function removeSpare(book: Book, storyId: Id, fonts: Fonts): Command[] {
  const { used } = flowOf(book, storyId, fonts)
  const noted = new Set(book.notes.map(({ pageId }) => pageId))
  const spare = new Set(
    linkedBoxes(book, storyId)
      .slice(Math.max(1, used))
      .map(({ page }) => page)
      .filter(
        ({ id, objects, background, locked, tray }) =>
          objects.length === 1 && !background && !locked && !tray?.length && !noted.has(id),
      ),
  )
  const end = book.pages.findLastIndex((page) => spare.has(page)) + 1
  const start = book.pages.slice(0, end).findLastIndex((page) => !spare.has(page)) + 1
  const after = book.pages.slice(end, start + inSteps(book.spec, end - start))
  const kept = after.findIndex((page) => !isBlank(page) || noted.has(page.id))
  const last = end + (kept < 0 ? after.length : kept)
  const least = Math.max(pageLimits(book.spec).least, book.pages.length - (last - start))
  const count = Math.max(0, book.pages.length - inSteps(book.spec, least))
  const pageIds = book.pages.slice(last - count, last).map(({ id }) => id)
  return pageIds.length ? [{ type: 'deletePages', pageIds }] : []
}

const headings = ({ paragraphs }: Story) =>
  paragraphs.flatMap((paragraph, index) => {
    const name = paragraphText(paragraph)
      .replaceAll(/[\s\ufffc]+/g, ' ')
      .trim()
    return paragraph.styleId === chapterStyle && name ? [{ index, name: name.slice(0, 200) }] : []
  })

function followHeadings(book: Book, story: Story, fonts: Fonts): Command[] {
  const own = book.chapters.filter(({ storyId }) => storyId === story.id)
  const found = headings(story)
  const left = [...own]
  const chapters = found.flatMap(({ index, name }): Chapter[] => {
    const at = own.length === found.length ? 0 : left.findIndex((chapter) => chapter.name === name)
    const id = (at < 0 ? undefined : left.splice(at, 1)[0]?.id) ?? newId()
    const home = boxHolding(book, story.id, { paragraph: index, offset: 0 }, fonts)
    return home?.page.kind === 'page'
      ? [{ id, name, startPageId: home.page.id, storyId: story.id }]
      : []
  })
  const isSame =
    own.length === chapters.length &&
    chapters.every(({ name, startPageId }, index) => {
      const old = own[index]
      return old?.name === name && old.startPageId === startPageId
    })
  if (isSame) return []
  const others = book.chapters.filter(({ storyId }) => storyId !== story.id)
  return [{ type: 'changeBook', values: { chapters: [...others, ...chapters] } }]
}

export function keepInStep(book: Book, fonts: Fonts): Command[] {
  const commands: Command[] = []
  let now = book
  const apply = (added: Command[]) => {
    if (added.length) now = applyCommands(now, added)
    commands.push(...added)
    return added.length > 0
  }
  for (const story of Object.values(book.stories)) {
    if (!story.addsPages || !linkedBoxes(now, story.id).length) continue
    for (let round = 0; round < mostRounds; round++) {
      const steps = [
        apply(moveToMargins(now, story.id)),
        apply(addMissing(now, story.id, fonts)) || apply(removeSpare(now, story.id, fonts)),
        apply(followHeadings(now, story, fonts)),
      ]
      if (!steps.includes(true)) break
    }
  }
  return commands
}

export function addPagesUntilItFits(book: Book, storyId: Id, fonts: Fonts): Command[] {
  const story = book.stories[storyId]
  if (!story) return []
  const start: Command[] = [{ type: 'putStories', stories: [{ ...story, addsPages: true }] }]
  return [...start, ...keepInStep(applyCommands(book, start), fonts)]
}

export function placeText(
  book: Book,
  paragraphs: Paragraph[],
  pageId: Id,
  fonts: Fonts,
): { commands: Command[]; pageId: Id } {
  const story: Story = { id: newId(), paragraphs, addsPages: true }
  const from = book.pages.findIndex(({ id }) => id === pageId)
  const free = book.pages.slice(Math.max(0, from)).find(isBlank)
  const pages = free ? [] : blankPages(pagesToAdd(book, 1))
  const page = free ?? pages[0]!
  const added: Command[] = pages.length ? [{ type: 'addPages', at: book.pages.length, pages }] : []
  const opened = added.length ? applyCommands(book, added) : book
  const box: TextBox = { ...plainText, ...textArea(opened, page), id: newId(), storyId: story.id }
  const start: Command[] = [
    ...added,
    { type: 'putStories', stories: [story] },
    { type: 'addObjects', pageId: page.id, objects: [box] },
  ]
  return {
    commands: [...start, ...keepInStep(applyCommands(book, start), fonts)],
    pageId: page.id,
  }
}

const isBefore = (book: Book, a: LinkedBox, b: LinkedBox): boolean => {
  const pages = allPages(book)
  if (a.page !== b.page) return pages.indexOf(a.page) < pages.indexOf(b.page)
  const isBeside = a.box.y < b.box.y + b.box.height && b.box.y < a.box.y + a.box.height
  return isBeside ? a.box.x < b.box.x : a.box.y < b.box.y
}

const isEmpty = ({ paragraphs }: Story) =>
  paragraphs.every(
    ({ runs, photoId }) => !photoId && runs.every((run) => 'text' in run && !run.text),
  )

const withStory = (links: LinkedBox[], storyId: Id): Command[] =>
  links.map(({ page, box }) => ({
    type: 'changeObjects',
    pageId: page.id,
    objects: { [box.id]: { storyId } },
  }))

export function linkBoxes(book: Book, a: LinkedBox, b: LinkedBox): Command[] {
  const [first, second] = isBefore(book, b, a) ? [b, a] : [a, b]
  const [from, to] = [book.stories[first.box.storyId], book.stories[second.box.storyId]]
  if (!from || !to || from === to) return []
  const paragraphs = [from, to]
    .filter((story) => !isEmpty(story))
    .flatMap((story) => story.paragraphs)
  const addsPages = from.addsPages ?? to.addsPages
  const { objects, id: pageId } = first.page
  const [at, now] = [objects.indexOf(first.box), objects.indexOf(second.box)]
  return [
    {
      type: 'putStories',
      stories: [
        {
          ...from,
          paragraphs: paragraphs.length ? paragraphs : from.paragraphs,
          ...(addsPages && { addsPages }),
        },
      ],
    },
    ...withStory(linkedBoxes(book, to.id), from.id),
    ...(first.page === second.page && now < at
      ? [{ type: 'reorderObjects' as const, pageId, objectIds: [second.box.id], to: at }]
      : []),
  ]
}

export function unlinkBox(book: Book, box: TextBox, fonts: Fonts): Command[] {
  const story = book.stories[box.storyId]
  const links = linkedBoxes(book, box.storyId)
  const at = links.findIndex((link) => link.box.id === box.id)
  if (!story || at < 1) return []
  const whole = wholeRange(story)
  const from = placeIn(story, flowOf(book, story.id, fonts).startOf(at) ?? whole.to)
  const kept = textIn(story, { from: whole.from, to: from })
  const [opening, ...rest] = textIn(story, { from, to: whole.to })
  const isCut = from.offset > 0
  const { photoId: _photoId, ...plain } = opening!
  const { newPage: _newPage, ...look } = plain.look ?? {}
  const moved: Story = {
    ...story,
    id: newId(),
    paragraphs: [
      isCut ? { ...plain, look: { ...look, firstLineIndent: 0, spaceBefore: 0 } } : opening!,
      ...rest,
    ],
  }
  return [
    {
      type: 'putStories',
      stories: [
        { ...story, paragraphs: isCut || kept.length < 2 ? kept : kept.slice(0, -1) },
        moved,
      ],
    },
    ...withStory(links.slice(at), moved.id),
  ]
}
