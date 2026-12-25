import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'
import type { Editor, Id } from '@photobook/core'
import { Eye, FileText, ListChecks, Share } from 'lucide-react'
import type { NotOpened, OpenedBook, OpenReply } from '../../shared/books.ts'
import { Backups } from '../Backups.tsx'
import type { CheckState } from '../check/useCheck.ts'
import { ExportWindow } from '../export/ExportWindow.tsx'
import { PrintAtHome } from '../export/PrintAtHome.tsx'
import { SendToPrinter } from '../export/SendToPrinter.tsx'
import { CheckPdf } from '../pdf/CheckPdf.tsx'
import { HelpMenu } from '../help/HelpMenu.tsx'
import { Preview } from '../preview/Preview.tsx'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import { Menu } from '../ui/Menu.tsx'
import { useBook } from './BookContext.ts'
import { ImportText, readChoice, type TextChoice } from './ImportText.tsx'
import { Compact, type Compacted } from './Compact.tsx'

export type Screen =
  'pdf' | 'check' | 'preview' | 'export' | 'copy' | 'printer' | 'home' | 'backups' | 'compact'

type Props = {
  editor: Editor
  pageId: Id | undefined
  check: CheckState
  screen: Screen | null
  onScreen: (screen: Screen | null) => void
  onCompacted: (opened: OpenedBook, result: Compacted) => void
  onShowPage: (pageId: Id) => void
  textChoice: TextChoice | null
  onText: (choice: TextChoice | null) => void
}

export function BookTools(props: Props) {
  const { editor, pageId, check, screen, onScreen, onCompacted, onShowPage, textChoice, onText } =
    props
  const { sessionId, readOnly, importer, sources } = useBook()
  const { book } = useSyncExternalStore(editor.subscribe, editor.state).history
  const [files, setFiles] = useState<string[]>([])
  const [problem, setProblem] = useState<NotOpened | null>(null)
  const close = useCallback(() => onScreen(null), [onScreen])
  const shared = { book, sessionId, beforeExport: editor.flush, onClose: close }

  const showBook = useCallback(async (reply: OpenReply | null) => {
    if (reply?.opened || reply?.reason === 'alreadyOpen') await window.books.show(reply.sessionId)
    else setProblem(reply)
  }, [])

  const press = useEffectEvent((event: KeyboardEvent) => {
    if (document.querySelector('dialog[open]') || event.altKey || event.shiftKey) return
    const isCtrl = event.ctrlKey || event.metaKey
    const keys: Record<string, () => void> = isCtrl
      ? {
          e: () => onScreen('export'),
          n: () => void window.books.showHome('new-book'),
          o: () => void window.books.choose().then(showBook),
        }
      : { F5: () => onScreen('preview') }
    const work = keys[isCtrl ? event.key.toLowerCase() : event.key]
    if (!work) return
    event.preventDefault()
    work()
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => press(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openBackups = useCallback(
    () => Promise.resolve<OpenReply>({ opened: false, reason: 'alreadyOpen', sessionId }),
    [sessionId],
  )
  return (
    <>
      <IconButton icon={Eye} label={text.preview} onClick={() => onScreen('preview')} />
      <IconButton
        icon={ListChecks}
        label={text.check}
        aria-pressed={screen === 'check'}
        onClick={() => onScreen(screen === 'check' ? null : 'check')}
      />
      <Menu
        icon={FileText}
        label={text.file}
        items={[
          {
            name: text.importTextNow,
            disabled: readOnly || Boolean(book.wall),
            onChoose: () =>
              void window.texts
                .choose(sessionId)
                .then((chosen) => onText(chosen && readChoice(chosen))),
          },
          {
            name: text.sendToPrinter,
            disabled: readOnly || Boolean(book.wall),
            onChoose: () => onScreen('printer'),
          },
          { name: text.printAtHome, onChoose: () => onScreen('home') },
          { name: text.completeCopy, onChoose: () => onScreen('copy') },
          { name: text.checkPdf, disabled: Boolean(book.wall), onChoose: () => onScreen('pdf') },
          { name: text.restoreBackup, onChoose: () => onScreen('backups') },
          {
            name: text.compactBook,
            disabled: readOnly || importer.progress !== null,
            onChoose: () => onScreen('compact'),
          },
        ]}
      />
      <HelpMenu readOnly={readOnly} />
      <Button kind="primary" title={text.exportKey} onClick={() => onScreen('export')}>
        <Share aria-hidden className="icon" />
        {text.export}
      </Button>
      {screen === 'preview' && (
        <Preview book={book} sessionId={sessionId} startPageId={pageId ?? null} onClose={close} />
      )}
      {(screen === 'export' || screen === 'copy') && (
        <ExportWindow
          {...shared}
          check={check}
          first={screen === 'copy' ? 'copy' : book.wall ? 'wall' : 'print'}
          onShowCheck={() => onScreen('check')}
          onFindPhotos={readOnly ? undefined : () => void sources.find()}
          onNext={(made) => {
            setFiles(made)
            onScreen(readOnly ? null : 'printer')
          }}
        />
      )}
      {screen === 'printer' && (
        <SendToPrinter
          book={book}
          sessionId={sessionId}
          files={files}
          onOrders={(orders) => editor.edit([{ type: 'changeBook', values: { orders } }])}
          onExport={() => onScreen('export')}
          onClose={close}
        />
      )}
      {screen === 'pdf' && <CheckPdf editor={editor} onClose={close} />}
      {screen === 'home' && <PrintAtHome {...shared} />}
      {screen === 'backups' && (
        <Backups title={book.title} open={openBackups} onClose={close} onOpen={showBook} />
      )}
      {screen === 'compact' && (
        <Compact editor={editor} sessionId={sessionId} onDone={onCompacted} onClose={close} />
      )}
      {textChoice && (
        <ImportText
          choice={textChoice}
          editor={editor}
          pageId={pageId}
          onShowPage={onShowPage}
          onClose={() => onText(null)}
        />
      )}
      {problem && (
        <Dialog
          title={text.bookNotOpened}
          message={text.whyNotOpened(problem)}
          onClose={() => setProblem(null)}
          actions={
            <Button kind="primary" onClick={() => setProblem(null)}>
              {text.close}
            </Button>
          }
        />
      )}
    </>
  )
}
