import type { Book, Id, orderChecklist } from '@photobook/core'
import type { CheckState } from '../../src/renderer/check/useCheck.ts'

export type Shown = {
  name: 'check' | 'export' | 'printer' | 'home' | 'preview' | 'none'
  files?: string[]
  startPageId?: Id
  check?: CheckState
  saves?: boolean
}
export type Harness = {
  open: (first: Shown) => Promise<Id>
  show: (shown: Shown) => void
  book: () => Book
  checklist: () => ReturnType<typeof orderChecklist>
  events: () => string[]
}
