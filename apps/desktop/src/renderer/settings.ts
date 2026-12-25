import { useSyncExternalStore } from 'react'
import { type ChosenByPage, defaultSettings, type SettingsView } from '../shared/settings.ts'

let current: SettingsView = { ...defaultSettings, booksFolder: '' }
const listeners = new Set<() => void>()

function show(next: SettingsView): void {
  current = next
  for (const listener of listeners) listener()
}

export async function loadSettings(): Promise<void> {
  window.settings.onChange(show)
  show(await window.settings.read())
}

export function changeSettings(values: Partial<ChosenByPage>): void {
  show({ ...current, ...values })
  void window.settings.change(values)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useSettings = (): SettingsView => useSyncExternalStore(subscribe, () => current)
