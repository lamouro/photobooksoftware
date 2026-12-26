import {
  inSteps,
  allPages,
  applyCommands,
  blankPage,
  type Book,
  type Command,
  coverGeometry,
  facingPages,
  type Id,
  type Layout,
  type Page,
  pageLimits,
  type Photo,
  photosOn,
  type Theme,
} from '@photobook/core'
import { applyLayout, applyLayouts, captionsOn, cropLoss, movablePhotos } from './apply.ts'
import {
  atMost,
  dateRange,
  inOrder,
  type PhotoChapter,
  type PhotoOrder,
  splitChapters,
} from './chapters.ts'
import { withCover } from './cover.ts'
import { coverLayouts } from './cover-layouts.ts'
import { mastheadCover } from './magazine-layouts.ts'
import { cutFaces, dpiIn, Filler, isWordless, type Option } from './fill.ts'
import { arrange, findLayout, photoSlots } from './layout.ts'
import { lostBetween } from './lost.ts'
import { isFrame, isText, isTyped, type NextId } from './objects.ts'
import { blankLayout, pageLayouts } from './page-layouts.ts'
import { allot, cutPages, openerFor, type Run, type Section, spreadNumbers } from './page-sizes.ts'
import { poorPhotos, scorePhotos } from './quality.ts'
import { field, makeLayouts } from './slots.ts'
import { spreadLayouts } from './spread-layouts.ts'
import { applyTheme } from './theme.ts'
import { withTray } from './tray.ts'

export type DraftChoices = {
  photoIds: Id[] | null
  theme: Theme | null
  pages: number | null
  perPage: number[]
  picked: Id[] | null
  order: PhotoOrder
  chapters: 'date' | 'album' | 'none'
  skipPoor: boolean
  captions: 'date' | 'caption' | 'none'
  into: 'end' | 'replace'
  after: Id | null
  seed: number
}
export type LeftOut = {
  photoId: Id
  reason: 'hidden' | 'blurry' | 'duplicate' | 'alreadyUsed' | 'noRoom' | 'notChosen' | 'notPicked'
}
export type DraftPlan = {
  photos: number
  chapters: number
  pages: number
  leftOut: LeftOut[]
  words: string[]
}
export type Draft = DraftPlan & { commands: Command[]; placed: Id[]; blankPages: number }

type Collected = Pick<DraftPlan, 'leftOut' | 'words'> & {
  photos: Photo[]
  fixed: Set<number>
  staying: Set<Id>
}
type Prepared = DraftPlan & {
  groups: PhotoChapter[]
  sizes: number[]
  musts: number[][]
  numbers: number[]
  fixed: Set<number>
  scores: Map<Id, number>
}
type SortedPage = {
  index: number
  photos: Photo[]
  isTitle: boolean
  isFeature: boolean
}

export const usualChoices: DraftChoices = {
  photoIds: null,
  theme: null,
  pages: null,
  perPage: [1, 2, 4, 6],
  picked: null,
  order: 'date',
  chapters: 'date',
  skipPoor: true,
  captions: 'none',
  into: 'end',
  after: null,
  seed: 1,
}

const mostChapters = 12
const mostOnPage = 9
const featureEvery = 6

const [titlePage, wordPage] = [
  makeLayouts('page', {
    'title-page': [
      'Title page',
      field('bookTitle', 'title', [0, 0.2, 1, 0.28], { verticalAlign: 'bottom' }),
      field('bookSubtitle', 'subtitle', [0, 0.5, 1, 0.12]),
      field('author', 'subtitle', [0, 0.86, 1, 0.14], { verticalAlign: 'bottom' }),
    ],
  })[0],
  findLayout(pageLayouts, 'chapter-opener'),
] as [Layout, Layout]
export { titlePage }

