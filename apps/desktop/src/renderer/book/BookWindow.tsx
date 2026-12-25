import { type DragEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createEditor, type Editor as BookEditor, type Id } from '@photobook/core'
import type { OpenedBook } from '../../shared/books.ts'
import { useDrafter } from '../editor/design/Drafter.tsx'
import { Editor } from '../editor/Editor.tsx'
import { hasFiles } from '../library/dragging.ts'
import { Library } from '../library/Library.tsx'
import { useSettings } from '../settings.ts'
import { text } from '../text.ts'
import { BookContext, type BookParts, useBook } from './BookContext.ts'
import './BookWindow.css'
import { ImportBar } from './ImportBar.tsx'
import { Notices } from './Notices.tsx'
import { useAnalysis } from './useAnalysis.ts'
import { useCover } from './useCover.ts'
import { useImport } from './useImport.ts'
import { useSources } from './useSources.ts'

function Desk({ editor }: { editor: BookEditor }) {
  const { sessionId, readOnly, importer } = useBook()
  const settings = useSettings()
  const drafter = useDrafter(editor, location.hash === '#draft')
  return (
    <>
      <Editor
        editor={editor}
        sessionId={sessionId}
        settings={settings}
        readOnly={readOnly}
        actions={drafter.button}
        renderLibrary={({ place, showPage }) => (
          <Library editor={editor} onPlace={place} onShowPage={showPage} />
        )}
        onFiles={importer.drop}
        onHome={() => void window.books.showHome()}
      />
      {drafter.screens}
    </>
  )
}

export function BookWindow({ opened }: { opened: OpenedBook }) {
  const { sessionId } = opened
  const [editor] = useState(() =>
    createEditor(opened.book, (change) => window.books.save(sessionId, change)),
  )
  const [readOnly, setReadOnly] = useState(opened.viewing !== null)
  const [dropping, setDropping] = useState(false)
  const { history, status } = useSyncExternalStore(editor.subscribe, editor.state)
  const importer = useImport(editor, sessionId)
  const sources = useSources(editor, sessionId, Object.keys(history.book.photos).length)
  const analysis = useAnalysis(editor, sessionId, readOnly || importer.progress !== null)
  const selection = useRef<ReadonlySet<Id>>(new Set())
  useCover(editor, sessionId)

  const { title } = history.book
  useEffect(() => {
    document.title = readOnly ? title : `${title} – ${text.savedStatus[status]}`
  }, [title, status, readOnly])
  useEffect(() => window.books.onClosing(() => editor.flush()), [editor])

  const parts = useMemo<BookParts>(
    () => ({ sessionId, readOnly, importer, sources, analysis, selection }),
    [sessionId, readOnly, importer, sources, analysis, selection],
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
          <Desk editor={editor} />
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
