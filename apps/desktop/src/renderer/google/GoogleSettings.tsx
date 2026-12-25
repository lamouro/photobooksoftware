import { type DragEvent, useState } from 'react'
import type { GoogleKeyFile, GooglePasted, GoogleProblem } from '../../shared/google.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Quoted } from '../ui/Quoted.tsx'
import { Steps } from '../ui/Steps.tsx'
import { hasFiles } from '../library/dragging.ts'
import { text } from '../text.ts'
import './google.css'
import { useGoogleState } from './useGoogleState.ts'
import { words } from './words.ts'

type Note =
  | { about: 'paste'; pasted: GooglePasted | GoogleKeyFile }
  | { about: 'test'; problem: GoogleProblem | null }
  | { about: 'signOut'; isRevoked: boolean }

const Guide = ({ onChoose }: { onChoose: (() => void) | undefined }) => (
  <Steps
    steps={words.steps.map(({ open, ...step }) => ({
      ...step,
      action: open ? (
        <Button onClick={() => void window.google.openPage(open.page)}>{open.name}</Button>
      ) : (
        <Button disabled={!onChoose} onClick={onChoose}>
          {words.chooseFile}
        </Button>
      ),
    }))}
  />
)

function NoteBar({ note }: { note: Note }) {
  if (note.about === 'paste') {
    const isKept = ['id', 'secret', 'both'].includes(note.pasted)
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
  const { message, button } = words.problems[note.problem]
  return (
    <Banner kind="bad" message={message}>
      {note.problem === 'apiOff' && (
        <Button onClick={() => void window.google.openPage('api')}>{button}</Button>
      )}
    </Banner>
  )
}

const showNote = (bar: HTMLElement | null) => bar?.scrollIntoView({ block: 'nearest' })

export function GoogleSettings() {
  const state = useGoogleState()
  const [note, setNote] = useState<Note | null>(null)
  const [isTesting, setTesting] = useState(false)
  const [isOver, setOver] = useState(false)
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

  async function take(work: Promise<GoogleKeyFile | null>): Promise<void> {
    setNote(null)
    const pasted = await work.catch((): GoogleKeyFile => 'unreadable')
    if (!pasted) return
    setNote({ about: 'paste', pasted })
    if (pasted === 'both') await test()
  }

  function dragOver(event: DragEvent): void {
    if (!hasFiles(event)) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = isTesting ? 'none' : 'copy'
    setOver(!isTesting)
  }

  function drop(event: DragEvent): void {
    if (!hasFiles(event)) return
    event.preventDefault()
    event.stopPropagation()
    setOver(false)
    const [file] = event.dataTransfer.files
    if (file && !isTesting) void take(window.google.dropKey(file))
  }

  async function leave(work: () => Promise<boolean>): Promise<void> {
    setNote(null)
    const wasSignedIn = isSignedIn
    const isRevoked = await work()
    if (wasSignedIn) setNote({ about: 'signOut', isRevoked })
  }

  const guide = (
    <Guide onChoose={isTesting ? undefined : () => void take(window.google.chooseKey())} />
  )
  return (
    <div
      className={isOver ? 'google-settings google-over' : 'google-settings'}
      onDragOver={dragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={drop}
    >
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
        {!isReady && (
          <p className="google-help">
            <Quoted>{words.pasteHelp}</Quoted>
          </p>
        )}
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
        {note && (
          <div ref={showNote}>
            <NoteBar note={note} />
          </div>
        )}
      </section>
      <p className="google-help">{words.place}</p>
      <p className="google-help">{words.download}</p>
    </div>
  )
}
