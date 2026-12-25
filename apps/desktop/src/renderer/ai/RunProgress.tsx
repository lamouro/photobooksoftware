import { useEffect, useState } from 'react'
import type { Id } from '@photobook/core'
import type { Waiting } from '@photobook/ai'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Progress } from '../ui/Progress.tsx'
import type { Run } from './run.ts'
import type { words as Words } from './words.ts'

function Countdown({ reason, until, words }: Waiting & { words: typeof Words }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  return <Banner kind="info" message={words.waiting(reason, seconds)} />
}

type RunProgressProps = { run: Run; words: typeof Words; sessionId: Id }

export function RunProgress({ run: { progress }, words, sessionId }: RunProgressProps) {
  return (
    <>
      <Progress label={words.working} done={progress?.done ?? 0} total={progress?.total ?? 0} />
      {progress?.waiting ? (
        <Countdown {...progress.waiting} words={words} />
      ) : (
        <p role="status">{words.progress(progress?.done ?? 0, progress?.total ?? 0)}</p>
      )}
      <div className="ai-row">
        <Button onClick={() => void window.ai.cancel(sessionId)}>{words.stop}</Button>
      </div>
    </>
  )
}

type EndingProps = Pick<Run, 'ending' | 'suggestions'> & {
  words: typeof Words
  after?: string
  onSetUp: () => void
}

export function RunEnding({ ending, suggestions, words, after, onSetUp }: EndingProps) {
  if (!ending || (ending === 'finished' && suggestions.length)) return null
  const isCalm = ending === 'finished' || ending === 'cancelled'
  const message = ending === 'finished' ? words.nothingCame : words.ending(ending)
  const needsSetUp = ['noKey', 'wrongKey', 'notAllowed', 'noModel', 'refused', 'limit']
  return (
    <Banner
      kind={isCalm ? 'info' : ending === 'limit' ? 'warn' : 'bad'}
      message={after ? `${message} ${after}` : message}
    >
      {needsSetUp.includes(ending) && (
        <Button onClick={onSetUp}>
          {ending === 'wrongKey' ? words.changeKey : words.openSetUp}
        </Button>
      )}
      {ending === 'noCredit' && (
        <Button onClick={() => void window.ai.openPage('billing')}>{words.billing}</Button>
      )}
    </Banner>
  )
}
