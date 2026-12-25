import { existsSync, rmSync } from 'node:fs'
import type { Viewing } from '../../shared/books.ts'
import { Database, isBusy } from './sqlite.ts'

export type Lock = { leftBehind: boolean; release: () => void }

export function takeLock(book: string): Lock | Viewing {
  const path = `${book}-lock`
  const leftBehind = existsSync(path)
  let database: Database | undefined
  try {
    database = new Database(path, false)
    database.raw.exec('PRAGMA busy_timeout = 0; PRAGMA journal_mode = MEMORY; BEGIN EXCLUSIVE')
  } catch (error) {
    database?.close()
    return isBusy(error) ? 'inUse' : 'cannotWrite'
  }
  return {
    leftBehind,
    release: () => {
      database.close()
      try {
        rmSync(path, { force: true })
      } catch {
        return
      }
    },
  }
}
