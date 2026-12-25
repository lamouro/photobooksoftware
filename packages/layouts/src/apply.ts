import {
  type Book,
  type Box,
  type Color,
  type Command,
  type Id,
  type Layout,
  type LayoutKind,
  newId,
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
  isPartOf,
  isText,
  isTyped,
  type NextId,
  plainFrame,
  plainStyle,
  plainText,
  pagesFor,
} from './objects.ts'
import { reflow } from './reflow.ts'

const everyCover = [...coverLayouts, ...mastheadCover]

export type ApplyOptions = {
  spacing?: Spacing
  photoIds?: Id[]
  more?: Id[]
  bySlot?: boolean
  skipEmpty?: boolean
  captions?: 'date' | 'caption' | 'none'
  nextId?: NextId
}
export type Applied = { commands: Command[]; extra: Id[] }

type Held = { photoId: Id; frame: PhotoFrame | null; caption: TextBox | null }

const captionGap = 4
const panelInset = 14

function isCovered(book: Book, layout: Layout, object: PageObject): boolean {
  if (object.locked || object.hidden || !(isFrame(object) || isText(object))) return false
  if (layout.kind !== 'cover') return true
  if (object.name) return false
  const before = findLayout(everyCover, book.cover.layoutId)
  const areas = [layout, before].flatMap((item) => item?.slots.map(({ on }) => on) ?? [])
  const panel = panelAt(coverGeometry(book), object.x + object.width / 2)
  return areas.some((area) => area === panel || (area === 'cover' && isFrame(object)))
}

