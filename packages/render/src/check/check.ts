import type {
  Book,
  Box,
  Command,
  Id,
  Page,
  PageObject,
  PhotoFrame,
  Shape,
  Story,
  TextBox,
} from '@photobook/core'
import {
  isBarcode,
  allPages,
  densityLimits,
  coverGeometry,
  isBookPrinter,
  isMeasuredFor,
  insideMargin,
  isLinked,
  linkedBoxes,
  type Matrix,
  multiply,
  pageCountProblem,
  pageSheet,
  photosOn,
  placeBox,
  printedCoverSheet,
  printedPageSheet,
  sideOf,
  toPoints,
} from '@photobook/core'
import type { Fonts } from '@photobook/text'
import { bounds, overlap } from '../boxes.ts'
import { toRgb } from '../color.ts'
import { describePage } from '../describe.ts'
import {
  type PageDrawing,
  type PhotoItem,
  type PrintedItem,
  printedItems,
  type TextItem,
} from '../drawing.ts'
import { rectangle } from '../geometry.ts'
import {
  hiddenShare,
  inkBox,
  losesColor,
  type ReadPixels,
  type Rgb,
  shareLosingColor,
} from './colors.ts'
import { fixNames, formerText, type Message, messages, names } from './messages.ts'

export type CheckId = `CHK-${number}`
export type Fix = { name: string; commands: Command[] }
export type Warning = {
  id: Id
  check: CheckId
  level: 'stop' | 'warning' | 'note'
  tone: 'bad' | 'warn' | 'info'
  blocks: 'print' | 'cover' | null
  pageId: Id | null
  objectId: Id | null
  place: string
  message: string
  fixes: Fix[]
  help: 'findPhotos' | 'enterSize' | null
  state: string
  accepted: boolean
}
export type CheckInput = {
  book: Book
  drawings: PageDrawing[]
  fonts: Fonts
  missingOriginals?: Id[]
  pixels?: ReadPixels
  printed?: (color: Rgb) => Rgb
}

type Place = { page: Page; drawing: PageDrawing }
type Found = Pick<Warning, 'check'> &
  Partial<Pick<Warning, 'level' | 'tone' | 'blocks' | 'fixes' | 'help'>> & {
    message: Message
    page?: Page
    object?: PageObject
    key?: string
    about?: unknown
  }

const near = 0.5
const cutFace = { least: 0.1, most: 0.9 }
const foldLoss = toPoints(0.25, 'in')
const smallestText = 6
const thinnestLine = 0.25
const sampleText =
  /^\s*(lorem ipsum|sample text|type here|(add )?your (own )?(title|text|caption|story)( here)?\s*$)/i

