export { type Canvas, type CanvasOptions, drawPage } from './canvas.ts'
export { toRgb } from './color.ts'
export { type PlacedPhoto, placePhoto } from './crop.ts'
export { describePage, pageSheet, sideOf } from './describe.ts'
export { captionFields, pageFields } from './fields.ts'
export {
  bleedBox,
  type DrawingItem,
  type EditorItem,
  type PageDrawing,
  type PhotoItem,
  type PrintedItem,
  printedItems,
  type ShadowItem,
  type ShapeItem,
  type Sheet,
  type TextItem,
} from './drawing.ts'
export { type Matrix, multiply, type Path } from './geometry.ts'
export { applyLook, changesPixels } from './look.ts'
export { patternNames } from './patterns.ts'
export { type ShadowPicture, shadowPicture } from './shadow.ts'
