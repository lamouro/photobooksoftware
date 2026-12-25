import type { Id } from '@photobook/core'
import type { TextRange } from '@photobook/text'

export type TextSelection = TextRange & { storyId: Id }

let current: TextSelection | null = null

export const textSelection = (): TextSelection | null => current

export function keepTextSelection(selection: TextSelection | null): void {
  current = selection
}
