import {
  type Book,
  type Box,
  countLostFaces,
  type Id,
  type Layout,
  type Photo,
  type Side,
  smartCrop,
} from '@photobook/core'
import { cropLoss } from './apply.ts'
import { arrange, photoSlots, readingOrder } from './layout.ts'

export type Filled = { layout: Layout | null; photoIds: Id[]; on: 'left' | 'right' | 'both' }
export type Asked = {
  photos: Photo[]
  on: 'left' | 'right'
  pageId: Id
  isFeature: boolean
}
export type Option = { cost: number; parts: Filled[] }

type Frame = { box: Box; index: number; bleed: boolean }
type Match = { cost: number; order: Photo[] }

const emptyCost = 0.3
const goodDpi = 200
const poorDpi = 130
const wholePage = 0.95

const orientation = (width: number, height: number) =>
  width === height ? 0 : width > height ? 1 : -1

export const dpiIn = (photo: Photo, { width, height }: Box): number =>
  72 / Math.max(width / photo.width, height / photo.height)

export function cutFaces(photo: Photo, box: Box): number {
  const count = photo.analysis?.faces.length
  return count ? countLostFaces(photo, box, smartCrop(photo, box)) / count : 0
}

function frameCost(photo: Photo, box: Box): number {
  const loss = cropLoss(photo, box)
  const mismatch =
    orientation(photo.width, photo.height) * orientation(box.width, box.height) < 0 ? 0.25 : 0
  const dpi = dpiIn(photo, box)
  const print = dpi < poorDpi ? 1.2 : dpi < goodDpi ? 0.25 : 0
  return loss * 1.4 + loss * loss + mismatch + print + cutFaces(photo, box) * 8
}

const shapeOf = ({ width, height }: { width: number; height: number }) => width / height

function match(photos: Photo[], frames: Frame[]): Match {
  const area = frames.reduce((sum, { box }) => sum + box.width * box.height, 0)
  const costOf = (order: Photo[]) =>
    order.reduce((sum, photo, index) => {
      const box = frames[index]?.box
      if (!box) return sum
      const weight = 0.5 / frames.length + (0.5 * box.width * box.height) / area
      return sum + frameCost(photo, box) * weight
    }, 0)
  const byShape = frames
    .map(({ box }, index) => ({ index, shape: shapeOf(box) }))
    .toSorted((a, b) => a.shape - b.shape)
  const sorted = photos.toSorted((a, b) => shapeOf(a) - shapeOf(b))
  const suited = [...photos]
  byShape.forEach(({ index }, at) => {
    const photo = sorted[at]
    if (photo) suited[index] = photo
  })
  const [plain, other] = [costOf(photos), costOf(suited) + 0.05]
  return other < plain ? { cost: other, order: suited } : { cost: plain, order: photos }
}

const touchesEdge = ({ parts }: Option) =>
  parts.some(({ layout }) => layout && photoSlots(layout).some(({ bleed }) => bleed))
const meeting = (one: Option, two: Option) => (touchesEdge(one) && touchesEdge(two) ? 0.45 : 0)

const pairs = (a: Option[], b: Option[], share: number, extra: number): Option[] =>
  a.flatMap((one) =>
    b.map((two) => ({
      cost: one.cost * share + two.cost * (1 - share) + extra + meeting(one, two),
      parts: [...one.parts, ...two.parts],
    })),
  )

export const isWordless = ({ slots }: Layout): boolean =>
  slots.every((slot) => slot.kind === 'photo' || slot.captionOf !== null)

export class Filler {
  readonly #book: Book
  readonly #layouts: Layout[]
  readonly #random: () => number
  readonly #frames = new Map<string, Frame[]>()
  readonly #recent: Id[] = []

  constructor(book: Book, layouts: Layout[], random: () => number) {
    this.#book = book
    this.#layouts = layouts
    this.#random = random
  }

