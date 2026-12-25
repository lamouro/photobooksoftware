import type { Id } from '@photobook/core'
import type { TextRange } from '@photobook/text'
import { useSyncExternalStore } from 'react'

export type TextSelection = TextRange & { storyId: Id }

let current: TextSelection | null = null
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const textSelection = (): TextSelection | null => current
export const useTextSelection = (): TextSelection | null =>
  useSyncExternalStore(subscribe, textSelection)

export function keepTextSelection(selection: TextSelection | null): void {
  current = selection
  for (const listener of listeners) listener()
}
