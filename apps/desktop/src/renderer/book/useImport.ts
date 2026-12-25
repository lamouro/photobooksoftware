import { useEffect, useMemo, useRef, useState } from 'react'
import { type Editor, type Id, newId, type Photo } from '@photobook/core'
import type { ImportProgress, ImportSummary } from '../../shared/photos.ts'

export type Importer = {
  progress: ImportProgress | null
  summary: ImportSummary | null
  choose: (kind: 'files' | 'folder') => Promise<void>
  run: (work: () => Promise<ImportSummary | null>) => Promise<Id[]>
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

    function addToAlbums(found: ImportSummary['albums']): void {
      const { albums, photos } = editor.state().history.book
      const next = [...albums]
      for (const { name, photoIds } of found) {
        const here = photoIds.filter((id) => photos[id])
        const at = next.findIndex((album) => album.name === name)
        const album = next[at] ?? { id: newId(), name, photoIds: [] }
        const all = [...new Set([...album.photoIds, ...here])]
        if (all.length > album.photoIds.length)
          next.splice(at < 0 ? next.length : at, 1, { ...album, photoIds: all })
      }
      const isChanged = next.some((album, index) => album !== albums[index])
      if (isChanged) editor.edit([{ type: 'changeBook', values: { albums: next } }])
    }

    async function run(work: () => Promise<ImportSummary | null>): Promise<Id[]> {
      running.current += 1
      try {
        await editor.flush()
        const result = await work()
        if (!result) return []
        await arrival(result.sentIds)
        keep(result.lastPhotos)
        addToAlbums(result.albums)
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
      run: (work: () => Promise<ImportSummary | null>) => {
        setSummary(null)
        return run(work)
      },
      choose: async (kind: 'files' | 'folder') => {
        setSummary(null)
        await run(() => window.photos.choose(sessionId, kind))
      },
      drop: (files: Iterable<File>) => {
        setSummary(null)
        setProgress(starting)
        return run(() => window.photos.addDropped(sessionId, [...files]))
      },
      cancel: () => {
        void window.google.cancel()
        void window.photos.cancel(sessionId)
      },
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
