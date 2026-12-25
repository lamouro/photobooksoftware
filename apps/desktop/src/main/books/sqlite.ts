import { DatabaseSync, type StatementSync } from 'node:sqlite'
import type { SaveFailure } from '@photobook/core'

export function attempt<T>(work: () => T): T | undefined {
  try {
    return work()
  } catch {
    return undefined
  }
}

const shortRead = 522
const primaryCode = (error: unknown): number =>
  error instanceof Error && 'errcode' in error && error.errcode !== shortRead
    ? Number(error.errcode) & 0xff
    : 0

const nodeCode = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : undefined

export const isBusy = (error: unknown): boolean => [5, 6].includes(primaryCode(error))
export const cannotRead = (error: unknown): boolean =>
  [3, 5, 6, 8, 10, 14].includes(primaryCode(error)) ||
  ['EACCES', 'EPERM', 'EIO', 'EBUSY'].includes(String(nodeCode(error)))

export const isDamage = (error: unknown): boolean =>
  primaryCode(error) === 11 ||
  (error instanceof Error && 'errcode' in error && error.errcode === shortRead)

export function failureOf(error: unknown): SaveFailure {
  if (primaryCode(error) === 13 || nodeCode(error) === 'ENOSPC') return 'full'
  if (nodeCode(error) === 'ENOENT') return 'moved'
  return error instanceof ChangedElsewhere ? 'changedElsewhere' : 'failed'
}

export class ChangedElsewhere extends Error {}

export class Database {
  readonly raw: DatabaseSync
  private readonly statements = new Map<string, StatementSync>()

  constructor(path: string, readOnly: boolean) {
    this.raw = new DatabaseSync(path, { readOnly, timeout: 2000, defensive: true })
  }

  private statement(sql: string): StatementSync {
    const found = this.statements.get(sql) ?? this.raw.prepare(sql)
    this.statements.set(sql, found)
    return found
  }

  run(sql: string, ...values: (string | number | Uint8Array)[]): void {
    this.statement(sql).run(...values)
  }

  all<T>(sql: string, ...values: (string | number)[]): T[] {
    return this.statement(sql).all(...values) as T[]
  }

  transaction(work: () => void): void {
    this.raw.exec('BEGIN IMMEDIATE')
    try {
      work()
      this.raw.exec('COMMIT')
    } catch (error) {
      if (this.raw.isTransaction) this.raw.exec('ROLLBACK')
      throw error
    }
  }

  snapshot<T>(work: () => T): T {
    if (this.raw.isTransaction) return work()
    this.raw.exec('BEGIN')
    try {
      return work()
    } finally {
      if (this.raw.isTransaction) this.raw.exec('ROLLBACK')
    }
  }

  close(): void {
    if (this.raw.isOpen) this.raw.close()
  }
}
