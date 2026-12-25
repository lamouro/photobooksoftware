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
  momentStarts,
  type PhotoChapter,
  type PhotoOrder,
  splitChapters,
} from './chapters.ts'
import { withCover } from './cover.ts'
import { coverLayouts } from './cover-layouts.ts'
import { mastheadCover } from './magazine-layouts.ts'
import { cutFaces, type Density, dpiIn, Filler, type Option } from './fill.ts'
import { arrange, findLayout, photoSlots } from './layout.ts'
import { lostBetween } from './lost.ts'
import { isFrame, isText, isTyped, type NextId } from './objects.ts'
import { pageLayouts } from './page-layouts.ts'
import { blurryPhotos, photoStacks, scorePhotos } from './quality.ts'
import { field, makeLayouts } from './slots.ts'
import { spreadLayouts } from './spread-layouts.ts'
import { applyTheme } from './theme.ts'
import { withTray } from './tray.ts'

export type DraftChoices = {
  photoIds: Id[] | null
  theme: Theme | null
  pages: number | null
  density: Density
  order: PhotoOrder
  chapters: 'date' | 'album' | 'none'
  skipPoor: boolean
  captions: 'date' | 'caption' | 'none'
  into: 'end' | 'replace'
  seed: number
}
export type LeftOut = {
  photoId: Id
  reason: 'hidden' | 'blurry' | 'duplicate' | 'alreadyUsed' | 'noRoom' | 'notChosen'
}
export type DraftPlan = {
  photos: number
  chapters: number
  pages: number
  leftOut: LeftOut[]
  words: string[]
}
export type Draft = DraftPlan & { commands: Command[]; placed: Id[]; blankPages: number }

type Opening = { left?: number; right?: number }
type Prepared = DraftPlan & {
  kept: Photo[]
  groups: PhotoChapter[]
  fixed: Set<number>
  density: Density
}
type Piece = {
  opening: Opening
  photos: Photo[]
  chapter: number
  opens: boolean
  feature: Photo | null
}

export const usualChoices: DraftChoices = {
  photoIds: null,
  theme: null,
  pages: null,
  density: 'balanced',
  order: 'date',
  chapters: 'date',
  skipPoor: true,
  captions: 'none',
  into: 'end',
  seed: 1,
}

const photosPerPage: Record<Density, number> = { airy: 1.5, balanced: 2.5, full: 4 }
const mostChapters = 12
const mostOnSpread = 16
const mostOnPage = 9
const featureEvery = 6

const [titlePage, wordPage, closingPage, blankLayout] = [
  makeLayouts('page', {
    'title-page': [
      'Title page',
      field('bookTitle', 'title', [0, 0.2, 1, 0.28], { verticalAlign: 'bottom' }),
      field('bookSubtitle', 'subtitle', [0, 0.5, 1, 0.12]),
      field('author', 'subtitle', [0, 0.86, 1, 0.14], { verticalAlign: 'bottom' }),
    ],
  })[0],
  findLayout(pageLayouts, 'chapter-opener'),
  findLayout(pageLayouts, 'one-wide-margin'),
  findLayout(pageLayouts, 'blank'),
] as [Layout, Layout, Layout, Layout]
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

const even = (value: number) => 2 * Math.ceil(value / 2)

function prepare(book: Book, choices: DraftChoices, mostPerPage = photosPerPage.full): Prepared {
  const { into, order, skipPoor } = choices
  const leftOut: LeftOut[] = []
  const without = (photos: Photo[], ids: Set<Id>, reason: LeftOut['reason']) =>
    photos.filter(({ id }) => {
      if (ids.has(id)) leftOut.push({ photoId: id, reason })
      return !ids.has(id)
    })
  const fixed = new Set(
    book.pages.flatMap((page, index) => (into === 'end' || page.locked ? [index] : [])),
  )
  const inside: Book = {
    ...book,
    theme: null,
    cover: { ...book.cover, background: null, objects: [], tray: [] },
  }
  const staying = { ...inside, pages: book.pages.filter((_, index) => fixed.has(index)) }
  const used = photosOn(staying)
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
  photos = without(photos, used, 'alreadyUsed')
  if (skipPoor) {
    photos = without(photos, blurryPhotos(photos), 'blurry')
    const spare = photoStacks(photos).flatMap(({ photoIds, best }) =>
      photoIds.filter((id) => id !== best),
    )
    photos = without(photos, new Set(spare), 'duplicate')
  }
  const { least, most } = pageLimits(book.spec)
  const lowest = inSteps(book.spec, Math.max(least, ...[...fixed].map((index) => index + 1)))
  const ideal = even(photos.length / photosPerPage[choices.density]) + fixed.size
  const pages = Math.min(most, Math.max(lowest, inSteps(book.spec, choices.pages ?? ideal)))
  const room = Math.max(0, pages - fixed.size)
  const capacity = room * mostPerPage
  if (photos.length > capacity) {
    const scores = scorePhotos(photos)
    const lowestFirst = photos.toSorted((a, b) => (scores.get(a.id) ?? 0) - (scores.get(b.id) ?? 0))
    const surplus = lowestFirst.slice(0, photos.length - capacity)
    photos = without(photos, new Set(surplus.map(({ id }) => id)), 'noRoom')
  }
  const kept = inOrder(photos, order)
  const by = choices.chapters === 'date' && order !== 'date' ? 'none' : choices.chapters
  const groups = splitChapters(kept, by, book.albums, mostChapters)
  const isTight = photos.length > room * photosPerPage[choices.density]
  return {
    photos: kept.length,
    chapters: groups.filter(({ name }) => name !== null).length,
    pages: photos.length ? pages : Math.max(lowest, book.pages.length),
    leftOut,
    words: replaced.words,
    kept,
    groups,
    fixed,
    density: isTight ? 'full' : choices.density,
  }
}