function randomFrom(seed: number): () => number {
  let state = Math.trunc(seed) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

function newIds(book: Book, seed: number): NextId {
  const used = [
    ...Object.keys(book.stories),
    ...book.chapters.map(({ id }) => id),
    ...allPages(book).flatMap(({ id, objects }) => [
      id,
      ...objects.flatMap((object) => [object.id, object.groupId ?? '']),
    ]),
  ]
  const base = `draft-${Math.trunc(seed) >>> 0}`
  let round = 0
  while (used.some((id) => id.startsWith(`${base}-${round}-`))) round++
  let count = 0
  return () => `${base}-${round}-${count++}`
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const isLeft = (index: number) => index % 2 === 1

function keepsCover({ cover, stories, wall }: Book, { into, after }: DraftChoices): boolean {
  const isOwn = cover.objects.some(
    (object) =>
      (isText(object) && isTyped(stories[object.storyId])) || (isFrame(object) && !cover.layoutId),
  )
  const isAdding = into === 'end' || after !== null
  return Boolean(wall) || cover.locked || isOwn || (isAdding && cover.objects.length > 0)
}

export const notInBook = (leftOut: LeftOut[]): LeftOut[] =>
  leftOut.filter(({ reason }) => reason !== 'alreadyUsed')

function collect(book: Book, choices: DraftChoices): Collected {
  const { into, after, skipPoor, picked } = choices
  const leftOut: LeftOut[] = []
  const without = (photos: Photo[], ids: Set<Id>, reason: LeftOut['reason']) =>
    photos.filter(({ id }) => {
      if (ids.has(id)) leftOut.push({ photoId: id, reason })
      return !ids.has(id)
    })
  const until = after === null ? -1 : book.pages.findIndex(({ id }) => id === after)
  const fixed = new Set(
    book.pages.flatMap((page, index) =>
      into === 'end' || page.locked || index <= until ? [index] : [],
    ),
  )
  const inside: Book = {
    ...book,
    theme: null,
    cover: { ...book.cover, background: null, objects: [], tray: [] },
  }
  const staying = { ...inside, pages: book.pages.filter((_, index) => fixed.has(index)) }
  const stays = new Set(staying.pages.map(({ id }) => id))
  const replaced = lostBetween(inside, {
    ...staying,
    notes: book.notes.filter(({ pageId }) => stays.has(pageId)),
  })
  const all = Object.values(book.photos)
  const wanted = (choices.photoIds ?? all.map(({ id }) => id)).flatMap(
    (id) => book.photos[id] ?? [],
  )
  let photos = [...new Set(wanted)]
  const chosen = new Set(photos.map(({ id }) => id))
  for (const photoId of replaced.photoIds) {
    if (!chosen.has(photoId)) leftOut.push({ photoId, reason: 'notChosen' })
  }
  photos = without(photos, new Set(all.flatMap(({ id, hidden }) => (hidden ? [id] : []))), 'hidden')
  photos = without(photos, photosOn(staying), 'alreadyUsed')
  if (skipPoor || picked) {
    const kept = new Set(picked)
    const { blurry, spare } = poorPhotos(photos)
    const unwanted = (ids: Set<Id>) => new Set([...ids].filter((id) => !kept.has(id)))
    photos = without(photos, unwanted(blurry), 'blurry')
    photos = without(photos, unwanted(spare), 'duplicate')
    if (picked) {
      const others = photos.flatMap(({ id }) => (kept.has(id) ? [] : [id]))
      photos = without(photos, new Set(others), 'notPicked')
    }
  }
  const cover = keepsCover(book, choices) ? book.cover : staying.cover
  return {
    photos,
    fixed,
    leftOut,
    words: replaced.words,
    staying: photosOn({ ...staying, cover }),
  }
}

export const photosToSort = (book: Book, choices: DraftChoices): Photo[] =>
  collect(book, { ...choices, picked: null, skipPoor: false }).photos

function groupsOf(book: Book, choices: DraftChoices, photos: Photo[]): PhotoChapter[] {
  const { chapters, order, after } = choices
  const by = chapters === 'date' && order !== 'date' ? 'none' : chapters
  const until = book.pages.findIndex(({ id }) => id === after)
  const before = photosOn({
    ...book,
    theme: null,
    cover: { ...book.cover, background: null, objects: [] },
    pages: after === null ? [] : book.pages.slice(0, until + 1),
  })
  const earlier = [...before].flatMap((id) => book.photos[id] ?? [])
  const isNew = new Set(photos)
  const found = splitChapters(
    inOrder([...earlier, ...photos], order),
    by,
    book.albums,
    mostChapters,
  )
  return found.flatMap((group) => {
    const own = group.photos.filter((photo) => isNew.has(photo))
    const isBegun = own.length < group.photos.length
    return own.length ? [{ name: isBegun ? null : group.name, photos: own }] : []
  })
}

const sectionsOf = (groups: PhotoChapter[]): Section[] =>
  groups.map(({ name, photos }) => ({
    count: photos.length,
    hasTitle: name !== null && groups.length > 1,
  }))

function freePages(fixed: Set<number>, pages: number): number[] {
  const free = Array.from({ length: pages }, (_, index) => index).filter(
    (index) => !fixed.has(index),
  )
  return free[0] === 0 ? free.slice(1) : free
}

function leastThat(most: number, works: (amount: number) => boolean): number {
  let [few, many] = [0, most]
  while (many - few > 1) {
    const middle = Math.floor((few + many) / 2)
    if (works(middle)) many = middle
    else few = middle
  }
  return many
}

function prepare(book: Book, choices: DraftChoices): Prepared {
  const { photos: found, fixed, leftOut, words, staying } = collect(book, choices)
  const ticked = choices.perPage.filter((size) => Number.isInteger(size) && size > 0)
  const numbers = [...new Set(ticked.length ? ticked : usualChoices.perPage)].toSorted(
    (a, b) => a - b,
  )
  const scores = scorePhotos(found)
  const { least, most } = pageLimits(book.spec)
  const lowest = inSteps(book.spec, Math.max(least, ...[...fixed].map((index) => index + 1)))
  const endless = freePages(fixed, 2 * found.length + fixed.size + mostChapters * 4)
  const starts = (at: number) => isLeft(endless[at] ?? 1)
  const lastPage = (groups: PhotoChapter[]) => {
    const sections = sectionsOf(groups)
    const musts = spreadNumbers(sections, numbers)
    const sizes = groups.length ? allot(sections, starts, numbers, musts, null) : []
    return (endless[sum(sizes ?? []) - 1] ?? 0) + 1
  }
  const plan = (kept: Photo[], pages: number, needsAll = true) => {
    const free = freePages(fixed, pages)
    if (!kept.length || !free.length) return null
    const groups = atMost(groupsOf(book, choices, kept), Math.max(1, Math.floor(free.length / 2)))
    const sections = sectionsOf(groups)
    const musts = needsAll ? spreadNumbers(sections, numbers) : []
    const sizes = allot(sections, starts, numbers, musts, free.length)
    return sizes && { kept, groups, sizes, musts }
  }
  const asked = choices.pages ?? lastPage(groupsOf(book, choices, found))
  const pages = Math.min(most, Math.max(lowest, inSteps(book.spec, asked)))
  const lowestFirst = found.toSorted((a, b) => (scores.get(a.id) ?? 0) - (scores.get(b.id) ?? 0))
  const without = (amount: number) => {
    const surplus = new Set(lowestFirst.slice(0, amount))
    return found.filter((photo) => !surplus.has(photo))
  }
  const best =
    plan(found, pages) ??
    plan(found, pages, false) ??
    plan(without(leastThat(found.length, (amount) => plan(without(amount), pages) !== null)), pages)
  const { kept, groups, sizes, musts } = best ?? { kept: [], groups: [], sizes: [], musts: [] }
  const placed = new Set(kept)
  return {
    photos: kept.length,
    chapters: groups.filter(({ name }) => name !== null).length,
    pages: found.length ? pages : Math.max(lowest, book.pages.length),
    leftOut: [
      ...leftOut,
      ...lowestFirst
        .filter((photo) => !placed.has(photo))
        .map(({ id }) => ({ photoId: id, reason: 'noRoom' as const })),
    ].map(({ photoId, reason }) => ({
      photoId,
      reason: staying.has(photoId) ? 'alreadyUsed' : reason,
    })),
    words,
    groups,
    sizes,
    musts,
    numbers,
    fixed,
    scores,
  }
}

export function planDraft(book: Book, choices: DraftChoices): DraftPlan {
  const { photos, chapters, pages, leftOut, words } = prepare(book, choices)
  return { photos, chapters, pages, leftOut, words }
}

function sortPages(book: Book, prepared: Prepared, random: () => number): SortedPage[][] {
  const { groups, sizes, musts, numbers, pages, fixed, scores } = prepared
  const free = freePages(fixed, pages)
  const sections = sectionsOf(groups)
  const scoreOf = ({ id }: Photo) => scores.get(id) ?? 0
  const top = (photos: Photo[]) => photos.reduce((a, b) => (scoreOf(b) > scoreOf(a) ? b : a))
  const openerOf = (at: number) => {
    const section = sections[at]
    return section && openerFor(section, sizes[at] ?? 0, numbers, musts[at] ?? [])
  }
  const make = (must: number[]) => {
    let start = 0
    let run: Run = { size: 0, length: 0 }
    return groups.map(({ photos }, at) => {
      const own = free.slice(start, (start += sizes[at] ?? 0))
      const opener = openerOf(at)
      const hero = top(photos)
      const opened: SortedPage[] = []
      const add = (isTitle: boolean, shown: Photo[]) =>
        opened.push({
          index: own[opened.length] ?? 0,
          photos: shown,
          isTitle,
          isFeature: shown.length > 0,
        })
      if (opener === 'photo') add(false, [hero])
      if (opener !== 'none') {
        add(true, [])
        run = { size: 0, length: 0 }
      }
      const rest = opener === 'photo' ? photos.filter((photo) => photo !== hero) : photos
      const left = own.slice(opened.length)
      if (!left.length) return opened
      const cut = cutPages(numbers, {
        photos: rest,
        pages: left.length,
        scores,
        random,
        from: run,
        thenOne: openerOf(at + 1) === 'photo',
        must: (musts[at] ?? []).filter((size) => must.includes(size)),
      })
      ;({ run } = cut)
      let from = 0
      return [
        ...opened,
        ...left.map((index, page) => ({
          index,
          photos: rest.slice(from, (from += cut.sizes[page] ?? 0)),
          isTitle: false,
          isFeature: false,
        })),
      ]
    })
  }
  const missing = (made: SortedPage[][]) => {
    const used = new Set(made.flat().map(({ photos }) => photos.length))
    return musts.flat().filter((size) => !used.has(size))
  }
  const withAll = (must: number[]): SortedPage[][] => {
    const made = make(must)
    const others = missing(made).filter((size) => !must.includes(size))
    return others.length ? withAll([...must, ...others]) : made
  }
  const sorted = withAll([])
  addFeatures(book, sorted.flat(), scoreOf)
  return sorted
}

const spreadOf = (index: number) => Math.ceil(index / 2)

function addFeatures(book: Book, pages: SortedPage[], scoreOf: (photo: Photo) => number): void {
  const fills = ({ photos: [photo, another] }: SortedPage) =>
    photo !== undefined && !another && canFill(book, photo)
  for (const page of pages) page.isFeature &&= fills(page)
  const opened = pages.flatMap(({ isFeature, index }) => (isFeature ? [spreadOf(index)] : []))
  let last = 0
  for (const { index } of pages) {
    const spread = spreadOf(index)
    if (opened.includes(spread)) last = spread
    if (spread - last < featureEvery - 1) continue
    const chosen = pages
      .filter((page) => {
        const own = spreadOf(page.index)
        const isNear = opened.some((open) => Math.abs(open - own) < 2)
        return own >= spread && own <= spread + 3 && !isNear && fills(page)
      })
      .toSorted((a, b) => sum(b.photos.map(scoreOf)) - sum(a.photos.map(scoreOf)))[0]
    if (!chosen) continue
    chosen.isFeature = true
    last = spreadOf(chosen.index)
  }
}

function canFill(book: Book, photo: Photo): boolean {
  const { trim, profile } = book.spec
  const { top, bottom, outside } = profile.bleed
  const page = { x: 0, y: 0, width: trim.width + outside, height: trim.height + top + bottom }
  return dpiIn(photo, page) >= 200 && !cutFaces(photo, page)
}

function coverCommands(
  book: Book,
  photos: Photo[],
  scores: Map<Id, number>,
  random: () => number,
  nextId: NextId,
): Command[] {
  const { cover } = book
  const { front } = coverGeometry(book).panels
  if (!photos.length) return []
  const overlaid = new Set(['cover-label', 'cover-wraparound', 'cover-full', 'cover-words'])
  const choices = (book.spec.size === 'magazine' ? mastheadCover : coverLayouts)
    .filter(({ id }) => !overlaid.has(id))
    .flatMap((layout) => {
      const frame = arrange(book, cover.id, layout).find(({ slot }) => slot.kind === 'photo')
      const jitter = random() * 0.35
      return photos.flatMap((photo) => {
        if (!frame) return []
        const print = Math.min(1, dpiIn(photo, frame.whole) / 200)
        const value =
          (scores.get(photo.id) ?? 0) / 100 -
          cropLoss(photo, frame.whole) * 0.8 -
          cutFaces(photo, frame.whole) +
          Math.min(1, frame.whole.width / front.width) * 0.6 +
          print +
          jitter
        return [{ layout, photo, value }]
      })
    })
  const best = choices.toSorted((a, b) => b.value - a.value)[0]
  return best
    ? applyLayout(book, cover.id, best.layout, {
        photoIds: [best.photo.id],
        skipEmpty: true,
        nextId,
      }).commands
    : []
}

const everyLayout = [...pageLayouts, ...spreadLayouts]
const draftLayouts = everyLayout.filter(isWordless)

type Build = {
  book: Book
  commands: Command[]
  pages: Page[]
  nextId: NextId
}

function startBuild(
  book: Book,
  pages: number,
  fixed: Set<number>,
  theme: Theme | null,
  seed: number,
): Build {
  const nextId = newIds(book, seed)
  const staying = new Set(book.pages.flatMap(({ id }, index) => (fixed.has(index) ? [id] : [])))
  const isNewLook = theme && JSON.stringify(theme) !== JSON.stringify(book.theme)
  const commands: Command[] = isNewLook
    ? applyTheme(book, theme, everyLayout, { staying, nextId })
    : []
  const removed = book.pages.flatMap(({ id }, index) => (fixed.has(index) ? [] : [id]))
  if (removed.length) commands.push({ type: 'deletePages', pageIds: removed })
  const added: Page[] = []
  let run: Page[] = []
  for (let index = 0; index <= pages; index++) {
    if (index < pages && !fixed.has(index)) {
      run.push({ ...blankPage(), id: nextId() })
      continue
    }
    if (run.length) commands.push({ type: 'addPages', at: index - run.length, pages: run })
    added.push(...run)
    run = []
  }
  return { book: applyCommands(book, commands), commands, pages: added, nextId }
}

const isAutomatic = (title: string) => !title.trim() || title === 'Untitled book'

export function draftBook(book: Book, choices: DraftChoices): Draft {
  const prepared = prepare(book, choices)
  const { fixed, pages, groups, scores } = prepared
  const kept = groups.flatMap(({ photos }) => photos)
  const random = randomFrom(choices.seed)
  const build = startBuild(book, pages, fixed, choices.theme, choices.seed)
  const { commands, nextId } = build
  let working = build.book
  const run = (next: Command[]) => {
    commands.push(...next)
    working = applyCommands(working, next)
  }
  const range = dateRange(kept)
  if (isAutomatic(book.title) && range && choices.after === null) {
    run([{ type: 'changeBook', values: { title: range } }])
  }
  const spacingLayouts = (id: Id, layout: Layout, photoIds: Id[]) =>
    applyLayout(working, id, layout, {
      photoIds,
      bySlot: true,
      captions: choices.captions,
      skipEmpty: true,
      nextId,
    }).commands
  const pageAt = (index: number | undefined): Id | undefined =>
    index === undefined ? undefined : working.pages[index]?.id

  const steps: Command[] = []
  const placed: Id[] = []
  const hasTitlePage = !fixed.has(0) && pages > 1 && kept.length > 0
  const first = pageAt(0)
  if (hasTitlePage && first) {
    steps.push(...spacingLayouts(first, titlePage, []))
    steps.push({ type: 'changePage', pageId: first, values: { numberHidden: true } })
  }
  const sorted = kept.length ? sortPages(working, prepared, random) : []
  const chapterStarts = sorted.map(([page]) => pageAt(page?.index))
  const filler = new Filler(working, draftLayouts, random)
  const spreads = Map.groupBy(sorted.flat(), ({ index }) => spreadOf(index))
  for (const spread of spreads.values()) {
    const asked = spread.flatMap(({ index, photos, isTitle, isFeature }) => {
      const pageId = pageAt(index)
      if (pageId && isTitle) steps.push(...spacingLayouts(pageId, wordPage, []))
      if (!pageId || !photos.length) return []
      const on = isLeft(index) ? ('left' as const) : ('right' as const)
      return [{ pageId, on, photos, isFeature }]
    })
    const parts = asked.length ? filler.fill(asked) : []
    for (const [at, { layout, photoIds }] of parts.entries()) {
      const pageId = asked[at]?.pageId
      if (layout && pageId) steps.push(...spacingLayouts(pageId, layout, photoIds))
      placed.push(...photoIds)
    }
  }
  run(steps)

  const chapters = groups.flatMap(({ name }, index) => {
    const startPageId = chapterStarts[index]
    return name !== null && startPageId ? [{ id: nextId(), name, startPageId }] : []
  })
  const remaining = new Set(working.pages.map(({ id }) => id))
  const before = book.chapters.filter(
    ({ startPageId }) =>
      remaining.has(startPageId) && !chapters.some((item) => item.startPageId === startPageId),
  )
  run([{ type: 'changeBook', values: { chapters: [...before, ...chapters] } }])
  const cover = keepsCover(book, choices)
    ? []
    : coverCommands(working, kept, scores, random, nextId)
  const all = [...withCover(book, commands), ...cover]
  const lost = lostBetween(book, applyCommands(book, all))
  const known = new Set([...placed, ...prepared.leftOut.map(({ photoId }) => photoId)])
  const leftOut: LeftOut[] = [
    ...prepared.leftOut,
    ...lost.photoIds
      .filter((id) => !known.has(id))
      .map((photoId) => ({ photoId, reason: 'notChosen' as const })),
  ]
  const used = sum(prepared.sizes) + Number(hasTitlePage)
  return {
    commands: all,
    placed,
    blankPages: Math.max(0, pages - fixed.size - used),
    leftOut,
    words: lost.words,
    photos: placed.length,
    chapters: chapters.length,
    pages,
  }
}

const keyOf = ({ parts }: Option) => parts.map(({ layout }) => layout?.id).join(' ')

export function redoSpread(book: Book, pageId: Id, turn: number): Command[] {
  const both = facingPages(book, pageId)
  const pages = (both ?? book.pages.filter(({ id }) => id === pageId)).filter(
    ({ locked, objects }) => !locked && (objects.some(isFrame) || !objects.some(isText)),
  )
  const photos = movablePhotos(book, pages).flatMap((id) => book.photos[id] ?? [])
  const [first, second] = pages
  if (!first || !photos.length) return []
  const isRight = !second && both?.[0].id !== first.id
  const ids = second
    ? { left: first.id, right: second.id }
    : { [isRight ? 'right' : 'left']: first.id }
  const filler = new Filler(book, draftLayouts, () => 0)
  const scores = scorePhotos(photos)
  const hero = photos.reduce((a, b) => ((scores.get(b.id) ?? 0) > (scores.get(a.id) ?? 0) ? b : a))
  const options = [
    ...filler.rank(photos, ids, null),
    ...filler.rank(photos, ids, photos.length <= mostOnPage + 1 ? hero : null),
  ].toSorted((a, b) => a.cost - b.cost)
  const now = pages.map(({ layoutId }) => layoutId).join(' ')
  const different = [
    ...new Map(options.toReversed().map((option) => [keyOf(option), option])).values(),
  ]
    .toReversed()
    .filter((option) => keyOf(option) !== now)
  const option = different[turn % Math.max(1, different.length)]
  if (!option) return []
  const targets = option.parts.map(({ layout, on }) => ({
    pageId: (on === 'right' ? (second ?? first) : first).id,
    layout: layout ?? blankLayout,
  }))
  const photoIds = option.parts.flatMap((part) => part.photoIds)
  const captions = captionsOn(book, pages)
  const applied = applyLayouts(book, targets, {
    photoIds,
    bySlot: true,
    ...(captions && { captions }),
  })
  return withTray(
    book,
    pages.map(({ id }) => id),
    applied,
  )
}

export function autoflow(
  book: Book,
  layout: Layout,
  {
    photoIds,
    order,
    into,
  }: { photoIds: Id[] | null; order: PhotoOrder; into: DraftChoices['into'] },
): Draft {
  const choices = {
    ...usualChoices,
    photoIds,
    order,
    into,
    skipPoor: false,
    chapters: 'none',
  } as const
  const count = photoSlots(layout).length
  const { least, most } = pageLimits(book.spec)
  const { photos, fixed, leftOut, words } = collect(book, choices)
  const kept = inOrder(photos, order)
  const isSpread = layout.kind === 'spread'
  if (!count || layout.kind === 'cover') throw new Error('Choose a page layout that holds photos')
  const placed: Id[] = []
  const targets: { index: number; photoIds: Id[] }[] = []
  const isFree = (index: number) => index >= 0 && index < most && !fixed.has(index)
  for (let index = 0; index < most && placed.length < kept.length; index++) {
    if (!isFree(index) || (isSpread && (!isLeft(index) || !isFree(index + 1)))) continue
    const ids = kept.slice(placed.length, placed.length + count).map(({ id }) => id)
    placed.push(...ids)
    targets.push({ index, photoIds: ids })
  }
  const end = Math.max(-1, ...fixed, ...targets.map(({ index }) => index + Number(isSpread))) + 1
  const pages = inSteps(book.spec, Math.max(least, end))
  const { commands, nextId, book: working } = startBuild(book, pages, fixed, null, 1)
  for (const { index, photoIds: ids } of targets) {
    const id = working.pages[index]?.id
    if (id) commands.push(...applyLayout(working, id, layout, { photoIds: ids, nextId }).commands)
  }
  const unplaced = kept
    .slice(placed.length)
    .map(({ id }) => ({ photoId: id, reason: 'noRoom' as const }))
  return {
    commands: withCover(book, commands),
    placed,
    leftOut: [...leftOut, ...unplaced],
    words,
    photos: placed.length,
    chapters: 0,
    pages,
    blankPages: pages - fixed.size - targets.length * (isSpread ? 2 : 1),
  }
}
