import { useEffect, useId, useMemo, useState } from 'react'
import { type Book, type Command, type Id, shorten } from '@photobook/core'
import {
  mostPhotosToChoose,
  type Task,
  type TaskKind,
  type TextSelection,
  type Wording,
  writtenCaptions,
} from '@photobook/ai'
import type { AiEstimate } from '../../shared/ai.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import { Switch } from '../ui/Switch.tsx'
import './ai.css'
import { AiSettings } from './AiSettings.tsx'
import { Results } from './Results.tsx'
import { startRun, useRun } from './run.ts'
import { SendDialog } from './SendDialog.tsx'
import { type Asked, pagesIn, taskFor, textBoxes, textOf, wholeStory } from './tasks.ts'
import { useAi } from './useAi.ts'
import { summary } from './words.ts'

type Props = {
  book: Book
  sessionId: Id
  pageIds: Id[]
  selection: TextSelection | null
  readOnly: boolean
  onEdit: (commands: Command[], name: string) => void
  onShowPhotos: (photoIds: Id[]) => void
}
type Ready = { task: Task; estimate: AiEstimate } | { reason: string }

const dearAbove = 1
const names = <T extends string>(values: Record<T, string>) =>
  Object.entries(values) as [T, string][]
const starting: Asked = {
  kind: 'captions',
  scope: 'page',
  onlyMissing: true,
  wording: { style: 'plain', length: 'one', language: 'English', notes: '' },
  amount: 20,
}