export function planDraft(book: Book, choices: DraftChoices): DraftPlan {
  const { photos, chapters, pages, leftOut, words } = prepare(book, choices)
  return { photos, chapters, pages, leftOut, words }
}

function openingsFor(pages: number, fixed: Set<number>): Opening[] {
  const isFree = (index: number) => index >= 0 && index < pages && !fixed.has(index)
  return Array.from({ length: pages / 2 + 1 }, (_, index): Opening => {
    const [left, right] = [2 * index - 1, 2 * index]
    return { ...(isFree(left) ? { left } : {}), ...(isFree(right) ? { right } : {}) }
  }).filter(({ left, right }) => left !== undefined || right !== undefined)
}

const roomOn = ({ left, right }: Opening) =>
  Number(left !== undefined) + Number(right !== undefined)
const mostOn = (opening: Opening) => (roomOn(opening) === 2 ? mostOnSpread : mostOnPage)
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

function shareOpenings(counts: number[], openings: number, most: number[]): number[] {
  const atLeast = (comfortable: number) =>
    counts.map((count, index) =>
      Math.max(Math.ceil(count / mostOnSpread), Math.min(comfortable, most[index] ?? 1)),
    )
  const comfortable = atLeast(2)
  const shares = sum(comfortable) <= openings ? comfortable : atLeast(1)
  while (sum(shares) < openings) {
    const next = counts
      .map((count, index) => ({ index, crowd: count / (shares[index] ?? 1) }))
      .filter(({ index }) => (shares[index] ?? 0) < (most[index] ?? 0))
      .toSorted((a, b) => b.crowd - a.crowd)[0]
    if (!next) break
    shares[next.index] = (shares[next.index] ?? 0) + 1
  }
  return shares
}

type Divided = { chapters: PhotoChapter[]; runs: Opening[][] }

function divided(groups: PhotoChapter[], openings: Opening[]): Divided {
  for (let count = Math.min(groups.length, openings.length); count > 0; count--) {
    const chapters = atMost(groups, count)
    const counts = chapters.map(({ photos }) => photos.length)
    const most = counts.map((photos, index) =>
      count > 1 && chapters[index]?.name !== null
        ? 1 + Math.ceil((photos - 1) / 2)
        : Math.ceil(photos / 2),
    )
    let next = 0
    const runs = shareOpenings(counts, openings.length, most).map((share) =>
      openings.slice(next, (next += share)),
    )
    if (runs.every((own, index) => sum(own.map(mostOn)) >= (counts[index] ?? 0))) {
      return { chapters, runs }
    }
  }
  return { chapters: atMost(groups, 1), runs: [openings] }
}

function cutInto(photos: Photo[], openings: Opening[], random: () => number): Photo[][] {
  const starts = momentStarts(photos)
  const weights = openings.map((opening) => roomOn(opening) * (0.7 + 0.6 * random()))
  const scale = photos.length / sum(weights)
  const usual = Math.max(1, photos.length / openings.length)
  let best = new Map<number, { cost: number; sizes: number[] }>([[0, { cost: 0, sizes: [] }]])
  for (const [index, opening] of openings.entries()) {
    const target = (weights[index] ?? 1) * scale
    const next: typeof best = new Map()
    for (const [from, { cost, sizes }] of best) {
      for (let size = 1; size <= mostOn(opening) && from + size <= photos.length; size++) {
        const at = from + size
        const cut = at === photos.length || starts.has(at) ? 0 : 0.35
        const lonely = size < roomOn(opening) ? 0.8 : 0
        const total = cost + ((size - target) / usual) ** 2 + cut + lonely
        if (total < (next.get(at)?.cost ?? Infinity))
          next.set(at, { cost: total, sizes: [...sizes, size] })
      }
    }
    best = next
  }
  let at = 0
  return (best.get(photos.length)?.sizes ?? []).map((size) => photos.slice(at, (at += size)))
}

