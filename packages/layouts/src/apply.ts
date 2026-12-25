import {
  allPages,
  type Book,
  type Box,
  type Color,
  type Command,
  type Crop,
  type FieldName,
  type Id,
  type Layout,
  type LayoutKind,
  newId,
  type ObjectValues,
  type Page,
  type PageObject,
  type Paragraph,
  type Photo,
  type PhotoFrame,
  type PhotoSlot,
  type Spacing,
  type Story,
  type TextBox,
  type TextSlot,
  type Theme,
  coverGeometry,
  facingPages,
  foldIn,
  handCrop,
  keepFaces,
  lookFor,
  panelAt,
  partCrop,
  plainCrop,
  smartCrop,
} from '@photobook/core'
import { coverLayouts } from './cover-layouts.ts'
import { mastheadCover } from './magazine-layouts.ts'
import {
  arrange,
  boxOf,
  findLayout,
  mirrorLayout,
  type Part,
  photoSlots,
  type Placement,
  readingOrder,
  spacingOf,
} from './layout.ts'
import {
  isFrame,
  isOtherHalf,
  isPartOf,
  isText,
  isTyped,
  type NextId,
  plainFrame,
  plainStyle,
  plainText,
  pagesFor,
  wordsIn,
} from './objects.ts'
import { reflow } from './reflow.ts'

const everyCover = [...coverLayouts, ...mastheadCover]

export type ApplyOptions = {
  spacing?: Spacing
  photoIds?: Id[]
  more?: Id[]
  bySlot?: boolean
  skipEmpty?: boolean
  keepText?: boolean
  captions?: Captions
  heading?: string
  nextId?: NextId
}
export type Captions = 'date' | 'caption' | 'none' | undefined
export type Applied = { commands: Command[]; extra: Id[] }

export type Target = { pageId: Id; layout: Layout }
type Held = {
  photoId: Id
  pageId: Id | null
  frame: PhotoFrame | null
  hand: Crop | null
  isPart: boolean
  caption: TextBox | null
  isFixed: boolean
}
type Caption = {
  id: Id
  box: TextBox | null
  at: Part | null
  slot: TextSlot | null
  photoBox: Box | null
}
type IsMine = (object: PageObject) => boolean

const captionGap = 4

const fieldsIn = (story: Story | undefined): FieldName[] =>
  (story?.paragraphs ?? []).flatMap(({ runs }) =>
    runs.flatMap((run) => ('field' in run ? [run.field] : [])),
  )

export const hasWords = ({ stories }: Book, { storyId }: TextBox): boolean =>
  isTyped(stories[storyId]) ||
  fieldsIn(stories[storyId]).some((name) => name !== 'photoCaption' && name !== 'photoDate')

export function captionsOn(book: Book, pages: Page[]): Captions {
  const fields = pages
    .flatMap(({ objects }) => objects.filter(isText))
    .flatMap(({ storyId }) => fieldsIn(book.stories[storyId]))
  if (fields.includes('photoCaption')) return 'caption'
  return fields.includes('photoDate') ? 'date' : undefined
}

const panelInset = 14

const isFixed = ({ locked, hidden }: PageObject) => locked || hidden

function movable(book: Book, pages: Page[]): IsMine {
  const [first] = pages
  const around = (first && facingPages(book, first.id)) ?? pages
  const isStuck = (frame: PhotoFrame) =>
    around.some(({ locked, objects }) =>
      objects.some(
        (object) => object !== frame && isOtherHalf(object, frame) && (locked || isFixed(object)),
      ),
    )
  return (object) => !isFixed(object) && (isText(object) || (isFrame(object) && !isStuck(object)))
}

function isInLayout(book: Book, layout: Layout): IsMine {
  if (layout.kind !== 'cover') return () => true
  const before = findLayout(everyCover, book.cover.layoutId)
  const areas = [layout, before].flatMap((item) => item?.slots.map(({ on }) => on) ?? [])
  const geometry = coverGeometry(book)
  return (object) => {
    const panel = panelAt(geometry, object.x + object.width / 2)
    return (
      !object.name && areas.some((area) => area === panel || (area === 'cover' && isFrame(object)))
    )
  }
}

