import type { Id, Photo } from '@photobook/core'
import { pickPhotos, unscored, usablePhotos } from '@photobook/layouts'
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import type { AiEstimate, AiRequest, AiResult } from '../../../shared/ai.ts'
import { useRun } from '../../ai/run.ts'
import { useAi } from '../../ai/useAi.ts'
import { useSending } from '../../ai/useSending.tsx'
import type { Shown } from './PickStep.tsx'
import type { Scoring } from './scoring.ts'

export type Best = 'all' | 'pc' | 'ai'

const swap = (from: Shown[], to: Shown[]) => [
  ...from.filter(({ isMoved }) => isMoved),
  ...to.filter(({ isMoved }) => !isMoved),
]
const nobody: ReadonlySet<Id> = new Set()

export function usePick(sessionId: Id, photos: Photo[], scoring: Scoring) {
  const [best, setBest] = useState<Best>('all')
  const [wanted, setWanted] = useState<number | null>(null)
  const [moved, setMoved] = useState(nobody)
  const [isPicking, setPicking] = useState(false)
  const [ended, setEnded] = useState<AiResult | null>(null)
  const [estimate, setEstimate] = useState<AiEstimate | null>(null)
  const ai = useAi(sessionId)
  const run = useRun()
  const usable = useMemo(() => usablePhotos(photos), [photos])
  const keep = Math.min(usable, wanted ?? Math.ceil(usable / 2))
  const pick = useMemo(() => pickPhotos(photos, keep), [photos, keep])
  const asked = useMemo(() => unscored(photos).join('\n'), [photos])
  const request = useMemo(
    (): AiRequest | null =>
      asked ? { task: { kind: 'pick', photoIds: asked.split('\n') }, startOver: false } : null,
    [asked],
  )
  const { isReady = false, service = 'claude', pickModel = '' } = ai.state ?? {}
  const asking = best === 'ai' && !isPicking && isReady ? `${service} ${pickModel}` : null
  const estimateFor = useEffectEvent(scoring.estimate)

  useEffect(() => {
    if (!asking || !request) return undefined
    let isGone = false
    void estimateFor(request).then((next) => {
      if (!isGone) setEstimate(next)
    })
    return () => {
      isGone = true
      setEstimate(null)
    }
  }, [asking, request])

  const show = (isScoring: boolean) => {
    setMoved(nobody)
    setEnded(null)
    setPicking(true)
    if (isScoring && request) void scoring.score(request).then(setEnded)
  }
  const sending = useSending({
    ...ai,
    plan: request && estimate && { task: request.task, estimate },
    onSend: () => show(true),
  })

  const mark = (side: typeof pick.picked): Shown[] =>
    side.map((each) => ({ ...each, isMoved: moved.has(each.photo.id) }))
  const [picked, left] = [mark(pick.picked), mark(pick.left)]
  const isBusy = Boolean(run && !run.ending)
  const needsAsking = best === 'ai' && request !== null
  return {
    ...ai,
    best,
    setBest,
    keep,
    setWanted,
    usable,
    picked: swap(left, picked),
    left: swap(picked, left),
    move: (id: Id) =>
      setMoved(
        (old) => new Set(old.has(id) ? [...old].filter((each) => each !== id) : [...old, id]),
      ),
    isPicking,
    back: () => setPicking(false),
    run: isBusy ? run : null,
    ended,
    estimate,
    needsAsking,
    canStart: usable > 0 && !isBusy && (!needsAsking || (estimate !== null && !ai.blocked)),
    start: () => (needsAsking ? sending.ask() : show(false)),
    dialog: sending.dialog,
  }
}

export type Picking = ReturnType<typeof usePick>
