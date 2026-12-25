import { createEditor, type Editor as BookEditor, type Id } from '@photobook/core'
import Konva from 'konva'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { OpenReply } from '../../src/shared/books.ts'
import '../../src/renderer/base.css'
import { Editor } from '../../src/renderer/editor/Editor.tsx'
import type { EditorSettings } from '../../src/renderer/editor/settings.ts'
import { dragPhotos } from '../../src/renderer/library/dragging.ts'
import { NewBook } from '../../src/renderer/setup/NewBook.tsx'
import '../../src/renderer/tokens.css'
import { defaultSettings } from '../../src/shared/settings.ts'

const root = createRoot(document.getElementById('root')!)
let editor: BookEditor | undefined
let openSession: Id | undefined

function show(reply: OpenReply | null, settings: Partial<EditorSettings> = {}) {
  if (!reply?.opened) throw new Error('The book did not open')
  const { book, sessionId } = reply
  const opened = createEditor(book, (change) => window.books.save(sessionId, change))
  editor = opened
  openSession = sessionId
  root.render(
    <StrictMode>
      <Editor
        key={sessionId}
        editor={opened}
        sessionId={sessionId}
        settings={{ ...defaultSettings, ...settings }}
        onFiles={() => Promise.resolve([])}
        renderLibrary={({ place }) => (
          <div>
            {Object.values(book.photos).map(({ id, name }) => (
              <button
                key={id}
                type="button"
                draggable
                onDragStart={(event) => dragPhotos(event, [id])}
                onClick={() => place([id])}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      />
    </StrictMode>,
  )
}

const harness = {
  open: async (settings?: Partial<EditorSettings>) => show(await window.books.choose(), settings),
  newBook: () => {
    root.render(
      <NewBook
        units="in"
        onBack={() => root.render(<p>Home</p>)}
        onCreated={(reply, start) => {
          document.title = start
          show(reply)
        }}
      />,
    )
  },
  book: () => editor!.state().history.book,
  steps: () => {
    const { steps, position } = editor!.state().history
    return { names: steps.map(({ name }) => name), position }
  },
  undo: () => editor!.undo(),
  view: () => {
    const { x, y, scale } = pagesTransform()
    return { x, y, scale }
  },
  lines: (name: string) =>
    Konva.stages
      .at(-1)!
      .find<Konva.Line>(`.${name}`)
      .map((line) => ({
        points: line.points?.() ?? [],
        box: [line.x(), line.y(), line.width(), line.height()],
      })),
  sessionId: () => openSession,
}

function pagesTransform(): { x: number; y: number; scale: number } {
  return Konva.stages.at(-1)!.findOne('.pages')!.getAttr('view') as {
    x: number
    y: number
    scale: number
  }
}

export type Harness = typeof harness
Object.assign(globalThis, { harness })
