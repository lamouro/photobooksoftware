export { type Caret, caretAt, positionAt, type TextPosition } from './caret.ts'
export { bundledFaces, type FontFace } from './faces.ts'
export { Fonts } from './fonts.ts'
export {
  type GlyphRun,
  layoutText,
  shifts,
  type TextFrame,
  type TextLayout,
  type TextLine,
  type TextOverflow,
  type Underline,
} from './layout.ts'
export type { FieldValues, ResolvedParagraph, ResolvedSpan } from './resolve.ts'
export { type TextProblem, textSize } from './shape.ts'
