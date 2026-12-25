import type { SnapTo, Unit } from '@photobook/core'

export type EditorSettings = {
  units: Extract<Unit, 'in' | 'cm'>
  showGuides: boolean
  snapToGuides: boolean
  snapToObjects: boolean
  snapToGrid: boolean
  nudge: number
}

export const plainSettings: EditorSettings = {
  units: 'in',
  showGuides: true,
  snapToGuides: true,
  snapToObjects: true,
  snapToGrid: false,
  nudge: 1,
}

export const snapSettings = (settings: EditorSettings): SnapTo => ({
  guides: settings.snapToGuides,
  objects: settings.snapToObjects,
  grid: settings.snapToGrid,
})