  #framesOf(layout: Layout, side: Side | 'both', pageId: Id): Frame[] {
    const key = `${layout.id} ${side}`
    const known = this.#frames.get(key)
    if (known) return known
    let index = 0
    const frames = arrange(this.#book, pageId, layout).flatMap(({ slot, whole, parts }) => {
      if (slot.kind !== 'photo') return []
      const isRight = side === 'both' && parts.length === 1 && slot.on === 'right'
      const x = whole.x + (isRight ? this.#book.spec.trim.width : 0)
      return [{ box: { ...whole, x }, index: index++, bleed: slot.bleed }]
    })
    const ordered = readingOrder(frames)
    this.#frames.set(key, ordered)
    return ordered
  }

  #price(layout: Layout, frames: Frame[], pages: number): number {
    const { trim } = this.#book.spec
    const area = frames.reduce((sum, { box }) => sum + box.width * box.height, 0)
    const empty = Math.max(0, 1 - area / (trim.width * trim.height * pages))
    const isPreferred = this.#book.theme?.layoutIds.includes(layout.id) ?? false
    const last = this.#recent.toReversed().indexOf(layout.id)
    const repeated = last < 0 || last > 5 ? 0 : 0.5 / (1 + last / 2)
    const rounded = photoSlots(layout).some(({ frame }) => frame?.shape === 'oval')
    const bleeding = frames.some(({ bleed }) => bleed)
    return (
      empty * emptyCost +
      repeated +
      (isPreferred ? -0.16 : 0) +
      (rounded && !isPreferred ? 0.4 : 0) +
      (bleeding && !isPreferred ? 0.12 : 0) +
      (frames.length > 9 ? 0.15 : 0) +
      this.#random() * 0.08
    )
  }

  #isFullPage(frames: Frame[]): boolean {
    const { width, height } = this.#book.spec.trim
    return frames.some(
      ({ box, bleed }) => bleed && box.width * box.height > width * height * wholePage,
    )
  }

  #options(photos: Photo[], on: Filled['on'], pageId: Id, isFeature: boolean): Option[] {
    const kind = on === 'both' ? 'spread' : 'page'
    return this.#layouts.flatMap((layout): Option[] => {
      if (layout.kind !== kind || photoSlots(layout).length !== photos.length) return []
      const frames = this.#framesOf(layout, on, pageId)
      if (this.#isFullPage(frames) !== isFeature) return []
      const { cost, order } = match(photos, frames)
      const photoIds = frames
        .map(({ index }, at) => ({ index, id: order[at]?.id ?? '' }))
        .toSorted((a, b) => a.index - b.index)
        .map(({ id }) => id)
      const price = cost + this.#price(layout, frames, on === 'both' ? 2 : 1)
      return [{ cost: price, parts: [{ layout, photoIds, on }] }]
    })
  }

  #ranked(photos: Photo[], on: Filled['on'], pageId: Id, isFeature: boolean): Option[] {
    return this.#options(photos, on, pageId, isFeature).toSorted((a, b) => a.cost - b.cost)
  }

  #best(photos: Photo[], on: Filled['on'], pageId: Id, isFeature = false): Option[] {
    if (!photos.length) return [{ cost: 0.25, parts: [{ layout: null, photoIds: [], on }] }]
    return this.#ranked(photos, on, pageId, isFeature).slice(0, 3)
  }

  rank(photos: Photo[], pageIds: { left?: Id; right?: Id }, feature: Photo | null): Option[] {
    const { left, right } = pageIds
    const only = left ?? right
    if (!only) return []
    if (!left || !right) {
      const on = left ? 'left' : 'right'
      return this.#ranked(photos, on, only, feature !== null && photos.length === 1)
    }
    const options: Option[] = []
    if (feature) {
      const rest = photos.filter(({ id }) => id !== feature.id)
      const isFirst = photos.indexOf(feature) <= rest.length / 2
      const hero = this.#best([feature], isFirst ? 'left' : 'right', isFirst ? left : right, true)
      const others = this.#best(rest, isFirst ? 'right' : 'left', isFirst ? right : left)
      options.push(...(isFirst ? pairs(hero, others, 0.5, 0) : pairs(others, hero, 0.5, 0)))
      options.push(...this.#best([feature, ...rest], 'both', left, true))
    } else {
      options.push(
        ...this.#best(photos, 'both', left).map((option) => ({
          ...option,
          cost: option.cost + 0.05,
        })),
      )
      const half = photos.length / 2
      for (let first = 0; first <= photos.length; first++) {
        const uneven = Math.abs(first - half)
        if (uneven > Math.max(1.5, half * 0.6) || Math.max(first, photos.length - first) > 16)
          continue
        const extra = 0.02 * uneven + (photos.length > 1 && uneven === half ? 1 : 0)
        const a = this.#best(photos.slice(0, first), 'left', left)
        const b = this.#best(photos.slice(first), 'right', right)
        options.push(...pairs(a, b, 0.5, extra))
      }
    }
    return options.toSorted((a, b) => a.cost - b.cost)
  }

  fill(pages: Asked[]): Filled[] {
    const [best] = pages
      .map(({ photos, on, pageId, isFeature }) => this.#best(photos, on, pageId, isFeature))
      .reduce((one, two) => pairs(one, two, 0.5, 0))
      .toSorted((a, b) => a.cost - b.cost)
    if (!best) throw new Error('No layout holds these photos')
    this.#recent.push(...best.parts.flatMap(({ layout }) => layout?.id ?? []))
    return best.parts
  }
}
