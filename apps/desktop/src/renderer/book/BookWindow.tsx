import {
  type ComponentProps,
  type DragEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createEditor, type Editor as BookEditor, type Id } from '@photobook/core'
import { acceptWarning } from '@photobook/render/check'
import type { OpenedBook } from '../../shared/books.ts'
import { AiTools } from '../ai/AiTools.tsx'
import { words } from '../ai/words.ts'
import { CheckPanel } from '../check/CheckPanel.tsx'
import { useCheck } from '../check/useCheck.ts'
import { useDrafter } from '../editor/design/Drafter.tsx'
import { Editor } from '../editor/Editor.tsx'
import { useTextSelection } from '../editor/text/selection.ts'
import { isHeld } from '../export/hold.ts'
import { GoogleBar } from '../google/GoogleBar.tsx'
import { useGoogle } from '../google/useGoogle.ts'
import { hasFiles } from '../library/dragging.ts'
import { Library } from '../library/Library.tsx'
import { useSettings } from '../settings.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Message } from '../ui/Messages.tsx'
import { BookContext, type BookParts, useBook } from './BookContext.ts'
import { BookTools, type Screen } from './BookTools.tsx'
import './BookWindow.css'
import type { Compacted } from './Compact.tsx'
import { ImportBar } from './ImportBar.tsx'
import { isTextFile, readChoice, type TextChoice } from './ImportText.tsx'
import { inStep } from './in-step.ts'
import { Notices } from './Notices.tsx'
import { hasEmptyPages, isUnstarted, StartCard } from './StartCard.tsx'
import { useAnalysis } from './useAnalysis.ts'
import { useCover } from './useCover.ts'
import { useImport } from './useImport.ts'
import { useSources } from './useSources.ts'

type Shown = { opened: OpenedBook; compacted: Compacted | null }
type OnCompacted = (opened: OpenedBook, result: Compacted) => void
type Props = Shown & { onCompacted: OnCompacted }

const mostToPlace = 6

const WritingHelp = (props: Omit<ComponentProps<typeof AiTools>, 'selection'>) => (
  <AiTools {...props} selection={useTextSelection()} />
)

type DeskProps = {
  editor: BookEditor
  textChoice: TextChoice | null
  onText: (choice: TextChoice | null) => void
  onFiles: (files: FileList) => Promise<Id[]>
  onCompacted: OnCompacted
}

function Desk({ editor, textChoice, onText, onFiles, onCompacted }: DeskProps) {
  const { sessionId, readOnly, sources, importer } = useBook()
  const { book } = useSyncExternalStore(editor.subscribe, editor.state).history
  const settings = useSettings()
  const [screen, setScreen] = useState<Screen | null>(null)
  const [suggested, setSuggested] = useState<{ ids: ReadonlySet<Id>; run: number } | null>(null)
  const check = useCheck(book, sessionId, screen === 'check' || screen === 'export')
  const drafter = useDrafter(editor, location.hash === '#draft')
  const [offer, setOffer] = useState<'waiting' | 'shown' | 'over'>('waiting')
  const isEmpty = hasEmptyPages(book)
  const canSort = isEmpty && !readOnly && !book.wall
  if (offer === 'waiting' && canSort && importer.summary?.added) setOffer('shown')
  if (offer === 'shown' && !canSort) setOffer('over')

  async function placeable(files: FileList): Promise<Id[]> {
    const photoIds = await onFiles(files)
    const now = editor.state().history.book
    if (photoIds.length <= mostToPlace || !hasEmptyPages(now) || now.wall) return photoIds
    setOffer('shown')
    return []
  }

  return (
    <>
      <Editor
        editor={editor}
        sessionId={sessionId}
        settings={settings}
        readOnly={readOnly}
        renderLibrary={({ place, showPage }) => (
          <Library
            editor={editor}
            suggested={suggested?.ids ?? null}
            onPlace={place}
            onShowPage={showPage}
          />
        )}
        tabsKey={suggested?.run ?? 0}
        renderTabs={({ pageIds }) => [
          {
            name: words.title,
            content: (
              <WritingHelp
                book={book}
                sessionId={sessionId}
                pageIds={pageIds}
                readOnly={readOnly}
                onEdit={(commands, name) => editor.edit(commands, { name })}
                onShowPhotos={(ids) =>
                  setSuggested((old) => ({ ids: new Set(ids), run: (old?.run ?? 0) + 1 }))
                }
              />
            ),
          },
        ]}
        start={isUnstarted(book) && !readOnly && <StartCard />}
        renderActions={({ pageIds, showPage, history }) => (
          <>
            {drafter.button(pageIds)}
            <BookTools
              editor={editor}
              pageId={pageIds[0]}
              check={check}
              screen={screen}
              onScreen={setScreen}
              onCompacted={onCompacted}
              onShowPage={showPage}
              history={history}
              textChoice={textChoice}
              onText={onText}
            />
          </>
        )}
        renderSide={({ showPage, enterSize }) =>
          screen === 'check' && (
            <CheckPanel
              {...check}
              readOnly={readOnly}
              onShow={({ pageId, objectId }) => pageId && showPage(pageId, objectId)}
              onFix={({ name, commands }) => editor.edit(commands, { name })}
              onAccept={(warning) => editor.edit([acceptWarning(book, warning)])}
              onHelp={(help) => (help === 'enterSize' ? enterSize() : void sources.find())}
              onClose={() => setScreen(null)}
            />
          )
        }
        onFiles={placeable}
        onHome={() => void window.books.showHome()}
      />
      {offer === 'shown' && (
        <Banner kind="info" message={text.sortOffer}>
          {drafter.button([], text.sortNow)}
          <Button onClick={() => setOffer('over')}>{text.notNow}</Button>
        </Banner>
      )}
      {drafter.screens}
    </>
  )
}