function heldPhotos(book: Book, pages: Page[], isMine: IsMine = () => true): Held[] {
  const seen = new Set<string>()
  const [first] = pages
  const around = (first && facingPages(book, first.id)) ?? pages
  return pages.flatMap((page) =>
    readingOrder(
      page.objects
        .filter(isFrame)
        .filter((frame) => isMine(frame) && frame.photoId)
        .map((frame) => ({ frame, box: boxOf(frame) })),
    ).flatMap(({ frame }): Held[] => {
      const { photoId, groupId, captionId } = frame
      if (!photoId) return []
      const isPart = isPartOf(around, frame)
      if (isPart && seen.has(`${groupId} ${photoId}`)) return []
      seen.add(`${groupId} ${photoId}`)
      const caption = page.objects.filter(isText).find(({ id }) => id === captionId)
      const photo = book.photos[photoId]
      return [
        {
          photoId,
          pageId: page.id,
          frame,
          hand: photo ? handCrop(book, page, frame, photo) : null,
          isPart,
          caption: caption ?? null,
          isFixed: caption !== undefined && !isMine(caption),
        },
      ]
    }),
  )
}

function frameStyle(theme: Theme | null, { bleed, frame }: PhotoSlot): Theme['frame'] {
  return { ...plainStyle, ...(bleed ? null : theme?.frame), ...frame }
}

export const bleeds = ({ x, y, width, height }: Box, trim: { width: number; height: number }) =>
  x < 0 || y < 0 || x + width > trim.width + 0.01 || y + height > trim.height + 0.01

function keptStyle(book: Book, old: PhotoFrame | undefined, slot: PhotoSlot) {
  const isKept = old && !slot.bleed && !slot.frame && !bleeds(old, book.spec.trim)
  return isKept ? { border: old.border, shadow: old.shadow } : {}
}

const paperOf = (theme: Theme | null): Color =>
  theme?.colors[0] ?? { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 }

const isBlank = (book: Book, { fields }: TextSlot) =>
  fields.length > 0 &&
  fields.every(
    (name) =>
      (name === 'bookSubtitle' && !book.subtitle.trim()) ||
      (name === 'author' && !book.author.trim()),
  )

const storyFor = (
  { styles }: Book,
  id: Id,
  { styleId, fields, align }: Pick<TextSlot, 'styleId' | 'fields' | 'align'>,
  words: string,
): Story => {
  const known = [styleId, 'body', ...Object.keys(styles)].find((key) => Object.hasOwn(styles, key))
  const paragraph: Paragraph = {
    styleId: known ?? styleId,
    runs: fields.length ? fields.map((field) => ({ field })) : [{ text: words }],
  }
  return { id, paragraphs: [align ? { ...paragraph, look: { align } } : paragraph] }
}

function roomBelow(
  book: Book,
  { photoId, caption }: Held,
  { slot, parts: [part, second] }: Placement,
  captions: Captions,
): { box: Box; caption: Box } | null {
  const photo = book.photos[photoId]
  const typed = caption && isTyped(book.stories[caption.storyId]) ? caption : null
  const words =
    typed ??
    (captions === 'date' ? photo?.takenAt : captions === 'caption' ? photo?.caption.trim() : null)
  const style = book.styles.caption
  if (!words || !style || !part || second || slot.bleed) return null
  const line = style.text.size * style.paragraph.lineSpacing + 1
  const { box } = part
  const own = Math.max(line, Math.min(typed?.height ?? 0, box.height / 4))
  const height = box.height - own - captionGap
  if (height < line * 3) return null
  return {
    box: { ...box, height },
    caption: { ...box, y: box.y + height + captionGap, height: own },
  }
}

function matchTexts(
  book: Book,
  placements: Placement[],
  boxes: TextBox[],
  taken: Set<TextBox>,
  heading: string | undefined,
  isWorthy: (box: TextBox) => boolean,
): Map<Placement, TextBox> {
  const matches = new Map<Placement, TextBox>()
  const styleOf = (box: TextBox) => book.stories[box.storyId]?.paragraphs[0]?.styleId
  const fieldsOf = ({ storyId }: TextBox) => fieldsIn(book.stories[storyId])
  const takesAny = ({ fields }: TextSlot) =>
    !fields.includes('contents') && (heading === undefined || fields.length > 0)
  const passes = [
    ({ fields }: TextSlot, box: TextBox) =>
      fields.length > 0 && fieldsOf(box).join() === fields.join(),
    ({ fields }: TextSlot, box: TextBox) =>
      !fields.length && heading !== undefined && wordsIn(book.stories[box.storyId]) === heading,
    (slot: TextSlot, box: TextBox) => takesAny(slot) && styleOf(box) === slot.styleId,
    (slot: TextSlot, box: TextBox) => takesAny(slot) && isWorthy(box),
  ]
  for (const suits of passes) {
    for (const placement of placements) {
      const { slot } = placement
      if (slot.kind === 'photo' || slot.captionOf !== null || matches.has(placement)) continue
      const match = boxes.find((box) => !taken.has(box) && suits(slot, box))
      if (!match) continue
      matches.set(placement, match)
      taken.add(match)
    }
  }
  return matches
}

