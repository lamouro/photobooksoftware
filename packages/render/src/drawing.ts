import type { Box, Color, Id, Look } from '@photobook/core'
import type { TextFrame, TextLayout } from '@photobook/text'
import type { Matrix, Path } from './geometry.ts'

type Placed = { objectId: Id | null; matrix: Matrix }

export type ShapeItem = Placed & {
  kind: 'shape'
  path: Path
  fill: Color | null
  stroke: { color: Color; width: number } | null
}
export type PhotoItem = Placed & {
  kind: 'photo'
  photoId: Id
  clip: Path
  picture: Matrix
  look: Look
  opacity: number
}
export type ShadowItem = Placed & {
  kind: 'shadow'
  path: Path
  spread: number
  dx: number
  dy: number
  opacity: number
}
export type TextItem = Placed &
  TextLayout & {
    kind: 'text'
    frame: TextFrame
  }
export type EditorItem = Placed & { editorOnly: true } & (
    | { kind: 'emptyFrame'; path: Path; box: Box; missingPhoto: boolean }
    | { kind: 'overflow'; box: Box }
  )
export type PrintedItem = ShapeItem | PhotoItem | ShadowItem | TextItem
export type DrawingItem = PrintedItem | EditorItem

export type Sheet = {
  trim: { width: number; height: number }
  bleed: { top: number; right: number; bottom: number; left: number }
}
export type PageDrawing = Sheet & { pageId: Id; items: DrawingItem[] }

export const printedItems = (drawing: PageDrawing): PrintedItem[] =>
  drawing.items.filter((item): item is PrintedItem => !('editorOnly' in item))

export const bleedBox = ({ trim, bleed }: Sheet): Box => ({
  x: 0 - bleed.left,
  y: 0 - bleed.top,
  width: trim.width + bleed.left + bleed.right,
  height: trim.height + bleed.top + bleed.bottom,
})
