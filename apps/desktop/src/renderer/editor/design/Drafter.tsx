import { applyCommands, difference, type Editor, type Id, type Step } from '@photobook/core'
import { type DraftChoices, themes, usualChoices } from '@photobook/layouts'
import { WandSparkles } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useBook } from '../../book/BookContext.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Message } from '../../ui/Messages.tsx'
import { DraftDialog, type Place } from './DraftDialog.tsx'
import { draftWith, hasPages, photosChosen, unlocked } from './drafting.ts'
import { text } from './draft-text.ts'
import { spineNote } from './desk.ts'
import {
  type DraftResult,
  forgetDraft,
  handedDraft,
  handOverDraft,
  lastThemeId,
  rememberTheme,
  savedThemes,
} from './saved.ts'
import { useScoring } from './scoring.ts'

type Done = DraftResult & {
  note: string[]
  draft: { choices: DraftChoices; step: Step } | null
}

const usualTheme = () => {
  const id = lastThemeId()
  return [...themes, ...savedThemes.all()].find((theme) => theme.id === id) ?? themes[0] ?? null
}

export function useDrafter(editor: Editor, isStarting: boolean) {
  const { history } = useSyncExternalStore(editor.subscribe, editor.state)
  const { book, position, steps } = history
  const { sessionId, readOnly, selection } = useBook()
  const [isOpen, setOpen] = useState(isStarting && !readOnly)
  const [choices, setChoices] = useState<DraftChoices>(() => ({
    ...usualChoices,
    into: 'replace',
    theme: book.theme ?? usualTheme(),
  }))
  const [place, setPlace] = useState<Place>('book')
  const [page, setPage] = useState<number | null>(null)
  const [isDrafting, setDrafting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(() => {
    const handed = handedDraft(sessionId)
    return handed && { ...handed, note: [], draft: null }
  })
  useEffect(() => forgetDraft(sessionId), [sessionId])
  const [isListing, setListing] = useState(false)

  const scoring = useScoring(editor, sessionId)
  const lastPage = (pageIds: Id[]) => {
    const at = book.pages.findLastIndex(({ id }) => pageIds.includes(id))
    return at >= 0 && at < book.pages.length - 1 ? at : null
  }

  function open(at: number | null) {
    setChoices((old) => ({
      ...old,
      into: 'replace',
      after: null,
      theme: book.theme ?? old.theme,
      photoIds: photosChosen(book, selection.current),
      seed: 1,
    }))
    setPlace('book')
    setPage(at)
    setProblem(null)
    setOpen(true)
  }

  async function draftHere(wanted: DraftChoices, from: number) {
    editor.jump(from)
    const base = editor.state().history.book
    const { commands, photos, pages, blankPages, leftOut, words } = await draftWith(base, wanted)
    if (editor.state().history.book.pages !== base.pages) return
    if (editor.edit(commands, { name: text.step })) {
      const now = editor.state().history
      setDone({
        photos,
        pages,
        blankPages,
        leftOut,
        words,
        note: spineNote(base, commands),
        draft: { choices: wanted, step: now.steps[now.position - 1]! },
      })
    }
  }

  async function draftElsewhere(wanted: DraftChoices) {
    const fresh = unlocked(book)
    const { commands, photos, pages, blankPages, leftOut } = await draftWith(fresh, wanted)
    const change = difference(book, applyCommands(fresh, commands))
    await editor.flush()
    const reply = await window.books.copyWith(sessionId, change, text.draftOf(book.title))
    if (reply.opened) {
      handOverDraft(reply.sessionId, { photos, pages, blankPages, leftOut, words: [] })
      await window.books.show(reply.sessionId)
    }
    return reply.opened
  }

  async function start(picked: DraftChoices['picked']) {
    const wanted = { ...choices, picked }
    setDrafting(true)
    setProblem(null)
    await new Promise((painted) => setTimeout(painted, 50))
    try {
      if (choices.theme) rememberTheme(choices.theme.id)
      if (hasPages(book) && place === 'book') {
        if (await draftElsewhere(wanted)) setOpen(false)
        else setProblem(text.failed)
        return
      }
      await draftHere(wanted, position)
      setOpen(false)
    } catch {
      setProblem(text.failed)
    } finally {
      setDrafting(false)
    }
  }

  const isFresh = done !== null && (!done.draft || steps[position - 1] === done.draft.step)
  const seed = done?.draft?.choices.seed ?? null
  const out = done ? done.leftOut.length + done.words.length : 0
  const again = (next: number) => {
    if (done?.draft) void draftHere({ ...done.draft.choices, seed: next }, position - 1)
  }

  return {
    button: (pageIds: Id[], words: string = text.button) => (
      <Button disabled={readOnly || Boolean(book.wall)} onClick={() => open(lastPage(pageIds))}>
        <WandSparkles aria-hidden className="icon" />
        {words}
      </Button>
    ),
    screens: (
      <>
        {isOpen && (
          <DraftDialog
            book={book}
            choices={choices}
            place={place}
            page={page === null ? null : page + 1}
            scoring={scoring}
            problem={problem}
            isDrafting={isDrafting}
            onChange={(values) => setChoices((old) => ({ ...old, ...values }))}
            onPlace={(next) => {
              setPlace(next)
              setChoices((old) => ({
                ...old,
                into: next === 'end' ? 'end' : 'replace',
                after: (next === 'after' && page !== null && book.pages[page]?.id) || null,
              }))
            }}
            onStart={(picked) => void start(picked)}
            onClose={() => setOpen(false)}
          />
        )}
        {isFresh && (
          <Message
            key={seed}
            kind="good"
            onClose={() => setDone(null)}
            message={[
              text.drafted(done.photos, done.pages),
              ...(done.blankPages ? [text.blank(done.blankPages)] : []),
              ...(done.leftOut.length ? [`${text.leftOut(done.leftOut.length)}.`] : []),
              ...(done.words.length ? [`${text.wordsOut(done.words.length)}.`] : []),
              ...done.note,
            ].join(' ')}
          >
            {out > 0 && <Button onClick={() => setListing(true)}>{text.seeWhich}</Button>}
            {seed !== null && (
              <>
                <span>{text.version(seed)}</span>
                {seed > 1 && <Button onClick={() => again(seed - 1)}>{text.previous}</Button>}
                <Button onClick={() => again(seed + 1)}>{text.another}</Button>
              </>
            )}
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
              {done.words.map((words, index) => (
                <li key={index}>
                  {words}
                  <span>{text.textOut}</span>
                </li>
              ))}
            </ul>
          </Dialog>
        )}
      </>
    ),
  }
}
