import type { Layout } from '@photobook/core'
import { magazinePages, mastheadCover } from './magazine-layouts.ts'
import { coverLayouts } from './cover-layouts.ts'
import { pageLayouts } from './page-layouts.ts'
import { spreadLayouts } from './spread-layouts.ts'

export type { Layout } from '@photobook/core'
export const layouts: Layout[] = [...pageLayouts, ...spreadLayouts, ...coverLayouts]
export const magazineLayouts: Layout[] = [...magazinePages, ...mastheadCover]

export {
  type Applied,
  applyLayout,
  type ApplyOptions,
  layoutsFor,
  mirrorPage,
  respace,
  shufflePhotos,
} from './apply.ts'
export { changePhotoCount, movePhoto, photoCount, placeOnPage, tryAnother } from './one-page.ts'
export {
  type Pick,
  pickPhotos,
  type PickReason,
  unscored,
  usablePhotos,
  type Weighed,
} from './pick.ts'
export { changeSpec, paintPanel, withCover } from './cover.ts'
export {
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
  notInBook,
  type DraftChoices,
  type DraftPlan,
  type LeftOut,
  photosToSort,
  planDraft,
  redoSpread,
  usualChoices,
} from './draft.ts'
export {
  addPagesUntilItFits,
  continueOnNextPage,
  keepInStep,
  linkBoxes,
  placeText,
  unlinkBox,
} from './flowing.ts'
export { growToFit, shrinkToFit, spineLeftOff, spineText, type SpineText } from './fit.ts'
export {
  arrange,
  defaultSpacing,
  findLayout,
  mirrorLayout,
  photoSlots,
  type Placement,
  spacingOf,
} from './layout.ts'
export { isSameShape, resizeBook, type Resized } from './resize.ts'
export { applyTheme, contrast, hardToRead, recolorTheme, themeFromBook } from './theme.ts'
export { contentsPage, fillEmpty, layOut, takeFromTray, trayOf, withTray } from './tray.ts'
export { changeWall } from './wall.ts'
export { themes } from './themes.ts'
export {
  bitsApart,
  blurryPhotos,
  type PhotoStack,
  photoStacks,
  scorePhotos,
  similarPhotos,
} from './quality.ts'
