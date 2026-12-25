import {
  applyCommands,
  type Background,
  bleedBox,
  type Book,
  type BookSpec,
  type Box,
  type Command,
  coverGeometry,
  type CoverGeometry,
  type Id,
  newId,
  type ObjectValues,
  type PageObject,
  panelAt,
  plainCrop,
  profileFor,
  type Sheet,
  smartCrop,
} from '@photobook/core'
import { plainFrame } from './objects.ts'

function seen({ x, y, width, height, angle }: PageObject): Box {
  const turned = Math.abs(((angle % 180) + 180) % 180) === 90
  return turned
    ? { x: x + (width - height) / 2, y: y + (height - width) / 2, width: height, height: width }
    : { x, y, width, height }
}

const near = 0.5

function moveAcross(from: CoverGeometry, to: CoverGeometry, x: number, side: number): number {
  const name = panelAt(from, x + side)
  const [before, after] = [from.panels[name], to.panels[name]]
  const share = (x - before.x) / before.width
  const atEdge = Math.min(share, 1 - share) * before.width <= near
  return name === 'spine' || atEdge
    ? after.x + (atEdge ? Math.round(share) : share) * after.width
    : x + after.x + after.width / 2 - before.x - before.width / 2
}

type Line = [start: number, end: number]

function moveSides(from: CoverGeometry, to: CoverGeometry, [start, end]: Line): Line {
  const middle = (start + end) / 2
  const name = panelAt(from, middle)
  const [before, last] = [from.panels[name], from.sheet.trim.width]
  if (name !== 'spine' && start > before.x + near && end < before.x + before.width - near) {
    const by = moveAcross(from, to, middle, 0) - middle
    return [start + by, end + by]
  }
  const onHiddenFlap = middle < 0 || middle > last
  const [left, right] = onHiddenFlap ? [start, end] : [Math.max(0, start), Math.min(last, end)]
  const moved: Line = [moveAcross(from, to, left, near), moveAcross(from, to, right, -near)]
  if (onHiddenFlap) return moved
  const { trim, bleed } = to.sheet
  const uncovered = from.hasFlaps && !to.hasFlaps
  return [
    moved[0] <= near && (uncovered || start < -near) ? -bleed.left : moved[0],
    moved[1] >= trim.width - near && (uncovered || end > last + near)
      ? trim.width + bleed.right
      : moved[1],
  ]
}

function moveEnds(from: Sheet, to: Sheet, [top, bottom]: Line): Line {
  const by = (to.trim.height - from.trim.height) / 2
  return [
    top < -near ? -to.bleed.top : top + by,
    bottom > from.trim.height + near ? to.trim.height + to.bleed.bottom : bottom + by,
  ]
}

function moveObject(object: PageObject, from: CoverGeometry, to: CoverGeometry): ObjectValues {
  const box = seen(object)
  const [left, right] = moveSides(from, to, [box.x, box.x + box.width])
  const [top, bottom] = moveEnds(from.sheet, to.sheet, [box.y, box.y + box.height])
  const [across, down] = [right - left, bottom - top]
  const turned = box.x !== object.x || box.y !== object.y
  const [width, height] = turned ? [down, across] : [across, down]
  const x = left + (across - width) / 2
  const y = top + (down - height) / 2
  const same = [x - object.x, y - object.y, width - object.width, height - object.height].every(
    (difference) => Math.abs(difference) < 1e-6,
  )
  return same ? {} : { x, y, width, height }
}

const isOnFlap = (object: PageObject, geometry: CoverGeometry) =>
  ['backFlap', 'frontFlap'].includes(panelAt(geometry, object.x + object.width / 2))

function refitCover(book: Book, next: Book): Command[] {
  const [from, to] = [coverGeometry(book), coverGeometry(next)]
  const changes = next.cover.objects.flatMap((object): [Id, ObjectValues][] => {
    const onFlap = from.hasFlaps !== to.hasFlaps && isOnFlap(object, from)
    const values = { ...moveObject(object, from, to), ...(onFlap ? { hidden: !to.hasFlaps } : {}) }
    return Object.keys(values).length ? [[object.id, values]] : []
  })
  return changes.length
    ? [{ type: 'changeObjects', pageId: next.cover.id, objects: Object.fromEntries(changes) }]
    : []
}

export const withCover = (book: Book, commands: Command[]): Command[] => [
  ...commands,
  ...refitCover(book, applyCommands(book, commands)),
]

export function changeSpec(book: Book, values: Partial<BookSpec>): Command[] {
  const next = { ...book.spec, ...values }
  const spec = { ...next, profile: profileFor(next.profile, next, book.spec) }
  return withCover(book, [{ type: 'changeBook', values: { spec } }])
}

export function paintPanel(
  book: Book,
  name: 'back' | 'spine' | 'front',
  background: Extract<Background, { kind: 'color' | 'photo' }> | null,
): Command[] {
  const geometry = coverGeometry(book)
  const label = `Background of the ${name}`
  const pageId = book.cover.id
  const old = book.cover.objects.filter((object) => object.name === label).map(({ id }) => id)
  const whole = bleedBox(geometry.sheet)
  const panel = geometry.panels[name]
  const left = name === 'back' && !geometry.hasFlaps ? whole.x : panel.x
  const right =
    name === 'front' && !geometry.hasFlaps ? whole.x + whole.width : panel.x + panel.width
  const box = { x: left, y: whole.y, width: right - left, height: whole.height }
  const base = {
    ...box,
    id: newId(),
    angle: 0,
    groupId: null,
    locked: false,
    hidden: false,
    name: label,
  }
  const photo = background?.kind === 'photo' ? book.photos[background.photoId] : undefined
  const crop = photo ? smartCrop(photo, box) : plainCrop
  return [
    ...(old.length ? [{ type: 'deleteObjects' as const, pageId, objectIds: old }] : []),
    ...(background
      ? [
          {
            type: 'addObjects' as const,
            pageId,
            at: 0,
            objects: [
              background.kind === 'color'
                ? {
                    ...base,
                    kind: 'shape' as const,
                    shape: 'rectangle' as const,
                    fill: background.color,
                    border: null,
                  }
                : { ...plainFrame, ...base, photoId: background.photoId, crop },
            ],
          },
        ]
      : []),
  ]
}
