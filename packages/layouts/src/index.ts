import { coverLayouts } from './cover-layouts.ts'
import type { Layout } from './layout.ts'
import { pageLayouts } from './page-layouts.ts'
import { spreadLayouts } from './spread-layouts.ts'

export const layouts: Layout[] = [...pageLayouts, ...spreadLayouts, ...coverLayouts]

export {
  type Applied,
  applyLayout,
  type ApplyOptions,
  layoutsFor,
  mirrorPage,
  respace,
  shufflePhotos,
} from './apply.ts'
export {
  changeSpec,
  type CoverGeometry,
  coverGeometry,
  coverSheet,
  estimateSpine,
  paintPanel,
  type PanelName,
  withCover,
} from './cover.ts'
export {
  type CustomLayout,
  isCustomLayout,
  layoutFromPage,
  readLayoutFile,
  readThemeFile,
  writeLayoutFile,
  writeThemeFile,
} from './custom.ts'
export {
  autoflow,
  type Draft,
  draftBook,
  type DraftChoices,
  type DraftPlan,
  type LeftOut,
  planDraft,
  redoSpread,
  usualChoices,
} from './draft.ts'
export { shrinkToFit, spineText, type SpineText } from './fit.ts'
export {
  arrange,
  defaultSpacing,
  findLayout,
  type Layout,
  type LayoutKind,
  mirrorLayout,
  photoSlots,
  type Placement,
  spacingOf,
} from './layout.ts'
export { firstCrop, partCrop } from './objects.ts'
export { applyTheme, contrast, hardToRead, recolorTheme, themeFromBook } from './theme.ts'
export { themes } from './themes.ts'
export {
  bitsApart,
  blurryPhotos,
  type PhotoStack,
  photoStacks,
  scorePhotos,
  similarPhotos,
} from './quality.ts'
