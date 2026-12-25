import { useEffect, useState } from 'react'
import type { ExportProgress } from '../../shared/exports.ts'

type Failed = { kind: 'failed'; reason: 'broken'; detail: string }
type Run<Reply> =
  | Reply
  | Failed
  | { kind: 'choosing' }
  | { kind: 'notSaved' }
  | ({ kind: 'running' } & ExportProgress)

export function useRun<Reply>(beforeExport: () => Promise<boolean>, work: () => Promise<Reply>) {
  const [run, setRun] = useState<Run<Reply>>({ kind: 'choosing' })
  useEffect(
    () =>
      window.exporting.onProgress((progress) =>
        setRun((last) =>
          (last as { kind: string }).kind === 'running' ? { kind: 'running', ...progress } : last,
        ),
      ),
    [],
  )
  const start = async () => {
    setRun({ kind: 'running', done: 0, total: 0 })
    try {
      setRun((await beforeExport()) ? await work() : { kind: 'notSaved' })
    } catch (error) {
      setRun({ kind: 'failed', reason: 'broken', detail: String(error) })
    }
  }
  return { run, start: () => void start(), reset: () => setRun({ kind: 'choosing' }) }
}
