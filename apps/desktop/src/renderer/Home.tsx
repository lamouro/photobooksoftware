import { CircleHelp, Ellipsis, Settings } from 'lucide-react'
import { type RefObject, useEffect, useRef, useState, useCallback } from 'react'
import type { OpenReply } from '../shared/books.ts'
import type { ChangedBook, RecentBook } from '../shared/home.ts'
import './Home.css'
import { Backups } from './Backups.tsx'
import { helpText } from './help/text.ts'
import { useShortcutList } from './help/useShortcutList.tsx'
import { text } from './text.ts'
import { Button } from './ui/Button.tsx'
import { Card } from './ui/Card.tsx'
import { Dialog } from './ui/Dialog.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { Field } from './ui/Field.tsx'
import { Menu } from './ui/Menu.tsx'

type Props = {
  version: string
  books: RecentBook[]
  onOpen: (reply: OpenReply | null) => Promise<void>
}
type Asking = { about: 'rename' | 'remove' | 'backups'; book: RecentBook }

const startBook = () => {
  location.hash = 'new-book'
}

function Cover({ book: { cover, title, size } }: { book: RecentBook }) {
  return cover ? (
    <img src={cover} alt="" className="home-cover" />
  ) : (
    <span className={`home-cover home-cover-blank home-cover-${size}`}>{title}</span>
  )
}

function BookCard({
  book,
  onOpen,
  onAsk,
  onChanged,
}: Pick<Props, 'onOpen'> & {
  book: RecentBook
  onAsk: (about: Asking['about']) => void
  onChanged: (result: ChangedBook) => void
}) {
  const menu: RefObject<HTMLButtonElement | null> = useRef(null)
  const { id, title, size, pages, openedAt, missing } = book
  const open = async () => onOpen(await window.home.open(id))
  const find = async () => onOpen(await window.home.find(id))
  const duplicate = async () => onChanged(await window.home.duplicate(id))
  return (
    <Card
      picture={<Cover book={book} />}
      title={title}
      dimmed={missing}
      details={[
        `${text.sizes[size]}, ${text.pages(pages)}`,
        missing ? text.movedOrDeleted : text.opened(openedAt),
      ]}
      menu={
        <Menu
          icon={Ellipsis}
          label={text.moreFor(title)}
          button={menu}
          items={[
            { name: text.open, disabled: missing, onChoose: () => void open() },
            { name: text.rename, disabled: missing, onChoose: () => onAsk('rename') },
            { name: text.duplicate, disabled: missing, onChoose: () => void duplicate() },
            {
              name: text.showInFolder,
              disabled: missing,
              onChoose: () => void window.home.showInFolder(id),
            },
            { name: text.restoreBackup, disabled: missing, onChoose: () => onAsk('backups') },
            { name: text.removeFromList, onChoose: () => onAsk('remove') },
          ]}
        />
      }
      onClick={() => void (missing ? find() : open())}
      onContextMenu={(event) => {
        event.preventDefault()
        menu.current?.click()
      }}
    >
      {missing && (
        <Button kind="quiet" onClick={() => void find()}>
          {text.find}
        </Button>
      )}
    </Card>
  )
}

export function Home({ version, books, onOpen }: Props) {
  const [asking, setAsking] = useState<Asking | null>(null)
  const [title, setTitle] = useState('')
  const [problem, setProblem] = useState<Exclude<ChangedBook, 'done'> | null>(null)
  const shortcutList = useShortcutList()
  const stopAsking = () => setAsking(null)
  const report = (result: ChangedBook) => setProblem(result === 'done' ? null : result)

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!event.ctrlKey || document.querySelector('dialog[open]')) return
      if (event.key === 'n') startBook()
      if (event.key === 'o') void window.books.choose().then(onOpen)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [onOpen])

  const askedId = asking?.book.id ?? ''
  const openAsked = useCallback(() => window.home.open(askedId), [askedId])

  async function rename(id: string): Promise<void> {
    stopAsking()
    report(await window.home.rename(id, title.trim()))
  }

  return (
    <>
      <header className="home-actions">
        <Button kind={books.length ? 'primary' : 'plain'} onClick={startBook}>
          {text.newBook}
        </Button>
        <Button onClick={() => void window.books.choose().then(onOpen)}>{text.openBook}</Button>
        <a
          href="#help"
          className="home-link"
          onClick={(event) => {
            event.preventDefault()
            void window.home.showHelp(null)
          }}
        >
          <CircleHelp aria-hidden className="icon" />
          {helpText.title}
        </a>
        <a href="#settings" className="home-link">
          <Settings aria-hidden className="icon" />
          {text.settings}
        </a>
      </header>
      {books.length ? (
        <main className="home-books">
          <h1>{text.recentBooks}</h1>
          <div className="home-grid">
            {books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                onOpen={onOpen}
                onChanged={report}
                onAsk={(about) => {
                  setTitle(book.title)
                  setAsking({ about, book })
                }}
              />
            ))}
          </div>
        </main>
      ) : (
        <main className="home-main">
          <EmptyState title={text.makeFirstBook} message={text.firstBook}>
            <Button onClick={() => void window.home.sample().then(onOpen)}>{text.trySample}</Button>
            <Button kind="primary" onClick={startBook}>
              {text.newBook}
            </Button>
          </EmptyState>
        </main>
      )}
      <footer className="home-footer">{text.version(version)}</footer>
      {shortcutList.dialog}
      {asking?.about === 'rename' && (
        <Dialog
          title={text.renameTitle}
          onClose={stopAsking}
          actions={
            <>
              <Button onClick={stopAsking}>{text.cancel}</Button>
              <Button
                kind="primary"
                disabled={!title.trim()}
                onClick={() => void rename(asking.book.id)}
              >
                {text.rename}
              </Button>
            </>
          }
        >
          <Field
            label={text.bookTitle}
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && title.trim()) void rename(asking.book.id)
            }}
          />
        </Dialog>
      )}
      {asking?.about === 'remove' && (
        <Dialog
          title={text.removeTitle(asking.book.title)}
          message={text.removeMessage}
          onClose={stopAsking}
          actions={
            <>
              <Button onClick={stopAsking}>{text.keep}</Button>
              <Button
                kind="primary"
                onClick={() => {
                  stopAsking()
                  void window.home.remove(asking.book.id)
                }}
              >
                {text.removeFromList}
              </Button>
            </>
          }
        />
      )}
      {asking?.about === 'backups' && (
        <Backups title={asking.book.title} open={openAsked} onClose={stopAsking} onOpen={onOpen} />
      )}
      {problem && (
        <Dialog
          title={text.bookNotChanged(problem)}
          message={text.whyNotChanged(problem)}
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
