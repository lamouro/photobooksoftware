import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { type Editor, type Id, isAnalysed } from '@photobook/core'
import type { AnalysisProgress } from '../../shared/photos.ts'

export type Analysis = { progress: AnalysisProgress | null }

export function useAnalysis(editor: Editor, sessionId: Id, isPaused: boolean): Analysis {
  const { history } = useSyncExternalStore(editor.subscribe, editor.state)
  const { photos } = history.book
  const [progress, setProgress] = useState<AnalysisProgress | null>(null)
  const [isRunning, setRunning] = useState(false)
  const [failed, setFailed] = useState<ReadonlySet<Id>>(new Set())
  const isStarted = useRef(false)
  const waiting = Object.values(photos).filter(
    (photo) => !isAnalysed(photo) && !failed.has(photo.id),
  )
  const total = waiting.length

  useEffect(
    () =>
      window.photos.onAnalysed(({ changes, progress: next }) => {
        const known = editor.state().history.book.photos
        editor.changePhotosQuietly(
          Object.fromEntries(Object.entries(changes).filter(([id]) => known[id])),
        )
        setProgress(next.done < next.total ? next : null)
      }),
    [editor],
  )

  useEffect(() => {
    if (isPaused || isRunning || !total || isStarted.current) return
    isStarted.current = true
    void (async () => {
      const isSaved = await editor.flush()
      setRunning(true)
      setProgress({ done: 0, total })
      const missed = isSaved ? await window.photos.analyse(sessionId).catch(() => null) : null
      const all = Object.keys(editor.state().history.book.photos)
      setFailed((known) => new Set([...known, ...(missed ?? all)]))
      isStarted.current = false
      setProgress(null)
      setRunning(false)
    })()
  }, [editor, sessionId, isPaused, isRunning, total])

  useEffect(() => {
    if (!isRunning) return undefined
    const hold = () => void window.photos.hold(sessionId, true)
    const release = () => void window.photos.hold(sessionId, false)
    window.addEventListener('pointerdown', hold, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('dragend', release, true)
    return () => {
      window.removeEventListener('pointerdown', hold, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('dragend', release, true)
      release()
    }
  }, [isRunning, sessionId])

  const isDue = !isPaused && total > 0
  return useMemo(
    () => ({ progress: progress ?? (isDue ? { done: 0, total } : null) }),
    [progress, isDue, total],
  )
}