export const applyLayout = (
  book: Book,
  pageId: Id,
  layout: Layout,
  options: ApplyOptions = {},
): Applied => applyLayouts(book, [{ pageId, layout }], options)

function arrangeAll(book: Book, targets: Target[], spacing: Spacing | undefined): Placement[] {
  let frames = 0
  return targets.flatMap(({ pageId, layout }) => {
    const before = frames
    frames += photoSlots(layout).length
    return arrange(book, pageId, layout, spacing).map((placement): Placement => {
      const { slot } = placement
      return slot.kind === 'text' && slot.captionOf !== null
        ? { ...placement, slot: { ...slot, captionOf: slot.captionOf + before } }
        : placement
    })
  })
}

export function applyLayouts(book: Book, targets: Target[], options: ApplyOptions = {}): Applied {
  const { nextId = newId, bySlot = false, captions, heading } = options
  const { photos, stories, theme } = book
  const targetOf = new Map(
    targets.flatMap((target) =>
      pagesFor(book, target.pageId, target.layout.kind).map(({ id }) => [id, target] as const),
    ),
  )
  const pages = allPages(book).filter(({ id }) => targetOf.has(id))
  const [firstPage] = pages
  const facing = (firstPage && facingPages(book, firstPage.id)) ?? []
  const canMove = movable(book, pages)
  const covers = targets.map(({ layout }) => isInLayout(book, layout))
  const isMine = (object: PageObject) =>
    canMove(object) && covers.some((covered) => covered(object))
  const mine = pages.flatMap(({ objects }) => objects.filter(isMine))
  const found = heldPhotos(book, pages, isMine)
  const waiting = [...found]
  const holding = (photoId: Id): Held => {
    const at = waiting.findIndex((item) => item.photoId === photoId)
    const [item] = at < 0 ? [] : waiting.splice(at, 1)
    return (
      item ?? {
        photoId,
        pageId: null,
        frame: null,
        hand: null,
        isPart: false,
        caption: null,
        isFixed: false,
      }
    )
  }
  const wanted = options.photoIds ?? found.map(({ photoId }) => photoId)
  const held = [...wanted, ...(options.more ?? [])]
    .filter((photoId) => Object.hasOwn(photos, photoId))
    .map(holding)

  const placements = arrangeAll(book, targets, options.spacing).filter(
    ({ slot }) => !captions || slot.kind === 'photo' || slot.captionOf === null,
  )
  const frames = placements.filter(({ slot }) => slot.kind === 'photo')
  const order = bySlot
    ? frames
    : pages.flatMap((page) =>
        readingOrder(
          frames
            .filter(({ parts }) => parts[0]?.pageId === page.id)
            .map((placement) => ({ placement, box: placement.whole })),
        ).map(({ placement }) => placement),
      )
  const heldBy = new Map(order.map((placement, index) => [placement, held[index]]))
  const extra = [...held.slice(order.length), ...waiting].map(({ photoId }) => photoId)

  const captionFor = (placement: Placement): Caption | null => {
    const item = heldBy.get(placement)
    const [part] = placement.parts
    if (!part) return null
    const old = item?.isFixed ? null : (item?.caption ?? null)
    const isHere = item?.pageId === part.pageId
    if (item?.isFixed && item.caption && isHere) {
      return { id: item.caption.id, box: item.caption, at: null, slot: null, photoBox: null }
    }
    const own = placements.find(
      ({ slot }) =>
        slot.kind === 'text' && slot.captionOf !== null && frames[slot.captionOf] === placement,
    )
    const id = old?.id ?? nextId()
    if (own?.slot.kind === 'text') {
      return { id, box: old, at: own.parts[0] ?? null, slot: own.slot, photoBox: null }
    }
    const below = item && roomBelow(book, { ...item, caption: old }, placement, captions)
    if (below) {
      const at = { ...part, box: below.caption }
      return { id, box: old, at, slot: null, photoBox: below.box }
    }
    if (!old || !isTyped(stories[old.storyId])) return null
    const at = isHere ? null : { ...part, box: boxOf(old) }
    return { id, box: old, at, slot: null, photoBox: null }
  }
  const captionsOf = new Map(frames.map((placement) => [placement, captionFor(placement)]))
  const boxes = readingOrder(mine.filter(isText).map((item) => ({ item, box: boxOf(item) }))).map(
    ({ item }) => item,
  )
  const taken = new Set(
    [...heldBy.values()].flatMap((item) => (item?.caption ? [item.caption] : [])),
  )
  const isWorthy = (box: TextBox) =>
    options.keepText ? hasWords(book, box) : isTyped(stories[box.storyId])
  const matches = matchTexts(book, placements, boxes, taken, heading, isWorthy)
  const reused = new Set([
    ...matches.values(),
    ...[...captionsOf.values()].flatMap((caption) => (caption?.at && caption.box) || []),
  ])
  const empties = mine.filter(isFrame).filter(({ photoId }) => !photoId)

  const newStories: Story[] = []
  const added = new Map<Id, PageObject[]>(pages.map(({ id }) => [id, []]))
  const addText = (
    { pageId: onPage, box }: Part,
    id: Id,
    old: TextBox | null | undefined,
    slot: Pick<TextSlot, 'styleId' | 'fields' | 'align'>,
    values: Partial<TextBox> = {},
  ) => {
    let storyId = old?.storyId
    if (storyId === undefined) {
      storyId = nextId()
      newStories.push(storyFor(book, storyId, slot, heading ?? ''))
    }
    added.get(onPage)?.push({ ...plainText, ...old, ...values, ...box, id, storyId, groupId: null })
  }

  const addWords = (placement: Placement, slot: TextSlot) => {
    const frame = slot.captionOf === null ? undefined : frames[slot.captionOf]
    const caption = frame && captionsOf.get(frame)
    const at = frame ? caption?.at : placement.parts[0]
    if (!at || (frame && caption?.slot !== slot)) return
    const old = frame ? caption?.box : matches.get(placement)
    if (options.skipEmpty && !old && isBlank(book, slot)) return
    addText(at, caption?.id ?? old?.id ?? nextId(), old, slot, {
      angle: slot.angle,
      verticalAlign: slot.verticalAlign,
      columns: slot.columns,
      ...(slot.panel ? { background: paperOf(theme), inset: panelInset } : {}),
      ...(old && !slot.panel ? { background: null, inset: 0 } : {}),
    })
  }

  const addPhoto = (placement: Placement, slot: PhotoSlot) => {
    const { parts, whole } = placement
    const item = heldBy.get(placement)
    const photo = item && photos[item.photoId]
    const caption = captionsOf.get(placement)
    const groupId = parts.length > 1 ? nextId() : null
    const fold = foldIn(book, { ...whole, x: whole.x - book.spec.trim.width })
    parts.forEach((part, index) => {
      const old = (item ? item.frame : empties.shift()) ?? undefined
      const box = caption?.photoBox ?? part.box
      const cropFor = (one: Photo) => {
        const area = groupId ? whole : box
        const kept = groupId || item?.isPart ? item?.hand : old?.crop
        const crop = kept
          ? keepFaces(one, area, kept, groupId ? fold : null)
          : smartCrop(one, area, groupId ? fold : null)
        const from = { ...whole, x: whole.x - (index ? book.spec.trim.width : 0) }
        return groupId ? partCrop(one, from, part.box, crop) : crop
      }
      added.get(part.pageId)?.push({
        ...plainFrame,
        look: lookFor(photo),
        ...old,
        ...frameStyle(theme, slot),
        ...keptStyle(book, old, slot),
        ...box,
        id: (!index && old?.id) || nextId(),
        photoId: item?.photoId ?? null,
        crop: photo ? cropFor(photo) : (old?.crop ?? plainCrop),
        angle: slot.angle,
        groupId,
        captionId: index ? null : (caption?.id ?? null),
      })
    })
    if (caption?.at && !caption.slot) {
      const fields = [captions === 'date' ? ('photoDate' as const) : ('photoCaption' as const)]
      addText(caption.at, caption.id, caption.box, { styleId: 'caption', fields, align: null })
    }
  }

  for (const placement of placements) {
    const { slot } = placement
    if (slot.kind === 'text') addWords(placement, slot)
    else addPhoto(placement, slot)
  }

  const isLeft = (object: PageObject) => isText(object) && !reused.has(object) && isWorthy(object)
  const commands: Command[] = newStories.length ? [{ type: 'putStories', stories: newStories }] : []
  const remove = (page: Page, objects: PageObject[]) => {
    const objectIds = objects.map(({ id }) => id)
    if (objectIds.length) commands.push({ type: 'deleteObjects', pageId: page.id, objectIds })
  }
  for (const page of pages) {
    remove(
      page,
      page.objects.filter((object) => isMine(object) && !isLeft(object)),
    )
  }
  for (const page of pages) {
    const kept = page.objects.filter((object) => !isMine(object) || isLeft(object))
    const firstAbove = kept.findIndex((object) => object.kind !== 'shape' && !object.name)
    const at = firstAbove < 0 ? kept.length : firstAbove
    const objects = added.get(page.id) ?? []
    if (objects.length) commands.push({ type: 'addObjects', pageId: page.id, objects, at })
    const { pageId, layout } = targetOf.get(page.id)!
    const spacing = options.spacing ?? spacingOf(book, pageId)
    commands.push({
      type: 'changePage',
      pageId: page.id,
      values: { layoutId: layout.id, ...(page.kind === 'cover' ? {} : { spacing }) },
    })
  }
  const other = facing.find((page) => !pages.includes(page))
  if (other) {
    const halves = other.objects.filter((object) =>
      mine.some((frame) => isFrame(frame) && isOtherHalf(object, frame)),
    )
    const labels = other.objects.filter(
      (object) =>
        isText(object) &&
        !isTyped(stories[object.storyId]) &&
        halves.some((half) => isFrame(half) && half.captionId === object.id),
    )
    remove(other, [...halves, ...labels])
  }
  return { commands, extra }
}

