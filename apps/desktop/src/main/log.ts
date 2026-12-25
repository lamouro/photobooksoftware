import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

const mostBytes = 5 * 1000 * 1000

function describe(error: unknown): string[] {
  if (!(error instanceof Error)) return ['not an error']
  const code = 'code' in error ? [String(error.code)] : []
  const steps = [...(error.stack ?? '').matchAll(/^ +at (?:(?:async )?([\w.<>[\] ]+) \()?(.+)$/gm)]
  return [
    error.name,
    ...code,
    ...steps.slice(0, 12).map(([, name = '', place = '']) => {
      const file = /([\w.-]+:\d+:\d+)\)?$/.exec(place)?.[1] ?? 'elsewhere'
      return `${name} ${file}`.trim()
    }),
  ]
}

export class Log {
  readonly folder: string

  constructor(folder: string) {
    this.folder = folder
  }

  write(event: string, error?: unknown): void {
    const parts = error === undefined ? [] : describe(error)
    const line = `${[new Date().toISOString(), event, ...parts].join(' | ')}\n`
    const path = join(this.folder, 'app.log')
    try {
      mkdirSync(this.folder, { recursive: true })
      const { size } = statSync(path, { throwIfNoEntry: false }) ?? { size: 0 }
      if (size + line.length > mostBytes) renameSync(path, join(this.folder, 'app-older.log'))
      appendFileSync(path, line)
    } catch {
      return
    }
  }
}
