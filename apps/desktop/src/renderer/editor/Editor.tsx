import { ChevronLeft, ChevronRight } from 'lucide-react'
import { type DragEvent, useMemo, useState, useSyncExternalStore } from 'react'
import { type Editor as Edits, type Id, newId, type Page, type PhotoFrame } from '@photobook/core'
import { AiTools } from '../ai/AiTools.tsx'
import { words } from '../ai/words.ts'
import { useBook } from '../book/BookContext.ts'
import { PagePicture } from '../book/PagePicture.tsx'
import { draggedPhotos } from '../library/dragging.ts'
import { Library } from '../library/Library.tsx'
import { text } from '../text.ts'
import { IconButton } from '../ui/IconButton.tsx'
import { Panel } from '../ui/Panel.tsx'
import { Tabs } from '../ui/Tabs.tsx'
import './Editor.css'

const frameFor = (photoId: Id, box: Pick<Page['objects'][number], 'x' | 'y'>): PhotoFrame => ({
  ...box,
  id: newId(),
  kind: 'photo',
  photoId,
  width: 240,
  height: 180,
  angle: 0,
  groupId: null,
  locked: false,
  hidden: false,
  name: null,
  crop: {
    x: 0.5,
    y: 0.5,
    zoom: 1,
    angle: 0,
    quarterTurns: 0,
    flipX: false,
    flipY: false,
    fit: 'cover',
  },
  shape: 'rectangle',
  cornerRadius: 0,
  border: null,
  shadow: null,
  look: { filter: 'none', brightness: 0, contrast: 0, warmth: 0, saturation: 0, enhance: 0 },
  background: null,
  captionId: null,
})

export function Editor({ editor }: { editor: Edits }) {
  const { sessionId, readOnly, importer } = useBook()
  const { book } = useSyncExternalStore(editor.subscribe, editor.state).history
  const [spread, setSpread] = useState(0)
  const [suggested, setSuggested] = useState<{ ids: ReadonlySet<Id>; run: number } | null>(null)
  const { pages } = book
  const last = pages.length / 2
  const shown = useMemo(
    () => (spread ? pages.slice(spread * 2 - 1, spread * 2 + 1) : pages.slice(0, 1)),
    [pages, spread],
  )
  const pageIds = useMemo(() => shown.map(({ id }) => id), [shown])

  async function drop(event: DragEvent, page: Page): Promise<void> {
    if (readOnly) return
    event.preventDefault()
    event.stopPropagation()
    const dragged = draggedPhotos(event)
    const ids = dragged.length ? dragged : await importer.drop(event.dataTransfer.files)
    if (!ids.length) return
    const objects = ids.map((id, index) => frameFor(id, { x: 36 + index * 18, y: 36 + index * 18 }))
    editor.edit([{ type: 'addObjects', pageId: page.id, objects }])
  }

  return (
    <div className="editor">
      <Panel label={text.photos} resizeLabel={text.resizePhotos}>
        <Tabs
          key={suggested?.run ?? 0}
          label={text.photos}
          tabs={[
            {
              name: text.photos,
              content: (
                <Library
                  editor={editor}
                  suggested={suggested?.ids ?? null}
                  onShowPage={(id) =>
                    setSpread(Math.ceil(pages.findIndex((page) => page.id === id) / 2))
                  }
                />
              ),
            },
            {
              name: words.title,
              content: (
                <AiTools
                  book={book}
                  sessionId={sessionId}
                  pageIds={pageIds}
                  selection={null}
                  readOnly={readOnly}
                  onEdit={(commands, name) => editor.edit(commands, { name })}
                  onShowPhotos={(ids) =>
                    setSuggested((old) => ({ ids: new Set(ids), run: (old?.run ?? 0) + 1 }))
                  }
                />
              ),
            },
          ]}
        />
      </Panel>
      <main className="editor-canvas">
        <IconButton
          icon={ChevronLeft}
          label={text.previousSpread}
          disabled={spread === 0}
          onClick={() => setSpread(spread - 1)}
        />
        {shown.map((page) => (
          <div
            key={page.id}
            className="editor-page"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => void drop(event, page)}
          >
            <PagePicture
              book={book}
              page={page}
              sessionId={sessionId}
              label={text.onPage(pages.indexOf(page) + 1)}
            />
          </div>
        ))}
        <IconButton
          icon={ChevronRight}
          label={text.nextSpread}
          disabled={spread >= last}
          onClick={() => setSpread(spread + 1)}
        />
      </main>
    </div>
  )
}
