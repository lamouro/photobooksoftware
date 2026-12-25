import { isPart } from '@photobook/core'
import { defaultSettings, settingGuards, type Settings } from '../shared/settings.ts'
import { readJson, writeJson } from './json-file.ts'

export class SettingsStore {
  private readonly path: string
  private values: Settings

  constructor(path: string) {
    this.path = path
    const stored = readJson(path)
    const known = Object.entries(typeof stored === 'object' && stored ? stored : {}).filter(
      ([key, value]) => isPart(settingGuards)({ [key]: value }),
    )
    this.values = { ...defaultSettings, ...Object.fromEntries(known) }
  }

  get current(): Settings {
    return this.values
  }

  change(values: Partial<Settings>): void {
    this.values = { ...this.values, ...values }
    writeJson(this.path, this.values)
  }
}
