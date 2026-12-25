import { existsSync, readFileSync } from 'node:fs'

export function ownMemory(pid: number, reported: number): number {
  if (!existsSync('/proc/self/smaps_rollup')) return reported
  try {
    const mapped = readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8')
    return Number(/^Pss: +(\d+)/m.exec(mapped)?.[1] ?? reported)
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (code === 'ESRCH' || code === 'ENOENT') return 0
    throw error
  }
}
