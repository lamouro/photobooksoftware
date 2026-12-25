import {
  type Guard,
  isFlag,
  isNumber,
  isOneOf,
  isText,
  isWhole,
  orNull,
  type Unit,
} from '@photobook/core'

export type Settings = {
  units: Extract<Unit, 'in' | 'cm'>
  theme: 'system' | 'light' | 'dark'
  interfaceSize: number
  booksFolder: string | null
  showGuides: boolean
  snapToGuides: boolean
  snapToObjects: boolean
  snapToGrid: boolean
  nudge: number
  curlyQuotes?: boolean
  tidyDashes?: boolean
  tidyDots?: boolean
  autoEnhance: boolean
  skipDuplicates: boolean
  colorProfile: string | null
  cacheLimit: number
  offline: boolean
  tourDone?: boolean
}

export const settingGuards: { [K in keyof Settings]-?: Guard<Exclude<Settings[K], undefined>> } = {
  units: isOneOf('in', 'cm'),
  theme: isOneOf('system', 'light', 'dark'),
  interfaceSize: isNumber(0.9, 1.5),
  booksFolder: orNull(isText(40_000)),
  showGuides: isFlag,
  snapToGuides: isFlag,
  snapToObjects: isFlag,
  snapToGrid: isFlag,
  nudge: isNumber(0.1, 100),
  curlyQuotes: isFlag,
  tidyDashes: isFlag,
  tidyDots: isFlag,
  autoEnhance: isFlag,
  skipDuplicates: isFlag,
  colorProfile: orNull(isText(1000)),
  cacheLimit: isWhole(1, 100),
  offline: isFlag,
  tourDone: isFlag,
}

export const defaultSettings: Settings = {
  units: 'in',
  theme: 'system',
  interfaceSize: 1,
  booksFolder: null,
  showGuides: true,
  snapToGuides: true,
  snapToObjects: true,
  snapToGrid: false,
  nudge: 1,
  autoEnhance: false,
  skipDuplicates: true,
  colorProfile: null,
  cacheLimit: 2,
  offline: false,
}

export type ChosenByPage = Omit<Settings, 'booksFolder' | 'colorProfile'>
export type SettingsView = Settings & { booksFolder: string }
export type About = { version: string; built: string }

export const settingsChannels = {
  read: 'settings:read',
  change: 'settings:change',
  chooseBooksFolder: 'settings:choose-books-folder',
  chooseColorProfile: 'settings:choose-color-profile',
  resetColorProfile: 'settings:reset-color-profile',
  cacheSize: 'settings:cache-size',
  clearCache: 'settings:clear-cache',
  about: 'settings:about',
  openLicenses: 'settings:open-licenses',
  openLogs: 'settings:open-logs',
  copyDiagnostics: 'settings:copy-diagnostics',
  changed: 'settings:changed',
} as const

export type SettingsBridge = {
  read: () => Promise<SettingsView>
  change: (values: Partial<ChosenByPage>) => Promise<void>
  chooseBooksFolder: () => Promise<void>
  chooseColorProfile: () => Promise<boolean>
  resetColorProfile: () => Promise<void>
  cacheSize: () => Promise<number>
  clearCache: () => Promise<void>
  about: () => Promise<About>
  openLicenses: () => Promise<void>
  openLogs: () => Promise<void>
  copyDiagnostics: () => Promise<void>
  onChange: (work: (settings: SettingsView) => void) => () => void
}
