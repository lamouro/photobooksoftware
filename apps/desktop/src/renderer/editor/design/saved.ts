import {
  type Book,
  type CustomLayout,
  isCustomLayout,
  isTheme,
  type Layout,
  type Theme,
} from '@photobook/core'
import { type Draft, layouts, magazineLayouts } from '@photobook/layouts'
import { useSyncExternalStore } from 'react'

function shelf<T extends { id: string }>(key: string, isItem: (value: unknown) => value is T) {
  const listeners = new Set<() => void>()
  const read = (): T[] => {
    try {
      const found: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(found) ? found.filter(isItem) : []
    } catch {
      return []
    }
  }
  let items = read()
  const refresh = () => {
    items = read()
    for (const listener of listeners) listener()
  }
  const write = (next: T[]) => {
    localStorage.setItem(key, JSON.stringify(next))
    refresh()
  }
  window.addEventListener('storage', (event) => {
    if (event.key === key) refresh()
  })
  return {
    all: () => items,
    put: (item: T) => write([...items.filter(({ id }) => id !== item.id), item]),
    remove: (id: string) => write(items.filter((item) => item.id !== id)),
    subscribe: (work: () => void) => {
      listeners.add(work)
      return () => {
        listeners.delete(work)
      }
    },
  }
}

export const savedLayouts = shelf<CustomLayout>('layouts', isCustomLayout)
export const savedThemes = shelf<Theme>('themes', isTheme)
export const useSavedLayouts = () => useSyncExternalStore(savedLayouts.subscribe, savedLayouts.all)
export const useSavedThemes = () => useSyncExternalStore(savedThemes.subscribe, savedThemes.all)

export const allLayouts = (book: Book, own = savedLayouts.all()): Layout[] => [
  ...new Map(
    [
      ...layouts,
      ...(book.spec.size === 'magazine' ? magazineLayouts : []),
      ...(book.layouts ?? []),
      ...own,
    ].map((item) => [item.id, item]),
  ).values(),
]

const lastTheme = 'last-theme'
export const lastThemeId = () => localStorage.getItem(lastTheme)
export const rememberTheme = (id: string) => localStorage.setItem(lastTheme, id)

export type DraftResult = Pick<Draft, 'photos' | 'pages' | 'blankPages' | 'leftOut' | 'words'>

const draftKey = (sessionId: string) => `draft ${sessionId}`
export const forgetDraft = (sessionId: string) => localStorage.removeItem(draftKey(sessionId))
export const handOverDraft = (sessionId: string, result: DraftResult) =>
  localStorage.setItem(draftKey(sessionId), JSON.stringify(result))
export const handedDraft = (sessionId: string) =>
  JSON.parse(localStorage.getItem(draftKey(sessionId)) ?? 'null') as DraftResult | null