const layoutOn = (book: Book, pageId: Id, layouts: Layout[]) =>
  findLayout(layouts, pagesFor(book, pageId, 'page')[0]?.layoutId ?? null)

const noChange: Applied = { commands: [], extra: [] }

export function respace(
  book: Book,
  pageId: Id,
  values: Partial<Spacing>,
  layouts: Layout[],
): Applied {
  const layout = layoutOn(book, pageId, layouts)
  if (!layout) return noChange
  const from = spacingOf(book, pageId)
  const spacing = { ...from, ...values }
  const moved = reflow(book, pageId, layout, from, spacing)
  return moved ? { ...moved, extra: [] } : applyLayout(book, pageId, layout, { spacing })
}

const center = ({ x, y, width, height }: Box) => [x + width / 2, y + height / 2] as const

function photosBySlot(book: Book, pageId: Id, layout: Layout): Id[] {
  const pages = pagesFor(book, pageId, layout.kind)
  const canMove = movable(book, pages)
  const frames = pages.flatMap((page) =>
    page.objects
      .filter((object) => canMove(object))
      .filter(isFrame)
      .map((frame) => ({ frame, pageId: page.id })),
  )
  return arrange(book, pageId, layout)
    .filter(({ slot }) => slot.kind === 'photo')
    .flatMap(({ parts: [part] }) => {
      if (!part) return []
      const [x, y] = center(part.box)
      const distance = ({ frame, pageId: at }: (typeof frames)[number]) => {
        const [frameX, frameY] = center(frame)
        return at === part.pageId ? Math.hypot(frameX - x, frameY - y) : Infinity
      }
      const nearest = frames.toSorted((a, b) => distance(a) - distance(b))[0]
      if (nearest) frames.splice(frames.indexOf(nearest), 1)
      return nearest?.frame.photoId ?? []
    })
}