function fingerprint(value: unknown): string {
  let [first, second] = [0xdeadbeef, 0x41c6ce57]
  const text = JSON.stringify(value) ?? ''
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    first = Math.imul(first ^ code, 2654435761)
    second = Math.imul(second ^ code, 1597334677)
  }
  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`
}

const words = (story: Story | undefined): string =>
  (story?.paragraphs ?? [])
    .map(({ runs }) => runs.map((run) => ('text' in run ? run.text : '')).join(''))
    .join('\n')

function isFromAi({ aiTexts, photos }: Book, page: Page, box: TextBox, story: Story): boolean {
  const isUntouched = (id: Id, text: string) => text !== '' && aiTexts?.[id] === text
  if (isUntouched(story.id, words(story))) return true
  const hasCaption = story.paragraphs.some(({ runs }) =>
    runs.some((run) => 'field' in run && run.field === 'photoCaption'),
  )
  const photo = page.objects.flatMap((object) =>
    object.kind === 'photo' && object.captionId === box.id && object.photoId
      ? [photos[object.photoId]]
      : [],
  )[0]
  return Boolean(hasCaption && photo && isUntouched(photo.id, photo.caption))
}

const boxIn = (box: Box, matrix: Matrix): Box => bounds(rectangle(box), matrix)

const outerBox = (object: PageObject): Box =>
  boxIn({ x: 0, y: 0, width: object.width, height: object.height }, placeBox(object))

const right = ({ x, width }: Box) => x + width
const bottom = ({ y, height }: Box) => y + height

export function describeBook(book: Book, fonts: Fonts): PageDrawing[] {
  return allPages(book).map((page) => {
    if (page.kind === 'cover') return describePage(book, page, fonts, coverGeometry(book).sheet)
    try {
      return describePage(book, page, fonts, printedPageSheet(book, page))
    } catch {
      return describePage(book, page, fonts, pageSheet(book, page))
    }
  })
}

const throws = (work: () => unknown): boolean => {
  try {
    work()
    return false
  } catch {
    return true
  }
}

function checkSetup(book: Book): Found[] {
  if (book.wall) return []
  const { spec, pages } = book
  const { profile } = spec
  const { exportedPage, exportedCover, spineWidth } = profile
  const found: Found[] = []
  const count = pageCountProblem(book)
  if (count) {
    found.push({ check: 'CHK-1', message: messages.pageCount(count), level: 'stop' })
  }
  const estimate = { check: 'CHK-4', help: 'enterSize', about: profile } as const
  const isStrict = isBookPrinter(profile)
  const [first] = pages
  if (first && throws(() => printedPageSheet(book, first))) {
    const message = messages.pagesWrong
    found.push({ ...estimate, key: 'pages', message, level: 'stop', blocks: 'print' })
  } else if (!exportedPage) {
    const message = messages.pagesEstimated
    found.push({ ...estimate, key: 'pages', message, ...(isStrict ? { level: 'stop' } : {}) })
  }
  const cover = { check: 'CHK-3', level: 'stop', blocks: 'cover', help: 'enterSize' } as const
  if (exportedCover && !isMeasuredFor(spec, pages.length))
    found.push({ ...cover, message: messages.coverOutOfDate })
  else if (throws(() => printedCoverSheet(book)))
    found.push({ ...cover, message: messages.coverWrong })
  else if (!exportedCover || spineWidth === null) {
    found.push({
      ...estimate,
      key: 'cover',
      message: messages.coverEstimated,
      ...(isStrict ? { level: 'stop', blocks: 'cover' } : {}),
    })
  }
  return found
}

type Edges = { cut: Box; safe: Box; folds: number[]; spine?: Box }

function edgesOf(book: Book, { page, drawing }: Place, box: Box, isFlat = false): Edges {
  const { trim } = drawing
  const { cover, profile } = book.spec
  if (page.kind === 'cover') {
    const { panels, safe } = coverGeometry(book)
    const isWrapped = cover === 'hardcover' || cover === 'layflat'
    const margin = isWrapped ? profile.hardcoverSafeMargin : profile.safeMargin
    const cut = { x: 0, y: 0, ...trim }
    const folds = [panels.back, panels.spine, panels.front, panels.frontFlap]
      .map(({ x }) => x)
      .filter((x) => x > near && x < trim.width - near)
    return {
      cut,
      safe: shrink(cut, margin),
      folds,
      spine: { ...safe.spine, y: 0, height: trim.height },
    }
  }
  const isRight = sideOf(book, page) === 'right'
  const index = book.pages.indexOf(page)
  const hasFacing = index >= 0 && Boolean(book.pages[isRight ? index - 1 : index + 1])
  const fold = isRight ? 0 : trim.width
  const crosses = box.x < fold - near && right(box) > fold + near
  const cut =
    hasFacing && crosses
      ? { x: isRight ? -trim.width : 0, y: 0, width: 2 * trim.width, height: trim.height }
      : { x: 0, y: 0, ...trim }
  const whole = shrink(cut, profile.safeMargin)
  const spareInside = crosses ? 0 : insideMargin(book) - profile.safeMargin
  const safe = {
    ...whole,
    x: whole.x + (isRight ? spareInside : 0),
    width: whole.width - spareInside,
  }
  if (isFlat && hasFacing && !crosses) {
    const spare = safe.x - cut.x
    return {
      cut,
      safe: { ...safe, x: isRight ? cut.x : safe.x, width: safe.width + spare },
      folds: [],
    }
  }
  return { cut, safe, folds: hasFacing && !isFlat ? [fold] : [] }
}

const shrink = ({ x, y, width, height }: Box, by: number): Box => {
  const [across, down] = [Math.min(by, width / 2), Math.min(by, height / 2)]
  return { x: x + across, y: y + down, width: width - 2 * across, height: height - 2 * down }
}

const isOutside = (box: Box, safe: Box): boolean =>
  box.x < safe.x - near ||
  box.y < safe.y - near ||
  right(box) > right(safe) + near ||
  bottom(box) > bottom(safe) + near

const crossesFold = (box: Box, { folds }: Edges, reach = 0): boolean =>
  folds.some((fold) => box.x < fold + reach - near && right(box) > fold - reach + near)

const isNearFold = (box: Box, edges: Edges): boolean =>
  (!edges.spine || isOutside(box, edges.spine)) && crossesFold(box, edges, foldLoss)

function changeObject(page: Page, object: PageObject, values: Partial<Box>): Command[] {
  return [{ type: 'changeObjects', pageId: page.id, objects: { [object.id]: values } }]
}

const stops = (gap: number, room: number) => room > near && gap <= near && gap > near - room

function extendToBleed(place: Place, object: PhotoFrame | Shape, edges: Edges): Found | null {
  const { bleed } = place.drawing
  const box = outerBox(object)
  const { cut } = edges
  const sides = {
    left: stops(box.x - cut.x, bleed.left),
    top: stops(box.y - cut.y, bleed.top),
    right: stops(right(cut) - right(box), bleed.right),
    bottom: stops(bottom(cut) - bottom(box), bleed.bottom),
  }
  if (!Object.values(sides).some(Boolean)) return null
  const x = sides.left ? cut.x - bleed.left : object.x
  const y = sides.top ? cut.y - bleed.top : object.y
  const values = {
    x,
    y,
    width: (sides.right ? right(cut) + bleed.right : right(object)) - x,
    height: (sides.bottom ? bottom(cut) + bleed.bottom : bottom(object)) - y,
  }
  return {
    check: 'CHK-10',
    message: messages.shortOfBleed,
    fixes:
      object.angle % 360
        ? []
        : [{ name: fixNames.extend, commands: changeObject(place.page, object, values) }],
  }
}

function densityOf(book: Book, item: PhotoItem): number {
  const photo = book.photos[item.photoId]
  const [a, b] = multiply(item.matrix, item.picture)
  return photo ? Math.floor((photo.width / Math.hypot(a, b)) * 72 + 1e-6) : Infinity
}

function checkDensity(book: Book, item: PhotoItem, page: Page, frame?: PhotoFrame): Found[] {
  const density = densityOf(book, item)
  const { good, poor } = densityLimits(book.spec)
  if (density >= good) return []
  const share = (density / good) * 0.999
  const values = frame && {
    x: frame.x + (frame.width * (1 - share)) / 2,
    y: frame.y + (frame.height * (1 - share)) / 2,
    width: frame.width * share,
    height: frame.height * share,
  }
  const fixes =
    frame && values && density > 0
      ? [{ name: fixNames.smallerFrame, commands: changeObject(page, frame, values) }]
      : []
  return density < poor
    ? [{ check: 'CHK-7', message: messages.poorPhoto(density), tone: 'bad', fixes }]
    : [{ check: 'CHK-8', message: messages.fairPhoto(density), fixes }]
}

function checkFaces(book: Book, place: Place, item: PhotoItem, frame: PhotoFrame): Found[] {
  const faces = book.photos[item.photoId]?.analysis?.faces ?? []
  const shown = boxIn({ x: 0, y: 0, width: frame.width, height: frame.height }, item.matrix)
  const found = faces.flatMap((face) => {
    const whole = boxIn(face, multiply(item.matrix, item.picture))
    const seen = overlap(whole, shown)
    return seen ? [{ seen, share: (seen.width * seen.height) / (whole.width * whole.height) }] : []
  })
  const visible = found.map(({ seen }) => seen)
  const isFlat = book.spec.cover === 'layflat' && place.page.kind === 'page'
  const edges = edgesOf(book, place, shown, isFlat)
  if (visible.some((face) => isNearFold(face, edges))) {
    return [{ check: 'CHK-9', message: messages.faceAtFold }]
  }
  if (visible.some((face) => isOutside(face, edges.safe))) {
    return [{ check: 'CHK-9', message: messages.faceAtEdge }]
  }
  const isCut = found.some(({ share }) => share > cutFace.least && share < cutFace.most)
  return isCut && !crossesFold(shown, edges, near)
    ? [{ check: 'CHK-9', message: messages.faceCut }]
    : []
}

const textShares = Array.from({ length: 13 }, (_, step) => 0.95 - step * 0.05)

function overflowFixes(book: Book, place: Place, fonts: Fonts, box: TextBox): Fix[] {
  const { page, drawing } = place
  const story = book.stories[box.storyId]
  const missing = (changed: Partial<TextBox>, text?: Story) => {
    const { items } = describePage(
      text ? { ...book, stories: { ...book.stories, [text.id]: text } } : book,
      {
        ...page,
        objects: page.objects
          .filter((object) => object.kind === 'photo' || object.id === box.id)
          .map((object) => (object.id === box.id ? { ...box, ...changed } : object)),
      },
      fonts,
      drawing,
    )
    const item = items.find(({ kind, objectId }) => kind === 'text' && objectId === box.id)
    return item?.kind === 'text' ? (item.overflow?.height ?? 0) : 0
  }
  const fixes: Fix[] = []
  const { height: pageHeight } = drawing.trim
  let { height } = box
  for (let extra = missing({}); extra > 0 && height < pageHeight; extra = missing({ height })) {
    height += extra + near
  }
  if (box.y + height <= pageHeight - book.spec.profile.safeMargin) {
    const commands = changeObject(page, box, { height })
    fixes.push({ name: fixNames.growBox, commands })
  }
  if (!story || isLinked(book, story.id)) return fixes
  for (const share of textShares) {
    const smaller: Story = {
      ...story,
      paragraphs: story.paragraphs.map((paragraph) => ({
        ...paragraph,
        runs: paragraph.runs.map((run) => {
          const size = run.look?.size ?? book.styles[paragraph.styleId]?.text.size ?? 0
          const less = Math.max(smallestText, Math.floor(size * share * 2) / 2)
          return { ...run, look: { ...run.look, size: Math.min(size, less) } }
        }),
      })),
    }
    if (missing({}, smaller) > 0) continue
    fixes.push({
      name: fixNames.shrinkText,
      commands: [{ type: 'putStories', stories: [smaller] }],
    })
    break
  }
  return fixes
}

function checkText(input: CheckInput, place: Place, item: TextItem, box: TextBox): Found[] {
  const { book, fonts, pixels = () => null } = input
  const found: Found[] = []
  const story = book.stories[box.storyId]
  const shown = item.paragraphs.flatMap(({ spans }) => spans).filter(({ text }) => text.trim())
  if (!shown.length && !item.lines.some(({ picture }) => picture)) {
    return isLinked(book, box.storyId) ? [] : [{ check: 'CHK-11', message: messages.emptyText }]
  }
  const isFirst = linkedBoxes(book, box.storyId)[0]?.box.id === box.id
  if (isFirst && sampleText.test(words(story)))
    found.push({ check: 'CHK-11', message: messages.sampleText })
  if (item.overflow) {
    const fixes = overflowFixes(book, place, fonts, box)
    found.push({ check: 'CHK-6', message: messages.overflow, level: 'stop', fixes })
  }

  const families = item.problems.flatMap((problem) =>
    problem.kind === 'family' ? [problem.family] : [],
  )
  for (const family of families) {
    const message = messages.fontMissing(family)
    found.push({ check: 'CHK-5', key: `${box.id}:missing`, message, level: 'stop' })
  }
  const faces = item.lines.flatMap(({ runs }) => runs.map(({ face }) => face))
  const locked = faces.find(({ noEmbedding }) => noEmbedding)
  if (locked) {
    const message = messages.fontLocked(locked.family)
    found.push({ check: 'CHK-5', key: `${box.id}:locked`, message, level: 'stop' })
  }

  const ink = inkBox(item)
  const inked = ink && boxIn(ink, item.matrix)
  if (inked) {
    const edges = edgesOf(book, place, inked)
    if (crossesFold(inked, edges)) found.push({ check: 'CHK-9', message: messages.textAtFold })
    else if (isOutside(inked, edges.safe) && !isBarcode(box))
      found.push({ check: 'CHK-9', message: messages.textAtEdge })
    else if (isNearFold(inked, edges)) {
      found.push({ check: 'CHK-9', message: messages.textAtFold })
    }
  }

  const size = Math.min(...shown.map(({ look }) => look.size))
  if (size < smallestText) found.push({ check: 'CHK-12', message: messages.smallText(size) })
  const { items } = place.drawing
  const beneath = items
    .slice(0, items.indexOf(item))
    .filter((each): each is PrintedItem => !('editorOnly' in each))
  if (hiddenShare(item, beneath, pixels) > 1 / 3) {
    found.push({ check: 'CHK-13', message: messages.lowContrast })
  }

  const drawnWith = (kinds: string[]) => [
    ...new Set(
      item.problems.flatMap((problem) =>
        problem.kind !== 'family' && kinds.includes(problem.kind) ? [`“${problem.character}”`] : [],
      ),
    ),
  ]
  const substituted = drawnWith(['substituted'])
  const missing = drawnWith(['missing', 'unsupported'])
  const pictures = drawnWith(['emoji'])
  const note = { check: 'CHK-17', level: 'note' } as const
  if (substituted.length) {
    const message = messages.substituted(substituted.join(', '))
    found.push({ ...note, key: `${box.id}:other`, message })
  }
  if (pictures.length) {
    const message = messages.emoji(pictures)
    found.push({ ...note, key: `${box.id}:emoji`, message })
  }
  if (missing.length) {
    const message = messages.missingCharacter(missing.join(', '))
    found.push({ ...note, key: `${box.id}:missing`, message })
  }
  if (isFirst && story && isFromAi(book, place.page, box, story)) {
    found.push({ check: 'CHK-16', message: messages.aiText, level: 'note' })
  }
  return found
}

function checkObject(input: CheckInput, place: Place, object: PageObject): Found[] {
  const { book, pixels, printed } = input
  const { page, drawing } = place
  if (object.hidden) return [{ check: 'CHK-16', message: messages.hidden, level: 'note' }]
  const own = drawing.items.filter(({ objectId }) => objectId === object.id)
  const items = own.filter((item): item is PrintedItem => !('editorOnly' in item))
  const found: Found[] = []
  if (object.kind === 'photo' || object.kind === 'shape') {
    const box = outerBox(object)
    const short = extendToBleed(place, object, edgesOf(book, place, box))
    if (short) found.push(short)
  }
  const isEmpty = own.some((item) => 'editorOnly' in item && item.kind === 'emptyFrame')
  if (isEmpty && object.kind === 'photo' && object.photoId === null) {
    found.push({ check: 'CHK-11', message: messages.emptyFrame })
  }
  for (const item of items) {
    if (item.kind === 'photo' && object.kind === 'photo') {
      found.push(
        ...checkDensity(book, item, page, object),
        ...checkFaces(book, place, item, object),
      )
      const seen = printed && pixels?.(item)
      if (seen && shareLosingColor(seen, printed) >= 0.25) {
        found.push({ check: 'CHK-14', message: messages.dullerPhoto })
      }
    }
    if (item.kind === 'photo' && object.kind === 'text') {
      const key = `${object.id}:${item.photoId}`
      found.push(...checkDensity(book, item, page).map((each) => ({ ...each, key })))
    }
    if (item.kind === 'text' && object.kind === 'text') {
      found.push(...checkText(input, place, item, object))
    }
  }
  const strokes = items.flatMap((item) => (item.kind === 'shape' && item.stroke) || [])
  if (strokes.some(({ width }) => width < thinnestLine)) {
    found.push({ check: 'CHK-12', key: `${object.id}:line`, message: messages.thinLine })
  }
  if (losesAny(items, printed)) found.push({ check: 'CHK-14', message: messages.duller })
  return found
}

function losesAny(items: PrintedItem[], printed: CheckInput['printed']): boolean {
  if (!printed) return false
  return items
    .flatMap((item) => {
      if (item.kind === 'shape') return [item.fill, item.stroke?.color ?? null]
      if (item.kind !== 'text') return []
      return item.lines.flatMap(({ runs }) => runs.map(({ color }) => color))
    })
    .some((color) => color?.space === 'rgb' && losesColor(toRgb(color), printed))
}

function checkPage(input: CheckInput, place: Place): Found[] {
  const { book, printed } = input
  const { page, drawing } = place
  const items = printedItems(drawing).filter(({ objectId }) => objectId === null)
  const found: Found[] = items.flatMap((item) =>
    item.kind === 'photo' ? checkDensity(book, item, page) : [],
  )
  if (losesAny(items, printed)) found.push({ check: 'CHK-14', message: messages.duller })
  const background = page.background ?? book.theme?.background
  const isBlank = !background || background.kind === 'color'
  if (
    page.kind === 'page' &&
    !book.notebook &&
    isBlank &&
    page.objects.every(({ hidden }) => hidden)
  ) {
    found.push({ check: 'CHK-16', message: messages.blank, level: 'note' })
  }
  const objects = page.objects.flatMap((object) =>
    checkObject(input, place, object).map((each) => ({
      ...each,
      object,
      about: [object, object.kind === 'text' ? book.stories[object.storyId] : null],
    })),
  )
  return [...found.map((each) => ({ ...each, about: page.background })), ...objects].map(
    (each) => ({ ...each, page }),
  )
}

const uses = (page: Page, photoId: Id): PageObject | 'background' | null => {
  const frame = page.objects.find((object) => object.kind === 'photo' && object.photoId === photoId)
  if (frame) return frame
  const { background } = page
  return background?.kind === 'photo' && background.photoId === photoId ? 'background' : null
}

function checkPhotos({ book, missingOriginals = [] }: CheckInput): Found[] {
  const missing = new Set(missingOriginals)
  return [...photosOn(book)].flatMap((id) => {
    const places = allPages(book).flatMap((page) => {
      const use = uses(page, id)
      return use ? [{ page, use, number: book.pages.indexOf(page) + 1 }] : []
    })
    const [first] = places
    const where = {
      key: id,
      ...(first && { page: first.page }),
      ...(first && first.use !== 'background' && { object: first.use }),
    }
    const photo = book.photos[id]
    const found: Found[] = []
    if (!photo || missing.has(id)) {
      const message = messages.photoMissing(photo?.name ?? names.book)
      found.push({ ...where, check: 'CHK-2', message, level: 'stop', help: 'findPhotos' })
    }
    const inside = places.filter(({ number, use }, index) => {
      const before = places[index - 1]
      const isOtherHalf =
        number % 2 === 1 &&
        before?.number === number - 1 &&
        typeof use === 'object' &&
        typeof before.use === 'object' &&
        use.groupId !== null &&
        use.groupId === before.use.groupId
      return number > 0 && !isOtherHalf
    })
    if (photo && inside.length > 1) {
      const message = messages.repeated(
        photo.name,
        inside.map(({ number }) => String(number)),
      )
      found.push({ ...where, check: 'CHK-15', message, level: 'note' })
    }
    return found
  })
}

const levels = { stop: 0, warning: 1, note: 2 }
const tones = { stop: 'bad', warning: 'warn', note: 'info' } as const

export function checkBook(input: CheckInput): Warning[] {
  const { book, drawings } = input
  const byPage = new Map(drawings.map((drawing) => [drawing.pageId, drawing]))
  const found = [
    ...checkSetup(book),
    ...checkPhotos(input),
    ...allPages(book).flatMap((page) => {
      const drawing = byPage.get(page.id)
      return drawing ? checkPage(input, { page, drawing }) : []
    }),
  ]
  const orderOf = ({ pageId }: Warning) => book.pages.findIndex(({ id }) => id === pageId)
  return found
    .map(({ check, message, page, object, key, about, ...rest }): Warning => {
      const { level = 'warning' } = rest
      const id = `${check}:${key ?? object?.id ?? page?.id ?? 'book'}`
      const state = fingerprint([message.key, message.facts, about])
      const known = [state, fingerprint([formerText(message), about])]
      return {
        id,
        check,
        level,
        tone: rest.tone ?? tones[level],
        blocks: rest.blocks ?? (level === 'stop' ? 'print' : null),
        pageId: page?.id ?? null,
        objectId: object?.id ?? null,
        place: !page
          ? names.book
          : page.kind === 'cover'
            ? names.cover
            : page.kind === 'inside'
              ? names.inside
              : names.page(book.pages.indexOf(page) + 1),
        message: message.text,
        fixes: rest.fixes ?? [],
        help: rest.help ?? null,
        state,
        accepted: level === 'warning' && known.includes(book.acceptedWarnings?.[id] ?? ''),
      }
    })
    .toSorted((a, b) => levels[a.level] - levels[b.level] || orderOf(a) - orderOf(b))
}

export const acceptWarning = (book: Book, { id, state }: Warning): Command => ({
  type: 'changeBook',
  values: { acceptedWarnings: { ...book.acceptedWarnings, [id]: state } },
})
