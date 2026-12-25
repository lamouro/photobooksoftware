import { applyCommands, difference, type Editor } from '@photobook/core'
import { type DraftChoices, type LeftOut, themes, usualChoices } from '@photobook/layouts'
import { WandSparkles } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { useBook } from '../../book/BookContext.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Message } from '../../ui/Messages.tsx'
import { DraftDialog, type Place } from './DraftDialog.tsx'
import { draftWith, hasPages } from './drafting.ts'
import { text } from './draft-text.ts'
import { lastThemeId, rememberTheme, savedThemes } from './saved.ts'

type Done = {
  choices: DraftChoices
  from: number
  photos: number
  pages: number
  blankPages: number
  leftOut: LeftOut[]
}

const usualTheme = () => {
  const id = lastThemeId()
  return [...themes, ...savedThemes.all()].find((theme) => theme.id === id) ?? themes[0] ?? null
}

export function useDrafter(editor: Editor, isStarting: boolean) {
  const { history } = useSyncExternalStore(editor.subscribe, editor.state)
  const { book, position } = history
  const { sessionId, readOnly, selection } = useBook()
  const [isOpen, setOpen] = useState(isStarting && !readOnly)
  const [choices, setChoices] = useState<DraftChoices>(() => ({
    ...usualChoices,
    into: 'replace',
    theme: book.theme ?? usualTheme(),
  }))
  const [place, setPlace] = useState<Place>('book')
  const [isDrafting, setDrafting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [isListing, setListing] = useState(false)

  function open() {
    const chosen = [...selection.current].filter((id) => book.photos[id])
    setChoices((old) => ({
      ...old,
      into: 'replace',
      theme: book.theme ?? old.theme,
      photoIds: chosen.length ? chosen : null,
      seed: 1,
    }))
    setPlace('book')
    setProblem(null)
    setOpen(true)
  }

  async function draftHere(wanted: DraftChoices, from: number) {
    editor.jump(from)
    const base = editor.state().history.book
    const { commands, photos, pages, blankPages, leftOut } = await draftWith(base, wanted)
    if (editor.state().history.book.pages !== base.pages) return
    if (editor.edit(commands, { name: text.step })) {
      setDone({ choices: wanted, from, photos, pages, blankPages, leftOut })
    }
  }

  async function draftElsewhere() {
    const unlocked = {
      ...book,
      pages: book.pages.map((page) => ({ ...page, locked: false })),
      cover: { ...book.cover, objects: [], layoutId: null, locked: false },
    }
    const { commands } = await draftWith(unlocked, { ...choices, into: 'replace' })
    const change = difference(book, applyCommands(unlocked, commands))
    await editor.flush()
    const reply = await window.books.copyWith(sessionId, change, text.draftOf(book.title))
    if (reply.opened) await window.books.show(reply.sessionId)
    return reply.opened
  }

  async function start() {
    setDrafting(true)
    setProblem(null)
    await new Promise((painted) => setTimeout(painted, 50))
    try {
      if (choices.theme) rememberTheme(choices.theme.id)
      if (hasPages(book) && place === 'book') {
        if (await draftElsewhere()) setOpen(false)
        else setProblem(text.failed)
        return
      }
      await draftHere(choices, position)
      setOpen(false)
    } catch {
      setProblem(text.failed)
    } finally {
      setDrafting(false)
    }
  }

  const isFresh = done !== null && position === done.from + 1
  const again = (seed: number) => {
    if (done) void draftHere({ ...done.choices, seed }, done.from)
  }

  return {
    button: (
      <Button disabled={readOnly || Boolean(book.wall)} onClick={open}>
        <WandSparkles aria-hidden className="icon" />
        {text.button}
      </Button>
    ),
    screens: (
      <>
        {isOpen && (
          <DraftDialog
            book={book}
            choices={choices}
            place={place}
            problem={problem}
            isDrafting={isDrafting}
            onChange={(values) => setChoices((old) => ({ ...old, ...values }))}
            onPlace={(next) => {
              setPlace(next)
              setChoices((old) => ({ ...old, into: next === 'end' ? 'end' : 'replace' }))
            }}
            onStart={() => void start()}
            onClose={() => setOpen(false)}
          />
        )}
        {isFresh && (
          <Message
            key={done.choices.seed}
            kind="good"
            onClose={() => setDone(null)}
            message={`${text.drafted(done.photos, done.pages)}${done.blankPages ? text.blank(done.blankPages) : ''}${done.leftOut.length ? ` ${text.leftOut(done.leftOut.length)}.` : ''}`}
          >
            {done.leftOut.length > 0 && (
              <Button onClick={() => setListing(true)}>{text.seeWhich}</Button>
            )}
            <span>{text.version(done.choices.seed)}</span>
            {done.choices.seed > 1 && (
              <Button onClick={() => again(done.choices.seed - 1)}>{text.previous}</Button>
            )}
            <Button onClick={() => again(done.choices.seed + 1)}>{text.another}</Button>
          </Message>
        )}
        {isListing && done && (
          <Dialog
            title={text.leftOutTitle}
            onClose={() => setListing(false)}
            actions={
              <Button kind="primary" onClick={() => setListing(false)}>
                {text.close}
              </Button>
            }
          >
            <ul className="book-files">
              {done.leftOut.map(({ photoId, reason }) => (
                <li key={photoId}>
                  {book.photos[photoId]?.name}
                  <span>{text.reasons[reason]}</span>
                </li>
              ))}
            </ul>
          </Dialog>
        )}
      </>
    ),
  }
}
