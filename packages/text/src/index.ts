export {
  type Caret,
  caretAt,
  lineEdge,
  lineStep,
  positionAt,
  selectionBoxes,
  type TextPosition,
} from './caret.ts'
export {
  changeLook,
  changeParagraphs,
  clearLook,
  isEmptyRange,
  lookBefore,
  ownLook,
  paragraphText,
  placeIn,
  plainText,
  rangeOf,
  replaceText,
  setStyle,
  type SharedLook,
  sharedLook,
  stepFrom,
  textIn,
  type TextRange,
  wholeRange,
  wordAt,
} from './edit.ts'
export type { EmojiPart } from './emoji.ts'
export { bundledFaces, type FontFace } from './faces.ts'
export { type FindOptions, findText, replaceMatches, type TextMatch } from './find.ts'
export { Fonts } from './fonts.ts'
export {
  columnWidth,
  type EmojiPicture,
  flowText,
  type GlyphRun,
  layoutText,
  shifts,
  type TextFlow,
  type TextFrame,
  type TextLayout,
  type TextLine,
  type TextOverflow,
  type Underline,
} from './layout.ts'
export { pastedPage, pastedText, type PastedNode, withoutStyling, writeHtml } from './paste.ts'
export type { FieldValues, ResolvedParagraph, ResolvedSpan } from './resolve.ts'
export { type TextProblem, textSize } from './shape.ts'
export { type Tidying, tidyTyped } from './tidy.ts'
export {
  type ImportedText,
  type LeftOut,
  readText,
  type TextFile,
  TooMuchText,
} from './import/index.ts'
