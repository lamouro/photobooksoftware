import { useEffect, useEffectEvent, useState } from 'react'
import type { Book, Id } from '@photobook/core'
import type { Backup, NotOpened, OpenReply } from '../shared/books.ts'
import { PagePicture } from './book/PagePicture.tsx'
import { text } from './text.ts'
import { Banner } from './ui/Banner.tsx'
import { Button } from './ui/Button.tsx'
import { Dialog } from './ui/Dialog.tsx'
import { Progress } from './ui/Progress.tsx'
import './Backups.css'

type Props = {
  title: string
  open: () => Promise<OpenReply>
  onClose: () => void
  onOpen: (reply: OpenReply | null) => Promise<void>
}
type Found = { sessionId: Id; backups: (Backup & { book: Book | null })[] }

export function Backups({ title, open, onClose, onOpen }: Props) {
  const [found, setFound] = useState<Found | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [problem, setProblem] = useState<NotOpened | null>(null)

  const refuse = useEffectEvent((reply: OpenReply) => {
    onClose()
    return onOpen(reply)
  })

  useEffect(() => {
    let isGone = false
    let close = () => {}
    async function load() {
      const reply = await open()
      if (!reply.opened && reply.reason !== 'alreadyOpen') {
        await refuse(reply)
        return
      }
      const { sessionId } = reply
      if (reply.opened) close = () => void window.books.close(sessionId)
      const backups = isGone ? [] : await window.books.backups(sessionId)
      const books = await Promise.all(
        backups.map(async (backup) => ({
          ...backup,
          book: await window.books.backup(sessionId, backup.takenAt),
        })),
      )
      if (isGone) return
      setFound({ sessionId, backups: books })
      setChosen(books[0]?.takenAt ?? null)
    }
    const loading = load()
    return () => {
      isGone = true
      void loading.then(() => close())
    }
  }, [open])

  async function restore(): Promise<void> {
    if (!found || chosen === null) return
    const reply = await window.books.restore(found.sessionId, chosen)
    if (!reply.opened) {
      setProblem(reply)
      return
    }
    onClose()
    await onOpen(reply)
  }

  return (
    <Dialog
      wide
      title={text.backupsTitle(title)}
      message={found?.backups.length === 0 ? text.noBackups : text.backupsMessage}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          <Button kind="primary" disabled={chosen === null} onClick={() => void restore()}>
            {text.restore}
          </Button>
        </>
      }
    >
      {problem && <Banner kind="bad" message={text.whyNotRestored(problem)} />}
      {found ? (
        <div className="backups">
          {found.backups.map(({ takenAt, pages, book }) => (
            <label key={takenAt} className="backup">
              <input
                type="radio"
                name="backup"
                checked={takenAt === chosen}
                onChange={() => {
                  setChosen(takenAt)
                  setProblem(null)
                }}
              />
              {book?.pages[0] && (
                <PagePicture
                  book={book}
                  page={book.pages[0]}
                  sessionId={found.sessionId}
                  label={text.firstPage}
                />
              )}
              <span>{text.backupTime(takenAt)}</span>
              <span className="backup-pages">{text.pages(pages)}</span>
            </label>
          ))}
        </div>
      ) : (
        <Progress label={text.loading} done={0} total={0} />
      )}
    </Dialog>
  )
}
