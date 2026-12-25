import type { SnapTo } from '@photobook/core'
import type { Settings } from '../../shared/settings.ts'

export type EditorSettings = Pick<
  Settings,
  'units' | 'showGuides' | 'snapToGuides' | 'snapToObjects' | 'snapToGrid' | 'nudge'
>

export const snapSettings = (settings: EditorSettings): SnapTo => ({
  guides: settings.snapToGuides,
  objects: settings.snapToObjects,
  grid: settings.snapToGrid,
})
