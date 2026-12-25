import { useEffect, useState, useSyncExternalStore } from 'react'
import type { OpenedBook, OpenReply } from '../shared/books.ts'
import type { HomeState } from '../shared/home.ts'
import { Home } from './Home.tsx'
import { useSettings } from './settings.ts'
import { Settings } from './settings/Settings.tsx'
import { NewBook } from './setup/NewBook.tsx'
import { text } from './text.ts'
import { Button } from './ui/Button.tsx'
import { Dialog } from './ui/Dialog.tsx'

function onMove(work: () => void): () => void {
  window.addEventListener('hashchange', work)
  return () => window.removeEventListener('hashchange', work)
}

const goHome = () => {
  location.hash = 'home'
}

export function HomeWindow({ version }: { version: string }) {
  const { units } = useSettings()
  const place = useSyncExternalStore(onMove, () => location.hash)
  const [{ books, problem }, setState] = useState<Partial<HomeState>>({})

  useEffect(() => {
    const load = async () => {
      const next = await window.home.state()
      setState((old) => ({ ...next, problem: next.problem ?? old.problem ?? null }))
    }
    void load()
    const stop = window.home.onChange(() => void load())
    const refresh = () => void load()
    window.addEventListener('focus', refresh)
    return () => {
      stop()
      window.removeEventListener('focus', refresh)
    }
  }, [])

  async function show(reply: OpenReply | null): Promise<void> {
    if (!reply) return
    if (reply.opened || reply.reason === 'alreadyOpen') await window.books.show(reply.sessionId)
    else setState((old) => ({ ...old, problem: reply }))
  }

  async function showNew(opened: OpenedBook, start: string): Promise<void> {
    await window.books.show(opened.sessionId, start === 'draft' ? 'draft' : null)
    goHome()
  }

  return (
    <>
      {place === '#new-book' && (
        <NewBook
          units={units}
          onBack={goHome}
          onCreated={(opened, start) => void showNew(opened, start)}
        />
      )}
      {place === '#settings' && <Settings />}
      {(!place || place === '#home') && books && (
        <Home version={version} books={books} onOpen={show} />
      )}
      {problem && (
        <Dialog
          title={text.bookNotOpened}
          message={text.whyNotOpened(problem)}
          onClose={() => setState((old) => ({ ...old, problem: null }))}
          actions={
            <Button kind="primary" onClick={() => setState((old) => ({ ...old, problem: null }))}>
              {text.close}
            </Button>
          }
        />
      )}
    </>
  )
}
