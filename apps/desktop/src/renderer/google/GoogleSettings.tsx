import { useState } from 'react'
import type { GooglePasted, GoogleProblem } from '../../shared/google.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { text } from '../text.ts'
import './google.css'
import { useGoogleState } from './useGoogleState.ts'
import { words } from './words.ts'

type Note =
  | { about: 'paste'; pasted: GooglePasted }
  | { about: 'test'; problem: GoogleProblem | null }
  | { about: 'signOut'; isRevoked: boolean }

function Guide() {
  return (
    <ol className="google-steps">
      {words.steps.map(({ title, help, open, picture }) => (
        <li key={title}>
          <div className="google-step">
            <h4>{title}</h4>
            <p>{help}</p>
            {open && (
              <Button onClick={() => void window.google.openPage(open.page)}>{open.name}</Button>
            )}
          </div>
          <div className="google-picture" aria-hidden>
            <b>{picture.title}</b>
            {picture.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
            {picture.button && <i>{picture.button}</i>}
          </div>
        </li>
      ))}
    </ol>
  )
}

function NoteBar({ note }: { note: Note }) {
  if (note.about === 'paste') {
    const isKept = note.pasted !== 'neither' && note.pasted !== 'notProtected'
    return <Banner kind={isKept ? 'good' : 'bad'} message={words.pasted[note.pasted]} />
  }
  if (note.about === 'signOut') {
    return note.isRevoked ? (
      <Banner kind="good" message={words.revoked} />
    ) : (
      <Banner kind="warn" message={words.notRevoked}>
        <Button onClick={() => void window.google.openPage('access')}>{words.openAccess}</Button>
      </Banner>
    )
  }
  if (!note.problem) return <Banner kind="good" message={words.works} />
  return <Banner kind="bad" message={words.problems[note.problem].message} />
}

export function GoogleSettings() {
  const state = useGoogleState()
  const [note, setNote] = useState<Note | null>(null)
  const [isTesting, setTesting] = useState(false)
  if (!state) return null
  const { idEnd, hasSecret, isSignedIn } = state
  const isReady = Boolean(idEnd) && hasSecret
  const hasPart = Boolean(idEnd) || hasSecret

  async function test(): Promise<void> {
    setNote(null)
    setTesting(true)
    const problem = await window.google.test().catch((): GoogleProblem => 'failed')
    setTesting(false)
    const { isSignedIn: isIn } = await window.google.state()
    if (problem || isIn) setNote({ about: 'test', problem })
  }

  async function leave(work: () => Promise<boolean>): Promise<void> {
    setNote(null)
    const wasSignedIn = isSignedIn
    const isRevoked = await work()
    if (wasSignedIn) setNote({ about: 'signOut', isRevoked })
  }

  const guide = <Guide />
  return (
    <div className="google-settings">
      <p>{words.about}</p>
      {isReady ? (
        <details>
          <summary>{words.guide}</summary>
          {guide}
        </details>
      ) : (
        guide
      )}
      <section aria-label={words.key}>
        <h3>{words.key}</h3>
        <p>{idEnd ? words.idShown(idEnd) : hasSecret ? words.idMissing : words.noKey}</p>
        {idEnd && !hasSecret && <p>{words.secretMissing}</p>}
        {isReady && <p>{isSignedIn ? words.signedIn : words.signedOut}</p>}
        <p className="google-help">{words.keyHelp}</p>
        <div className="google-row">
          <Button
            disabled={isTesting}
            onClick={() =>
              void window.google.paste().then((pasted) => setNote({ about: 'paste', pasted }))
            }
          >
            {words.paste}
          </Button>
          <Button disabled={!isReady || isTesting} onClick={() => void test()}>
            {isTesting ? words.testing : words.test}
          </Button>
          {isTesting && <Button onClick={() => void window.google.cancel()}>{text.cancel}</Button>}
          {isSignedIn && !isTesting && (
            <Button onClick={() => void leave(window.google.signOut)}>{words.signOut}</Button>
          )}
          {hasPart && !isTesting && (
            <Button onClick={() => void leave(window.google.removeKey)}>{words.removeKey}</Button>
          )}
        </div>
        {note && <NoteBar note={note} />}
      </section>
      <p className="google-help">{words.place}</p>
      <p className="google-help">{words.download}</p>
    </div>
  )
}
