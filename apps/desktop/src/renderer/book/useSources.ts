import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Editor, Id } from '@photobook/core'
import type { SourceState } from '../../shared/photos.ts'

export type Sources = {
  missing: Set<Id>
  changed: Set<Id>
  find: () => Promise<{ found: number; wanted: number } | null>
  update: (photoId: Id) => Promise<boolean>
  keep: (photoId: Id) => void
}

const settled = 500

export function useSources(editor: Editor, sessionId: Id, photoCount: number): Sources {
  const [state, setState] = useState<SourceState>({ missing: [], changed: [] })

  const check = useCallback(async () => {
    await editor.flush()
    setState(await window.photos.check(sessionId))
  }, [editor, sessionId])

  useEffect(() => {
    if (!photoCount) return () => {}
    const look = () => void check()
    const timer = setTimeout(look, settled)
    window.addEventListener('focus', look)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', look)
    }
  }, [check, photoCount])

  const missing = useMemo(() => new Set(state.missing), [state])
  const changed = useMemo(() => new Set(state.changed), [state])

  return {
    missing,
    changed,
    find: async () => {
      const wanted = missing.size
      const changes = await window.photos.find(sessionId)
      if (!changes) return null
      editor.changePhotosQuietly(changes)
      await check()
      return { found: Object.keys(changes).length, wanted }
    },
    update: async (photoId) => {
      const changes = await window.photos.update(sessionId, photoId)
      const photo = editor.state().history.book.photos[photoId]
      if (!changes || !photo) return false
      editor.edit([{ type: 'putPhotos', photos: [{ ...photo, ...changes }] }])
      await check()
      return true
    },
    keep: (photoId) => {
      editor.changePhotosQuietly({ [photoId]: { sourcePath: null } })
      void check()
    },
  }
}
