import type { SnapTo } from '@photobook/core'
import type { Tidying } from '@photobook/text'
import type { Settings } from '../../shared/settings.ts'

export type EditorSettings = Pick<
  Settings,
  | 'units'
  | 'showGuides'
  | 'snapToGuides'
  | 'snapToObjects'
  | 'snapToGrid'
  | 'nudge'
  | 'curlyQuotes'
  | 'tidyDashes'
  | 'tidyDots'
>

export const tidySettings = (settings: EditorSettings): Tidying => ({
  quotes: settings.curlyQuotes ?? true,
  dashes: settings.tidyDashes ?? true,
  ellipses: settings.tidyDots ?? true,
})

export const snapSettings = (settings: EditorSettings): SnapTo => ({
  guides: settings.snapToGuides,
  objects: settings.snapToObjects,
  grid: settings.snapToGrid,
})
