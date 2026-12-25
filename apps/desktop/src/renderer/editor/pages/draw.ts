import {
  type Book,
  coverGeometry,
  type Id,
  isLinked,
  type Page,
  type Photo,
  sheetOf,
  sideOf,
  type Spread,
  spreadPages,
} from '@photobook/core'
import {
  changesPixels,
  describePage,
  drawPage,
  type PageDrawing,
  type PhotoItem,
} from '@photobook/render'
import { photoAddress } from '../../book/address.ts'
import { fonts, loadFonts } from '../../fonts.ts'
import { withLook } from '../pictures.ts'
import { drawStandIn, isStandIn } from './stand-ins.ts'

type Part = 'whole' | 'front' | 'spine'
export type Scene = { book: Book; spread: Spread; part?: Part }
type Placed = { left: number; drawing: PageDrawing }

const pictures = new Map<string, Promise<ImageBitmap | null>>()
const mostKept = 200
export const nearby = '200px'
const small = 160
const large = 320

async function readPicture(
  sessionId: Id,
  photo: Photo,
  item: PhotoItem,
  width: number,
): Promise<ImageBitmap | null> {
  if (isStandIn(photo)) return drawStandIn(photo)
  const reply = await fetch(photoAddress(sessionId, photo, 'thumbnail'))
  if (!reply.ok) return null
  const picture = await createImageBitmap(await reply.blob(), {
    resizeWidth:
      photo.width >= photo.height ? width : Math.round((width * photo.width) / photo.height),
    resizeQuality: 'medium',
  })
  if (!changesPixels(item.look)) return picture
  const looked = await withLook(picture, item.look)
  picture.close()
  return looked
}

function pictureFor(sessionId: Id, photo: Photo, item: PhotoItem, scale: number) {
  const width = Math.hypot(item.picture[0], item.picture[1]) * scale > small ? large : small
  const look = changesPixels(item.look) ? JSON.stringify(item.look) : ''
  const key = `${photo.fingerprint} ${width} ${look}`
  const known = pictures.get(key)
  const picture = known ?? readPicture(sessionId, photo, item, width).catch(() => null)
  pictures.delete(key)
  pictures.set(key, picture)
  for (const old of pictures.keys()) {
    if (pictures.size <= mostKept) break
    pictures.delete(old)
  }
  return picture
}

function areaOf({ book, spread, part = 'whole' }: Scene) {
  if (spread.right?.kind !== 'cover') {
    const { width, height } = book.spec.trim
    return { x: 0, width: width * spreadPages(spread).length, height }
  }
  const { sheet, panels } = coverGeometry(book)
  if (part === 'whole') return { x: 0, ...sheet.trim }
  const { x, width, height } = panels[part]
  return { x, width, height }
}

export function shapeOf(scene: Scene): number {
  const { width, height } = areaOf(scene)
  return width / height
}

const textsOn = (book: Book, pages: Page[]) =>
  pages.flatMap(({ objects }) =>
    objects.flatMap((object) =>
      object.kind === 'text' ? (book.stories[object.storyId] ?? []) : [],
    ),
  )

let turn: Promise<unknown> = Promise.resolve()
const nextTurn = (): Promise<unknown> => {
  turn = turn.then(() => new Promise((next) => setTimeout(next)))
  return turn
}

export async function drawScene(
  scene: Scene,
  sessionId: Id,
  height: number,
  isWanted: () => boolean,
): Promise<OffscreenCanvas | null> {
  const { book, spread } = scene
  const pages = spreadPages(spread)
  await loadFonts({ styles: book.styles, stories: textsOn(book, pages) })
  await nextTurn()
  if (!isWanted()) return null
  const area = areaOf(scene)
  const scale = height / area.height
  const drawings = pages.map((page, index): Placed => ({
    left: index * book.spec.trim.width - area.x,
    drawing: describePage(book, page, fonts, sheetOf(book, page)),
  }))
  const found = new Map<PhotoItem, ImageBitmap | null>()
  await Promise.all(
    drawings.flatMap(({ drawing }) =>
      drawing.items.map(async (item) => {
        const photo = item.kind === 'photo' ? book.photos[item.photoId] : undefined
        if (photo && item.kind === 'photo')
          found.set(item, await pictureFor(sessionId, photo, item, scale))
      }),
    ),
  )
  await nextTurn()
  if (!isWanted()) return null
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(area.width * scale)), height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  for (const { left, drawing } of drawings) {
    context.save()
    context.scale(scale, scale)
    context.translate(left, 0)
    context.beginPath()
    context.rect(0, 0, drawing.trim.width, drawing.trim.height)
    context.clip()
    drawPage(context, drawing, {
      fonts,
      picture: (item) => found.get(item) ?? null,
      pixelsPerPoint: scale,
      editor: true,
    })
    context.restore()
  }
  return canvas
}

const bookParts = [
  'title',
  'subtitle',
  'author',
  'spec',
  'theme',
  'styles',
  'chapters',
  'pageNumbers',
  'header',
  'issue',
  'notebook',
  'wall',
] as const satisfies (keyof Book)[]

const homesOf = ['pages', 'cover', 'insideCovers'] as const

export function looksSame(a: Scene, b: Scene): boolean {
  if (a === b) return true
  const [before, after] = [a.book, b.book]
  const isCover = b.spread.right?.kind === 'cover'
  if (a.spread.left !== b.spread.left || a.spread.right !== b.spread.right) return false
  if (bookParts.some((key) => before[key] !== after[key])) return false
  if (isCover && before.pages.length !== after.pages.length) return false
  return spreadPages(b.spread).every((page) => {
    const background = page.background ?? after.theme?.background
    if (page.kind !== 'cover' && sideOf(before, page) !== sideOf(after, page)) return false
    return (
      (background?.kind !== 'photo' ||
        before.photos[background.photoId] === after.photos[background.photoId]) &&
      page.objects.every((object) => {
        if (object.kind === 'text')
          return (
            before.stories[object.storyId] === after.stories[object.storyId] &&
            (homesOf.every((key) => before[key] === after[key]) || !isLinked(after, object.storyId))
          )
        const id = object.kind === 'photo' && object.photoId
        return !id || before.photos[id] === after.photos[id]
      })
    )
  })
}