export function mirrorPage(book: Book, pageId: Id, layouts: Layout[]): Applied {
  const layout = layoutOn(book, pageId, layouts)
  if (!layout) return noChange
  const photoIds = photosBySlot(book, pageId, layout)
  const isWhole =
    photoIds.length === movablePhotos(book, pagesFor(book, pageId, layout.kind)).length
  return applyLayout(book, pageId, mirrorLayout(layout), isWhole ? { photoIds, bySlot: true } : {})
}

export function shufflePhotos(
  book: Book,
  pageId: Id,
  random: () => number = Math.random,
): Command[] {
  const page = pagesFor(book, pageId, 'page')[0]
  const pages = facingPages(book, pageId) ?? (page ? [page] : [])
  const frames =
    page?.objects
      .filter(isFrame)
      .filter((frame) => frame.photoId && !frame.locked && !isPartOf(pages, frame)) ?? []
  if (!page || frames.length < 2) return []
  const order = frames.map((frame) => ({ frame, key: random() })).toSorted((a, b) => a.key - b.key)
  const cycle = order.map(({ frame }) => frame)
  const boxes = new Map(page.objects.filter(isText).map((box) => [box.id, box]))
  const captionOf = ({ captionId }: PhotoFrame) => boxes.get(captionId ?? '')
  const typedOf = (frame: PhotoFrame) => {
    const box = captionOf(frame)
    return box && isTyped(book.stories[box.storyId]) ? box.storyId : undefined
  }
  const moves = cycle.map((frame, index) => {
    const from = cycle[(index + 1) % cycle.length] ?? frame
    return { frame, from, box: captionOf(frame), arriving: typedOf(from) }
  })
  const spare = moves.flatMap(({ frame, box, arriving }) =>
    box && arriving && !typedOf(frame) ? [box.storyId] : [],
  )
  const changes = new Map<Id, ObjectValues>()
  const free: TextBox[] = []
  for (const { frame, from, box, arriving } of moves) {
    const photo = from.photoId ? book.photos[from.photoId] : undefined
    const crop = photo ? smartCrop(photo, frame) : from.crop
    const values = { photoId: from.photoId, crop, look: from.look }
    changes.set(frame.id, values)
    if (!box || (!arriving && !typedOf(frame))) continue
    const storyId = arriving ?? spare.shift()
    if (storyId) changes.set(box.id, { storyId })
    else {
      changes.set(frame.id, { ...values, captionId: null })
      free.push(box)
    }
  }
  const lowest = book.spec.trim.height - book.spec.profile.safeMargin
  for (const { frame, box, arriving } of moves) {
    if (box || !arriving) continue
    const moved = free.shift()
    if (!moved) break
    const y = Math.min(frame.y + frame.height + captionGap, lowest - moved.height)
    changes.set(moved.id, { storyId: arriving, x: frame.x, y, width: frame.width })
    changes.set(frame.id, { ...changes.get(frame.id), captionId: moved.id })
  }
  return [{ type: 'changeObjects', pageId, objects: Object.fromEntries(changes) }]
}

