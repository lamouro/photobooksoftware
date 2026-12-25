import { includedProfiles, type PrinterProfile, readProfile, writeProfile } from '@photobook/core'

const key = 'printer-profiles'

export function savedProfiles(): PrinterProfile[] {
  try {
    const texts = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown
    return Array.isArray(texts)
      ? texts.flatMap((words) => (typeof words === 'string' ? (readProfile(words) ?? []) : []))
      : []
  } catch {
    return []
  }
}

export const allProfiles = (saved: PrinterProfile[]): PrinterProfile[] => {
  const changed = new Set(saved.map(({ id }) => id))
  return [...includedProfiles.filter(({ id }) => !changed.has(id)), ...saved]
}

export function saveProfile(saved: PrinterProfile[], profile: PrinterProfile): PrinterProfile[] {
  const next = [...saved.filter(({ id }) => id !== profile.id), profile]
  localStorage.setItem(key, JSON.stringify(next.map(writeProfile)))
  return next
}