function choosePieces(
  density: Density,
  { chapters, runs }: Divided,
  scores: Map<Id, number>,
  random: () => number,
): Piece[] {
  const scoreOf = ({ id }: Photo) => scores.get(id) ?? 0
  const top = (photos: Photo[]) => photos.reduce((a, b) => (scoreOf(b) > scoreOf(a) ? b : a))
  const hasWords = (index: number) => chapters[index]?.name !== null && chapters.length > 1
  const pieces = chapters.flatMap(({ photos }, chapter): Piece[] => {
    const own = runs[chapter] ?? []
    const [first, ...others] = own
    if (!first) return []
    const hero = top(photos)
    const rest = photos.filter((photo) => photo !== hero)
    const isRoomy = rest.length <= sum(others.map((opening) => mostOn(opening) * 0.6))
    if (hasWords(chapter) && others.length && roomOn(first) === 2 && isRoomy) {
      return [
        { opening: first, photos: [hero], chapter, opens: true, feature: hero },
        ...cutInto(rest, others.slice(0, rest.length), random).map((part, index) => ({
          opening: others[index] as Opening,
          photos: part,
          chapter,
          opens: false,
          feature: null,
        })),
      ]
    }
    return cutInto([hero, ...rest], own.slice(0, photos.length), random).map((part, index) => ({
      opening: own[index] as Opening,
      photos: part,
      chapter,
      opens: index === 0,
      feature: index === 0 && density !== 'full' ? hero : null,
    }))
  })
  addFeatures(pieces, scoreOf)
  return pieces
}

function addFeatures(pieces: Piece[], scoreOf: (photo: Photo) => number): void {
  let last = 0
  for (let index = 0; index < pieces.length; index++) {
    if (pieces[index]?.feature) last = index
    if (index - last < featureEvery - 1) continue
    const window = [index - 1, index, index + 1].filter(
      (at) => !pieces[at + 1]?.feature && pieces[at] && !pieces[at]?.feature,
    )
    const chosen = window
      .flatMap((at) => (pieces[at]?.photos ?? []).map((photo) => ({ at, photo })))
      .toSorted((a, b) => scoreOf(b.photo) - scoreOf(a.photo))[0]
    const piece = chosen && pieces[chosen.at]
    if (piece) {
      piece.feature = chosen.photo
      last = chosen.at
    }
  }
}

function canFill(book: Book, photo: Photo, { photos }: Piece): boolean {
  const { trim, profile } = book.spec
  const { top, bottom, outside } = profile.bleed
  const page = { x: 0, y: 0, width: trim.width + outside, height: trim.height + top + bottom }
  return photos.length <= mostOnPage + 1 && dpiIn(photo, page) >= 200 && !cutFaces(photo, page)
}

