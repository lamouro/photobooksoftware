import type { Id } from '@photobook/core'

export const editingChannels = {
  paste: 'editing:paste',
  copyPhotos: 'editing:copy-photos',
  openCalculator: 'editing:open-calculator',
} as const

export type EditingBridge = {
  paste: () => Promise<void>
  copyPhotos: (from: Id, to: Id, fingerprints: string[]) => Promise<string[]>
  openCalculator: () => Promise<void>
}
