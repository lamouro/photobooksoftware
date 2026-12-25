export { apply, bounds, invert, overlap } from './boxes.ts'
export { type Canvas, type CanvasOptions, drawPage } from './canvas.ts'
export { toRgb } from './color.ts'
export { coverGeometry, type PanelName } from './cover.ts'
export { type PlacedPhoto, placePhoto } from './crop.ts'
export { describePage } from './describe.ts'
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
export { type Matrix, move, multiply, type Path, rectangle } from './geometry.ts'
export { applyLook, changesPixels } from './look.ts'
export { patternNames } from './patterns.ts'
export { applyProof, printedColor, proofSteps, type ProofTable } from './proof.ts'
export { coverSheet, pageSheet, printedPageSheet, sideOf } from './sheet.ts'
export { type ShadowPicture, shadowPicture } from './shadow.ts'
