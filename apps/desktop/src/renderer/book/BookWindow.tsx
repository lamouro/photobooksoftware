import { type DragEvent, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createEditor } from '@photobook/core'
import type { OpenedBook } from '../../shared/books.ts'
import { Editor } from '../editor/Editor.tsx'
import { hasFiles } from '../library/dragging.ts'
import { Library } from '../library/Library.tsx'
import { useSettings } from '../settings.ts'
import { text } from '../text.ts'
import { BookContext, type BookParts } from './BookContext.ts'
import './BookWindow.css'
import { ImportBar } from './ImportBar.tsx'
import { Notices } from './Notices.tsx'
import { useCover } from './useCover.ts'
import { useImport } from './useImport.ts'
import { useSources } from './useSources.ts'

export function BookWindow({ opened }: { opened: OpenedBook }) {
  const { sessionId } = opened
  const [editor] = useState(() =>
    createEditor(opened.book, (change) => window.books.save(sessionId, change)),
  )
  const [readOnly, setReadOnly] = useState(opened.viewing !== null)
  const [dropping, setDropping] = useState(false)
  const { history, status } = useSyncExternalStore(editor.subscribe, editor.state)
  const settings = useSettings()
  const importer = useImport(editor, sessionId)
  const sources = useSources(editor, sessionId, Object.keys(history.book.photos).length)
  useCover(editor, sessionId)

  const { title } = history.book
  useEffect(() => {
    document.title = readOnly ? title : `${title} – ${text.savedStatus[status]}`
  }, [title, status, readOnly])
  useEffect(() => window.books.onClosing(() => editor.flush()), [editor])

  const parts = useMemo<BookParts>(
    () => ({ sessionId, readOnly, importer, sources }),
    [sessionId, readOnly, importer, sources],
  )

  function dragOver(event: DragEvent): void {
    if (!hasFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = readOnly ? 'none' : 'copy'
    setDropping(!readOnly)
  }

  return (
    <BookContext value={parts}>
      <div
        className={dropping ? 'book-window book-dropping' : 'book-window'}
        onDragOver={dragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
        }}
        onDropCapture={() => setDropping(false)}
        onDrop={(event) => {
          if (!hasFiles(event) || readOnly) return
          event.preventDefault()
          void importer.drop(event.dataTransfer.files)
        }}
      >
        <div className="book-editor">
          <Editor
            editor={editor}
            sessionId={sessionId}
            settings={settings}
            readOnly={readOnly}
            renderLibrary={({ place, showPage }) => (
              <Library editor={editor} onPlace={place} onShowPage={showPage} />
            )}
            onFiles={importer.drop}
            onHome={() => void window.books.showHome()}
          />
        </div>
        {dropping && <p className="book-drop">{text.dropPhotos}</p>}
        <ImportBar importer={importer} />
        <Notices
          opened={opened}
          editor={editor}
          readOnly={readOnly}
          onSavedElsewhere={() => setReadOnly(false)}
        />
      </div>
    </BookContext>
  )
}