export function cropLoss(photo: { width: number; height: number }, box: Box): number {
  const ratio = photo.width / photo.height / (box.width / box.height)
  return 1 - Math.min(ratio, 1 / ratio)
}

export const movablePhotos = (book: Book, pages: Page[]): Id[] =>
  heldPhotos(book, pages, movable(book, pages)).map(({ photoId }) => photoId)

export const photosHeld = (book: Book, pageId: Id, kind: LayoutKind): Id[] =>
  heldPhotos(book, pagesFor(book, pageId, kind)).map(({ photoId }) => photoId)

export function layoutsFor(book: Book, pageId: Id, kind: LayoutKind, layouts: Layout[]): Layout[] {
  const pages = pagesFor(book, pageId, kind)
  if (!pages.length) return []
  const photos = movablePhotos(book, pages).flatMap((id) => book.photos[id] ?? [])
  const preferred = new Set(book.theme?.layoutIds)
  const rank = (layout: Layout) => {
    const count = photoSlots(layout).length
    const boxes = readingOrder(
      arrange(book, pageId, layout)
        .filter(({ slot }) => slot.kind === 'photo')
        .map(({ whole }) => ({ box: whole })),
    )
    const pairs = boxes.flatMap(({ box }, index) => {
      const photo = photos[index]
      return photo ? [cropLoss(photo, box)] : []
    })
    const loss = pairs.reduce((sum, value) => sum + value, 0) / Math.max(1, pairs.length)
    const missing = photos.length - count
    const distance = missing === 0 ? 0 : missing < 0 ? 1 - missing : 20 + missing
    return distance * 10 + loss - (preferred.has(layout.id) ? 0.3 : 0)
  }
  return layouts
    .filter((layout) => layout.kind === kind)
    .map((layout) => ({ layout, value: rank(layout) }))
    .toSorted((a, b) => a.value - b.value)
    .map(({ layout }) => layout)
}