function coverCommands(
  book: Book,
  photos: Photo[],
  scores: Map<Id, number>,
  random: () => number,
  nextId: NextId,
): Command[] {
  const { cover, stories } = book
  const { front } = coverGeometry(book).panels
  const isOwn = cover.objects.some(
    (object) =>
      (isText(object) && isTyped(stories[object.storyId])) || (isFrame(object) && !cover.layoutId),
  )
  if (book.wall || cover.locked || isOwn || !photos.length) return []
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

const draftLayouts = [...pageLayouts, ...spreadLayouts]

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
  const commands: Command[] = theme ? applyTheme(book, theme, draftLayouts) : []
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
  const { kept, fixed, pages } = prepared
  const random = randomFrom(choices.seed)
  const build = startBuild(book, pages, fixed, choices.theme, choices.seed)
  const { commands, nextId } = build
  let working = build.book
  const run = (next: Command[]) => {
    commands.push(...next)
    working = applyCommands(working, next)
  }
  const range = dateRange(kept)
  if (isAutomatic(book.title) && range) {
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
  const scores = scorePhotos(kept)
  const openings = openingsFor(pages, fixed)
  const first = openings[0]
  if (first?.right === 0 && openings.length > 1 && kept.length) {
    openings.shift()
    const id = pageAt(0)
    if (id) {
      steps.push(...spacingLayouts(id, titlePage, []))
      steps.push({ type: 'changePage', pageId: id, values: { numberHidden: true } })
    }
  }
  const used = new Set<number>()
  const placed: Id[] = []
  const chapterStarts: (Id | undefined)[] = []
  const last = openings.at(-1)
  const spare = Math.ceil((kept.length - 1) / 2)
  const closes =
    last?.left === pages - 1 &&
    kept.length > 1 &&
    openings.length > 1 &&
    spare >= openings.length - 1
  let groups = prepared.groups
  if (closes) {
    const group = groups.at(-1)
    const photo = group && group.photos.length > 1 ? group.photos.at(-1) : undefined
    const id = pageAt(last.left)
    if (group && photo && id) {
      openings.pop()
      groups = [...groups.slice(0, -1), { ...group, photos: group.photos.slice(0, -1) }]
      steps.push(...spacingLayouts(id, closingPage, [photo.id]))
      used.add(pages - 1)
      placed.push(photo.id)
    }
  }
  const division = divided(groups, openings)
  const pieces = choosePieces(prepared.density, division, scores, random)
  const filler = new Filler(working, draftLayouts, prepared.density, random)
  for (const piece of pieces) {
    const [left, right] = [pageAt(piece.opening.left), pageAt(piece.opening.right)]
    const at = left ?? right
    if (!at) continue
    if (piece.opens) chapterStarts[piece.chapter] = at
    const feature = piece.feature && canFill(working, piece.feature, piece) ? piece.feature : null
    const wordsOnly = piece.opens && piece.photos.length === 1 && left && right && groups.length > 1
    const ids = { ...(left ? { left } : {}), ...(right && !wordsOnly ? { right } : {}) }
    const option = filler.rank(piece.photos, ids, feature)[0]
    if (!option) throw new Error('No layout holds these photos')
    filler.used(option)
    for (const { layout, photoIds, on } of option.parts) {
      const id = on === 'right' ? right : left
      if (layout && id) steps.push(...spacingLayouts(id, layout, photoIds))
      placed.push(...photoIds)
    }
    if (wordsOnly) steps.push(...spacingLayouts(right, wordPage, []))
    for (const index of [piece.opening.left, piece.opening.right]) {
      if (index !== undefined) used.add(index)
    }
  }
  run(steps)

  const chapters = division.chapters.flatMap(({ name }, index) => {
    const startPageId = chapterStarts[index]
    return name !== null && startPageId ? [{ id: nextId(), name, startPageId }] : []
  })
  const remaining = new Set(working.pages.map(({ id }) => id))
  const before = book.chapters.filter(
    ({ startPageId }) =>
      remaining.has(startPageId) && !chapters.some((item) => item.startPageId === startPageId),
  )
  run([{ type: 'changeBook', values: { chapters: [...before, ...chapters] } }])
  const cover =
    choices.into === 'end' && book.cover.objects.length
      ? []
      : coverCommands(working, kept, scores, random, nextId)
  const all = [...withCover(book, commands), ...cover]
  const lost = lostBetween(book, applyCommands(book, all))
  const isPlaced = new Set(placed)
  const known = new Set([
    ...kept.map(({ id }) => id),
    ...prepared.leftOut.map(({ photoId }) => photoId),
  ])
  const leftOut: LeftOut[] = [
    ...prepared.leftOut,
    ...kept
      .filter(({ id }) => !isPlaced.has(id))
      .map(({ id }) => ({ photoId: id, reason: 'noRoom' as const })),
    ...lost.photoIds
      .filter((id) => !known.has(id))
      .map((photoId) => ({ photoId, reason: 'notChosen' as const })),
  ]
  const free = pages - fixed.size - used.size - (first?.right === 0 && kept.length ? 1 : 0)
  return {
    commands: all,
    placed,
    blankPages: Math.max(0, free),
    leftOut,
    words: lost.words,
    photos: placed.length,
    chapters: chapters.length,
    pages,
  }
}

const keyOf = ({ parts }: Option) => parts.map(({ layout }) => layout?.id).join(' ')

export function redoSpread(
  book: Book,
  pageId: Id,
  turn: number,
  density: Density = 'balanced',
): Command[] {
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
  const filler = new Filler(book, draftLayouts, density, () => 0)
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
  const { kept, fixed, leftOut, words } = prepare(book, { ...choices, pages: most }, Infinity)
  const isSpread = layout.kind === 'spread'
  if (!count || layout.kind === 'cover') throw new Error('Choose a page layout that holds photos')
  const placed: Id[] = []
  const targets: { index: number; photoIds: Id[] }[] = []
  for (const opening of openingsFor(most, fixed)) {
    const spots = isSpread
      ? roomOn(opening) === 2
        ? [opening.left]
        : []
      : [opening.left, opening.right]
    for (const index of spots) {
      if (index === undefined || placed.length === kept.length) continue
      const ids = kept.slice(placed.length, placed.length + count).map(({ id }) => id)
      placed.push(...ids)
      targets.push({ index, photoIds: ids })
    }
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
