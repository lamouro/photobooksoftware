import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Editor, Id } from '@photobook/core'
import type { SourceState } from '../../shared/photos.ts'

export type Sources = {
  missing: Set<Id>
  unchecked: Set<Id>
  changed: Set<Id>
  find: () => Promise<{ found: number; wanted: number } | null>
  update: (photoId: Id) => Promise<boolean>
  keep: (photoId: Id) => void
}

const settled = 500

export function useSources(editor: Editor, sessionId: Id, photoCount: number): Sources {
  const [state, setState] = useState<SourceState>({
    missing: [],
    changed: [],
    unchecked: [],
  })

  const check = useCallback(async () => {
    await editor.flush()
    const next = await window.photos.check(sessionId)
    setState(next)
    return next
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
  const unchecked = useMemo(() => new Set(state.unchecked), [state])
  const changed = useMemo(() => new Set(state.changed), [state])

  return {
    missing,
    unchecked,
    changed,
    find: async () => {
      const wanted = [...missing, ...unchecked]
      const changes = await window.photos.find(sessionId)
      if (!changes) return null
      editor.changePhotosQuietly(changes)
      const left = await check()
      const lost = new Set([...left.missing, ...left.unchecked])
      return { found: wanted.filter((id) => !lost.has(id)).length, wanted: wanted.length }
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