export function BookWindow({ opened }: { opened: OpenedBook }) {
  const [shown, setShown] = useState<Shown & { run: number }>({ opened, compacted: null, run: 0 })
  return (
    <OpenBook
      key={shown.run}
      {...shown}
      onCompacted={(fresh, compacted) =>
        setShown({
          opened: { ...fresh, crashedAt: null, recovered: null },
          compacted,
          run: shown.run + 1,
        })
      }
    />
  )
}

function OpenBook({ opened, compacted, onCompacted }: Props) {
  const { sessionId } = opened
  const [editor] = useState(() =>
    inStep(createEditor(opened.book, (change) => window.books.save(sessionId, change))),
  )
  const [readOnly, setReadOnly] = useState(opened.viewing !== null)
  const [dropping, setDropping] = useState(false)
  const [textChoice, setTextChoice] = useState<TextChoice | null>(null)
  const { history, status } = useSyncExternalStore(editor.subscribe, editor.state)
  const importer = useImport(editor, sessionId)
  const google = useGoogle(importer, sessionId)
  const sources = useSources(editor, sessionId, Object.keys(history.book.photos).length)
  const analysis = useAnalysis(editor, sessionId, readOnly || importer.progress !== null)
  const selection = useRef<ReadonlySet<Id>>(new Set())
  useCover(editor, sessionId)

  const [isTold, setTold] = useState(false)
  const { title } = history.book
  useEffect(() => {
    document.title = readOnly ? title : `${title} – ${text.savedStatus[status]}`
  }, [title, status, readOnly])
  useEffect(() => window.books.onClosing(async () => !isHeld() && editor.flush()), [editor])

  const parts = useMemo<BookParts>(
    () => ({ sessionId, readOnly, importer, google, sources, analysis, selection }),
    [sessionId, readOnly, importer, google, sources, analysis, selection],
  )

  async function drop(files: FileList): Promise<Id[]> {
    const all = [...files]
    const written = editor.state().history.book.wall ? undefined : all.find(isTextFile)
    if (written) void window.texts.read(sessionId, written).then(readChoice).then(setTextChoice)
    const others = all.filter((file) => file !== written)
    return others.length ? importer.drop(others) : []
  }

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
          void drop(event.dataTransfer.files)
        }}
      >
        <div className="book-editor">
          <Desk
            editor={editor}
            textChoice={textChoice}
            onText={setTextChoice}
            onFiles={drop}
            onCompacted={onCompacted}
          />
        </div>
        {dropping && <p className="book-drop">{text.dropFiles}</p>}
        <ImportBar importer={importer} />
        <GoogleBar google={google} />
        {compacted && !isTold && (
          <Message
            kind="good"
            message={text.compacted(compacted.freed, compacted.kept)}
            onClose={() => setTold(true)}
          />
        )}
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
