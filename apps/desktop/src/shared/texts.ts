import type { Id } from '@photobook/core'
import type { TextFile } from '@photobook/text'
import type { ImportSummary } from './photos.ts'

export type ChosenText =
  { name: string; file: TextFile } | { problem: 'old' | 'unknown' | 'tooLarge' | 'unreadable' }

export const textChannels = {
  choose: 'texts:choose',
  read: 'texts:read',
  addPictures: 'texts:add-pictures',
} as const

export type TextsBridge = {
  choose: (sessionId: Id) => Promise<ChosenText | null>
  read: (sessionId: Id, file: File) => Promise<ChosenText>
  addPictures: (sessionId: Id, pictures: Uint8Array[]) => Promise<ImportSummary>
}
