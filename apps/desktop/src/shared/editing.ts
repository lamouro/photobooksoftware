import type { Id } from '@photobook/core'
import type { FontFace } from '@photobook/text'

export const editingChannels = {
  paste: 'editing:paste',
  copyPhotos: 'editing:copy-photos',
  openCalculator: 'editing:open-calculator',
  fonts: 'editing:fonts',
} as const

export type EditingBridge = {
  paste: () => Promise<void>
  copyPhotos: (from: Id, to: Id, fingerprints: string[]) => Promise<string[]>
  openCalculator: () => Promise<void>
  fonts: () => Promise<FontFace[]>
}
