import { useEffect, useMemo, useRef, useState } from 'react'
import type { Editor, Id, Photo } from '@photobook/core'
import type { ImportProgress, ImportSummary } from '../../shared/photos.ts'

export type Importer = {
  progress: ImportProgress | null
  summary: ImportSummary | null
  choose: (kind: 'files' | 'folder') => Promise<void>
  drop: (files: Iterable<File>) => Promise<Id[]>
  cancel: () => void
  dismiss: () => void
}

const starting: ImportProgress = { done: 0, total: 0, name: '', waiting: false }

export function useImport(editor: Editor, sessionId: Id): Importer {
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const running = useRef(0)

  const actions = useMemo(() => {
    const received = new Set<Id>()
    const checks = new Set<() => void>()

    function keep(photos: Photo[]): void {
      editor.changePhotosQuietly(Object.fromEntries(photos.map((photo) => [photo.id, photo])))
      for (const { id } of photos) received.add(id)
      for (const check of checks) check()
    }

    const arrival = (ids: Id[]) =>
      new Promise<void>((resolve) => {
        const check = () => {
          if (!ids.every((id) => received.has(id))) return
          checks.delete(check)
          resolve()
        }
        checks.add(check)
        check()
      })

    async function run(work: () => Promise<ImportSummary | null>): Promise<Id[]> {
      running.current += 1
      try {
        await editor.flush()
        const result = await work()
        if (!result) return []
        await arrival(result.sentIds)
        keep(result.lastPhotos)
        setSummary(result)
        const { photos } = editor.state().history.book
        return result.photoIds.filter((id) => photos[id])
      } finally {
        running.current -= 1
        if (!running.current) setProgress(null)
      }
    }

    return {
      keep,
      choose: async (kind: 'files' | 'folder') => {
        setSummary(null)
        await run(() => window.photos.choose(sessionId, kind))
      },
      drop: (files: Iterable<File>) => {
        setSummary(null)
        setProgress(starting)
        return run(() => window.photos.addDropped(sessionId, [...files]))
      },
      cancel: () => void window.photos.cancel(sessionId),
      dismiss: () => setSummary(null),
    }
  }, [editor, sessionId])

  useEffect(() => {
    const stops = [
      window.photos.onAdded(actions.keep),
      window.photos.onProgress((next) => {
        if (running.current) setProgress(next)
      }),
    ]
    return () => stops.forEach((stop) => stop())
  }, [actions])

  return { ...actions, progress, summary }
}
