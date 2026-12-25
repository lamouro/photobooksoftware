import {
  apply,
  bleedBox,
  type Book,
  type Id,
  type Page,
  pageLeft,
  sheetOf,
  type Spread,
  spreadPages,
  type View,
} from '@photobook/core'
import {
  type Canvas,
  describePage,
  drawItems,
  drawPage,
  type PageDrawing,
  type PhotoItem,
} from '@photobook/render'
import type { Fonts } from '@photobook/text'
import type Konva from 'konva'
import { useCallback, useState } from 'react'
import { Shape } from 'react-konva'
import type { FindPicture } from './pictures.ts'

type Drawn = { left: number; drawing: PageDrawing }
type SceneProps = {
  committed: Book
  book: Book
  spread: Spread
  fonts: Fonts
  view: View
  ratio: number
  findPicture: FindPicture
  trimmed: boolean
  cropping: Id | null
  typing: Id | null
}

type Paint = Canvas<ImageBitmap> & {
  beginPath: () => void
  rect: (x: number, y: number, width: number, height: number) => void
}

type Known = Drawn & { committed: Book; page: Page; facing: Page | null }

class Drawings {
  private readonly known = new Map<Id, Known>()

  of({ committed, book, fonts }: SceneProps, page: Page | null, facing: Page | null): Drawn | null {
    if (!page) return null
    const found = this.known.get(page.id)
    if (found?.committed === committed && found.page === page && found.facing === facing)
      return found
    const drawn = {
      committed,
      page,
      facing,
      left: pageLeft(book, page),
      drawing: describePage(book, page, fonts, sheetOf(book, page)),
    }
    this.known.set(page.id, drawn)
    return drawn
  }
}

function ghost({ items }: PageDrawing, id: Id): PageDrawing['items'] {
  const own = items.filter(({ objectId }) => objectId === id)
  const photo = own.find((item): item is PhotoItem => item.kind === 'photo')
  if (!photo) return own
  const corner = (x: number, y: number) => {
    const point = apply(photo.picture, { x, y })
    return [point.x, point.y] as const
  }
  const clip: PhotoItem['clip'] = [
    ['M', ...corner(0, 0)],
    ['L', ...corner(1, 0)],
    ['L', ...corner(1, 1)],
    ['L', ...corner(0, 1)],
    ['Z'],
  ]
  return [{ ...photo, clip, opacity: 0.35 }, ...own]
}

function cutText({ items }: PageDrawing, id: Id): PageDrawing['items'] {
  return items.flatMap((item) =>
    item.kind === 'text' && item.objectId === id
      ? [
          {
            ...item,
            lines: item.lines
              .filter(({ fits }) => !fits)
              .map((line) => Object.assign({}, line, { fits: true })),
          },
        ]
      : [],
  )
}

export function PageShape(props: SceneProps) {
  const { book, spread, fonts, view, ratio, findPicture, trimmed, cropping, typing } = props
  const { photos } = book
  const [drawings] = useState(() => new Drawings())
  const left = drawings.of(props, spread.left, spread.right)
  const right = drawings.of(props, spread.right, spread.left)

  const draw = useCallback(
    (context: Konva.Context) => {
      const paint = context as unknown as Paint
      const pixelsPerPoint = view.scale * ratio
      const picture = (item: PhotoItem) => {
        const photo = photos[item.photoId]
        return photo ? findPicture(photo, item, pixelsPerPoint) : null
      }
      const options = { fonts, picture, pixelsPerPoint, editor: true }
      const pages = [left, right].filter((page) => page !== null)
      const onPage = (page: Drawn, work: () => void) => {
        paint.save()
        paint.transform(view.scale, 0, 0, view.scale, view.x + page.left * view.scale, view.y)
        work()
        paint.restore()
      }
      for (const page of pages) {
        onPage(page, () => {
          const { trim } = page.drawing
          const area = trimmed ? { x: 0, y: 0, ...trim } : bleedBox(page.drawing)
          const start = pages.length === 2 && page === right ? 0 : area.x
          const end = pages.length === 2 && page === left ? trim.width : area.x + area.width
          paint.beginPath()
          paint.rect(start, area.y, end - start, area.height)
          paint.clip()
          drawPage(paint, page.drawing, options)
        })
      }
      const pageWith = (wanted: Id) =>
        pages.find((page) =>
          spreadPages(spread).some(
            ({ id, objects }) =>
              id === page.drawing.pageId && objects.some((object) => object.id === wanted),
          ),
        )
      const cropped = cropping && pageWith(cropping)
      if (cropped)
        onPage(cropped, () => drawItems(paint, ghost(cropped.drawing, cropping), options))
      const typed = typing && pageWith(typing)
      if (typed) {
        onPage(typed, () => {
          paint.globalAlpha = 0.35
          drawItems(paint, cutText(typed.drawing, typing), options)
        })
      }
    },
    [left, right, view, ratio, findPicture, trimmed, cropping, typing, fonts, photos, spread],
  )
  return (
    <Shape name="pages" view={view} sceneFunc={draw} listening={false} perfectDrawEnabled={false} />
  )
}
