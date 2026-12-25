import { useEffect, useRef, useState } from 'react'
import type { ExportProgress } from '../../shared/exports.ts'
import { holdWindow } from './hold.ts'

type Failed = { kind: 'failed'; reason: 'broken'; detail: string }
type Run<Reply> =
  | Reply
  | Failed
  | { kind: 'choosing' }
  | { kind: 'notSaved' }
  | ({ kind: 'running' } & ExportProgress)

export type Closing = { isAsked: boolean; answer: (closes: boolean) => void }

export function useRun<Reply extends { kind: string }>(
  beforeExport: () => Promise<boolean>,
  work: () => Promise<Reply>,
) {
  const [run, setRun] = useState<Run<Reply>>({ kind: 'choosing' })
  const [isAsked, setAsked] = useState(false)
  const closes = useRef(false)
  const isRunning = run.kind === 'running'
  useEffect(
    () =>
      window.exporting.onProgress((progress) =>
        setRun((last) => (last.kind === 'running' ? { kind: 'running', ...progress } : last)),
      ),
    [],
  )
  useEffect(() => (isRunning ? holdWindow(() => setAsked(true)) : undefined), [isRunning])
  const start = async () => {
    setAsked(false)
    closes.current = false
    setRun({ kind: 'running', done: 0, total: 0 })
    try {
      const reply = (await beforeExport()) ? await work() : ({ kind: 'notSaved' } as const)
      setRun(reply)
      if (closes.current && reply.kind !== 'failed' && reply.kind !== 'notSaved') window.close()
    } catch (error) {
      setRun({ kind: 'failed', reason: 'broken', detail: String(error) })
    }
  }
  const closing: Closing = {
    isAsked,
    answer: (isClosing) => {
      closes.current = isClosing
      setAsked(false)
    },
  }
  return { run, closing, start: () => void start(), reset: () => setRun({ kind: 'choosing' }) }
}
