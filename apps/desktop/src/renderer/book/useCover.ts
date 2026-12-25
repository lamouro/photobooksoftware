import { useEffect, useSyncExternalStore } from 'react'
import type { Editor, Id } from '@photobook/core'

const height = 480
const quiet = 1000

export function useCover(editor: Editor, sessionId: Id): void {
  const { history } = useSyncExternalStore(editor.subscribe, editor.state)
  const { cover, stories, spec } = history.book
  useEffect(() => {
    const timer = setTimeout(() => {
      void (async () => {
        const book = { ...editor.state().history.book, cover, stories, spec }
        const isBlank = !cover.background && !cover.objects.length
        if (isBlank) return window.books.putCover(sessionId, null)
        const { pagePicture } = await import('./drawing.ts')
        const picture = await pagePicture(book, cover, sessionId, height)
        const file = await picture.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
        return window.books.putCover(sessionId, new Uint8Array(await file.arrayBuffer()))
      })()
    }, quiet)
    return () => clearTimeout(timer)
  }, [editor, sessionId, cover, stories, spec])
}