export function AiTools(props: Props) {
  const { book, sessionId, pageIds, selection, readOnly, onEdit, onShowPhotos } = props
  const { state, blocked, isLocal, words } = useAi(sessionId)
  const run = useRun()
  const notesId = useId()
  const [asked, setAsked] = useState(starting)
  const [boxId, setBoxId] = useState<Id | null>(null)
  const [startOver, setStartOver] = useState(false)
  const [ready, setReady] = useState<Ready | null>(null)
  const [step, setStep] = useState<'consent' | 'dear' | null>(null)
  const [isSettingUp, setSettingUp] = useState(false)
  const { kind, scope, wording } = asked
  const isWritten =
    kind === 'captions' || kind === 'chapters' || kind === 'titles' || kind === 'intro'
  const isAboutText = kind === 'tidy' || kind === 'fit'

  const { boxes, box, target } = useMemo(() => {
    const found = isAboutText ? textBoxes(pagesIn(book, 'page', pageIds)) : []
    const shown = found.find(({ id }) => id === boxId) ?? found[0]
    const chosen = selection ?? (shown ? wholeStory(book, shown.storyId) : null)
    return {
      boxes: found,
      box: shown,
      target:
        isAboutText && chosen ? { selection: chosen, paragraphs: textOf(book, chosen) } : null,
    }
  }, [book, pageIds, boxId, isAboutText, selection])

  useEffect(() => {
    let isGone = false
    async function prepare(): Promise<Ready> {
      const task = await taskFor(book, pageIds, asked, target)
      if (typeof task === 'string') return { reason: task }
      return { task, estimate: await window.ai.estimate(sessionId, { task, startOver }) }
    }
    if (state?.isReady) {
      void prepare().then((next) => {
        if (!isGone) setReady(next)
      })
    }
    return () => {
      isGone = true
    }
  }, [book, pageIds, asked, target, startOver, sessionId, state])

  if (!state) return null
  const { isReady, limit, spentOnBook } = state
  const hasAgreed = isLocal ? state.hasAgreedLocally : state.hasAgreed
  const plan = ready && 'task' in ready ? ready : null
  const cost = plan?.estimate.cost ?? 0
  const isSending = plan && (plan.estimate.photos > 0 || !plan.estimate.saved)
  const isRunning = Boolean(run && !run.ending)
  const styles = names(words.styles).filter(
    ([style]) => style !== 'match' || writtenCaptions(book).length > 0,
  )
  const change = (values: Partial<Asked>) => setAsked((old) => ({ ...old, ...values }))
  const word = (values: Partial<Wording>) =>
    setAsked((old) => ({ ...old, wording: { ...old.wording, ...values } }))

  function start(): void {
    setStep(null)
    if (plan) void startRun(sessionId, { task: plan.task, startOver }, target)
  }

  function ask(): void {
    if (isSending && !hasAgreed) setStep('consent')
    else if (cost > dearAbove) setStep('dear')
    else start()
  }

  function agree(): void {
    if (step === 'consent') {
      void window.ai.change(isLocal ? { hasAgreedLocally: true } : { hasAgreed: true })
      if (cost > dearAbove) {
        setStep('dear')
        return
      }
    }
    start()
  }

  const tools = (
    <>
      <Select
        label={words.tool}
        value={kind}
        options={names(words.tools)}
        onChange={(chosen: TaskKind) => {
          setStartOver(false)
          change({ kind: chosen })
        }}
      />
      {kind === 'captions' && (
        <>
          <Select
            label={words.for}
            value={scope}
            options={[
              ['page', words.thisPage],
              ...book.chapters.map(
                ({ id, name }, index) => [id, name || words.chapterNumber(index + 1)] as const,
              ),
              ['book', words.wholeBook],
            ]}
            onChange={(chosen) => change({ scope: chosen })}
          />
          <Switch
            label={words.onlyMissing}
            checked={asked.onlyMissing}
            onChange={(onlyMissing) => change({ onlyMissing })}
          />
        </>
      )}
      {isAboutText && !selection && box && (
        <Select
          label={words.textBox}
          value={box.id}
          options={boxes.map(({ id, storyId }, index) => {
            const whole = wholeStory(book, storyId)
            const beginning = whole ? shorten(textOf(book, whole).join(' ').trim(), 40) : ''
            return [id, beginning || words.boxNumber(index + 1)]
          })}
          onChange={setBoxId}
        />
      )}
      {isWritten && (
        <>
          <Select
            label={words.style}
            value={wording.style}
            options={styles}
            onChange={(style) => word({ style })}
          />
          {kind === 'captions' && (
            <Select
              label={words.length}
              value={wording.length}
              options={names(words.lengths)}
              onChange={(length) => word({ length })}
            />
          )}
          <Field
            label={words.language}
            maxLength={100}
            value={wording.language}
            onChange={({ target: { value } }) => word({ language: value })}
          />
          <div className="field">
            <label htmlFor={notesId}>{words.notes}</label>
            <textarea
              id={notesId}
              className="control ai-area"
              aria-describedby={`${notesId}-help`}
              maxLength={5000}
              value={wording.notes}
              onChange={({ target: { value } }) => word({ notes: value })}
            />
            <p id={`${notesId}-help`} className="field-help">
              {words.notesHelp}
            </p>
          </div>
        </>
      )}
      {kind === 'choose' && (
        <Field
          label={words.amount}
          help={words.mostPhotos(mostPhotosToChoose)}
          type="number"
          min={1}
          max={mostPhotosToChoose}
          defaultValue={asked.amount}
          onChange={({ target: { validity, valueAsNumber } }) => {
            if (validity.valid && valueAsNumber) change({ amount: valueAsNumber })
          }}
        />
      )}
      {(startOver || (plan?.estimate.saved ?? 0) > 0) && kind === 'captions' && (
        <Switch label={words.startOver} checked={startOver} onChange={setStartOver} />
      )}
      <div className="ai-row">
        <Button kind="primary" disabled={!plan || Boolean(blocked) || isRunning} onClick={ask}>
          {words.suggest}
        </Button>
        <Button kind="quiet" onClick={() => setSettingUp(true)}>
          {words.openSetUp}
        </Button>
      </div>
      {blocked && <Banner kind="info" message={blocked} />}
      {ready && (
        <p className="ai-help">
          {plan ? summary(plan.task, plan.estimate, isLocal) : 'reason' in ready && ready.reason}
        </p>
      )}
      {limit !== null && cost > 0 && spentOnBook + cost > limit && (
        <Banner kind="warn" message={words.passesLimit(limit)} />
      )}
      {!isLocal && <p className="ai-help">{words.spentBook(spentOnBook, limit)}</p>}
      {run && (
        <Results
          key={run.id}
          run={run}
          words={words}
          book={book}
          sessionId={sessionId}
          pageId={pageIds[0]}
          readOnly={readOnly}
          onEdit={onEdit}
          onShowPhotos={onShowPhotos}
          onSetUp={() => setSettingUp(true)}
        />
      )}
      {step && plan && (
        <SendDialog
          step={step}
          words={words}
          task={plan.task}
          estimate={plan.estimate}
          onClose={() => setStep(null)}
          onAgree={agree}
        />
      )}
    </>
  )

  return (
    <div className="ai">
      {isReady ? (
        tools
      ) : (
        <p>
          <Button kind="quiet" onClick={() => setSettingUp(true)}>
            {words.addKey}
          </Button>{' '}
          {words.addKeyWhy}
        </p>
      )}
      {isSettingUp && (
        <Dialog
          title={words.settingsTitle}
          onClose={() => setSettingUp(false)}
          actions={<Button onClick={() => setSettingUp(false)}>{text.close}</Button>}
        >
          <AiSettings />
        </Dialog>
      )}
    </div>
  )
}