function heldPhotos(
  book: Book,
  pages: Page[],
  isMine: (object: PageObject) => boolean = () => true,
): Held[] {
  const seen = new Set<string>()
  const [first] = pages
  const around = (first && facingPages(book, first.id)) ?? pages
  return pages.flatMap(({ objects }) =>
    readingOrder(
      objects
        .filter((object) => isFrame(object))
        .filter((frame) => isMine(frame) && frame.photoId)
        .map((frame) => ({ frame, box: boxOf(frame) })),
    ).flatMap(({ frame }): Held[] => {
      const { photoId, groupId, captionId } = frame
      if (!photoId) return []
      const isPart = isPartOf(around, frame)
      if (isPart && seen.has(`${groupId} ${photoId}`)) return []
      seen.add(`${groupId} ${photoId}`)
      const caption = objects.find((object) => object.id === captionId)
      return [
        {
          photoId,
          frame: isPart ? null : frame,
          caption: caption && isText(caption) ? caption : null,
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
  id: Id,
  { styleId, fields, align }: Pick<TextSlot, 'styleId' | 'fields' | 'align'>,
): Story => {
  const paragraph: Paragraph = {
    styleId,
    runs: fields.length ? fields.map((field) => ({ field })) : [{ text: '' }],
  }
  return { id, paragraphs: [align ? { ...paragraph, look: { align } } : paragraph] }
}

function roomBelow(
  book: Book,
  photo: Photo | undefined,
  { slot, parts: [part, second] }: Placement,
  captions: ApplyOptions['captions'],
): { box: Box; caption: Box } | null {
  const words =
    captions === 'none' ? null : captions === 'date' ? photo?.takenAt : photo?.caption.trim()
  const style = book.styles.caption
  if (!captions || !words || !style || !part || second || slot.bleed) return null
  const line = style.text.size * style.paragraph.lineSpacing + 1
  const { box } = part
  const height = box.height - line - captionGap
  if (height < line * 3) return null
  return {
    box: { ...box, height },
    caption: { ...box, y: box.y + height + captionGap, height: line },
  }
}

function matchTexts(
  book: Book,
  placements: Placement[],
  boxes: TextBox[],
  taken: Set<TextBox>,
): Map<Placement, TextBox> {
  const matches = new Map<Placement, TextBox>()
  const styleOf = (box: TextBox) => book.stories[box.storyId]?.paragraphs[0]?.styleId
  const fieldsOf = (box: TextBox) =>
    book.stories[box.storyId]?.paragraphs.flatMap(({ runs }) =>
      runs.flatMap((run) => ('field' in run ? [run.field] : [])),
    ) ?? []
  const passes = [
    ({ fields }: TextSlot, box: TextBox) =>
      fields.length > 0 && fieldsOf(box).join() === fields.join(),
    (slot: TextSlot, box: TextBox) => styleOf(box) === slot.styleId,
    (_slot: TextSlot, box: TextBox) => isTyped(book.stories[box.storyId]),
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

export function applyLayout(
  book: Book,
  pageId: Id,
  layout: Layout,
  options: ApplyOptions = {},
): Applied {
  const { nextId = newId, bySlot = false, captions } = options
  const { photos, stories, theme } = book
  const spacing = options.spacing ?? spacingOf(book, pageId)
  const pages = pagesFor(book, pageId, layout.kind)
  const isMine = (object: PageObject) => isCovered(book, layout, object)
  const mine = pages.flatMap(({ objects }) => objects.filter(isMine))
  const found = heldPhotos(book, pages, isMine)
  const holding = (photoId: Id): Held =>
    found.find((item) => item.photoId === photoId) ?? { photoId, frame: null, caption: null }
  const held = [
    ...(options.photoIds?.map(holding) ?? found),
    ...(options.more ?? []).map(holding),
  ].filter(({ photoId }) => Object.hasOwn(photos, photoId))

  const placements = arrange(book, pageId, layout, spacing).filter(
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
  const extra = held.slice(order.length).map(({ photoId }) => photoId)

  const boxes = readingOrder(mine.filter(isText).map((item) => ({ item, box: boxOf(item) }))).map(
    ({ item }) => item,
  )
  const captionsOf = new Map(
    placements.flatMap(({ slot }) => {
      const frame = slot.kind === 'text' && slot.captionOf !== null && frames[slot.captionOf]
      return frame ? [[frame, heldBy.get(frame)?.caption?.id ?? nextId()] as const] : []
    }),
  )
  const isReused = (item: Held) =>
    captions || [...captionsOf.keys()].some((frame) => heldBy.get(frame) === item)
  const taken = new Set(
    held.flatMap((item) => (item.caption && isReused(item) ? item.caption : [])),
  )
  const matches = matchTexts(book, placements, boxes, taken)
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
      newStories.push(storyFor(storyId, slot))
    }
    added.get(onPage)?.push({ ...plainText, ...old, ...values, ...box, id, storyId, groupId: null })
  }

  const addWords = (placement: Placement, slot: TextSlot) => {
    const [part] = placement.parts
    if (!part) return
    const frame = slot.captionOf === null ? undefined : frames[slot.captionOf]
    const old = frame ? heldBy.get(frame)?.caption : matches.get(placement)
    if (options.skipEmpty && !old && isBlank(book, slot)) return
    addText(part, (frame && captionsOf.get(frame)) ?? old?.id ?? nextId(), old, slot, {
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
    const below = roomBelow(book, photo, placement, captions)
    const captionId = captionsOf.get(placement) ?? (below ? (item?.caption?.id ?? nextId()) : null)
    const groupId = parts.length > 1 ? nextId() : null
    parts.forEach((part, index) => {
      const old = (item ? !index && item.frame : empties.shift()) || undefined
      const from = { ...whole, x: whole.x - (index ? book.spec.trim.width : 0) }
      const box = below?.box ?? part.box
      const cropFor = (one: Photo) => {
        if (groupId) {
          const fold = foldIn(book, { ...whole, x: whole.x - book.spec.trim.width })
          return partCrop(one, from, part.box, smartCrop(one, whole, fold))
        }
        return old ? keepFaces(one, box, old.crop) : smartCrop(one, box)
      }
      added.get(part.pageId)?.push({
        ...plainFrame,
        look: lookFor(photo),
        ...old,
        ...frameStyle(theme, slot),
        ...keptStyle(book, old, slot),
        ...box,
        id: old?.id ?? nextId(),
        photoId: item?.photoId ?? null,
        crop: photo ? cropFor(photo) : (old?.crop ?? plainCrop),
        angle: slot.angle,
        groupId,
        captionId: index ? null : captionId,
      })
    })
    const [part] = parts
    if (below && captionId && part) {
      const fields = [captions === 'date' ? ('photoDate' as const) : ('photoCaption' as const)]
      const slotBelow = { styleId: 'caption', fields, align: null }
      addText({ ...part, box: below.caption }, captionId, item?.caption, slotBelow)
    }
  }

  for (const placement of placements) {
    const { slot } = placement
    if (slot.kind === 'text') addWords(placement, slot)
    else addPhoto(placement, slot)
  }

  const isLeft = (object: PageObject) =>
    isText(object) && !taken.has(object) && isTyped(stories[object.storyId])
  const commands: Command[] = newStories.length ? [{ type: 'putStories', stories: newStories }] : []
  const remove = (page: Page, objects: PageObject[]) => {
    const objectIds = objects.map(({ id }) => id)
    if (objectIds.length) commands.push({ type: 'deleteObjects', pageId: page.id, objectIds })
  }
  for (const page of pages) {
    const old = page.objects.filter((object) => isMine(object) && !isLeft(object))
    remove(page, old)
    const kept = page.objects.filter((object) => !old.includes(object))
    const firstAbove = kept.findIndex((object) => object.kind !== 'shape' && !object.name)
    const at = firstAbove < 0 ? kept.length : firstAbove
    const objects = added.get(page.id) ?? []
    if (objects.length) commands.push({ type: 'addObjects', pageId: page.id, objects, at })
    commands.push({
      type: 'changePage',
      pageId: page.id,
      values: { layoutId: layout.id, ...(layout.kind === 'cover' ? {} : { spacing }) },
    })
  }
  const other = facingPages(book, pageId)?.find((page) => !pages.includes(page))
  const parts = mine.filter(isFrame).filter((frame) => other && isPartOf([...pages, other], frame))
  if (other) {
    const groups = new Set(parts.map(({ groupId }) => groupId))
    remove(
      other,
      other.objects.filter((object) => groups.has(object.groupId)),
    )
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
  const frames = pages.flatMap((page) =>
    page.objects.filter(isFrame).map((frame) => ({ frame, pageId: page.id })),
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
  const isWhole = photoIds.length === heldPhotos(book, pagesFor(book, pageId, layout.kind)).length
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
  const texts = new Map(page.objects.filter(isText).map((box) => [box.id, box]))
  const changes = cycle.flatMap((frame, index) => {
    const from = cycle[(index + 1) % cycle.length]
    const photo = from?.photoId ? book.photos[from.photoId] : undefined
    if (!from) return []
    const [caption, story] = [frame, from].map(({ captionId }) => texts.get(captionId ?? ''))
    const crop = photo ? smartCrop(photo, frame) : from.crop
    return [
      [frame.id, { photoId: from.photoId, crop, look: from.look }] as const,
      ...(caption && story ? [[caption.id, { storyId: story.storyId }] as const] : []),
    ]
  })
  return [{ type: 'changeObjects', pageId, objects: Object.fromEntries(changes) }]
}

export function cropLoss(photo: { width: number; height: number }, box: Box): number {
  const ratio = photo.width / photo.height / (box.width / box.height)
  return 1 - Math.min(ratio, 1 / ratio)
}

export const photosHeld = (book: Book, pageId: Id, kind: LayoutKind): Id[] =>
  heldPhotos(book, pagesFor(book, pageId, kind)).map(({ photoId }) => photoId)

export function layoutsFor(book: Book, pageId: Id, kind: LayoutKind, layouts: Layout[]): Layout[] {
  const pages = pagesFor(book, pageId, kind)
  if (!pages.length) return []
  const photos = heldPhotos(book, pages).flatMap(({ photoId }) => book.photos[photoId] ?? [])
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
