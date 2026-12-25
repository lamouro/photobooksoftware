import type { Editor, Id } from '@photobook/core'
import type { Skipped, Suggestion } from '@photobook/ai'
import { useEffect, useEffectEvent } from 'react'
import type { AiEstimate, AiRequest, AiResult } from '../../../shared/ai.ts'
import { dismissRun, startRun, useRun } from '../../ai/run.ts'

export type Scoring = {
  estimate: (request: AiRequest) => Promise<AiEstimate>
  score: (request: AiRequest) => Promise<AiResult>
}

function keepScores(editor: Editor, suggestions: Suggestion[], skipped: Skipped[] = []): void {
  const { photos } = editor.state().history.book
  const fresh = suggestions.flatMap((each) => {
    if (each.kind !== 'choice') return []
    const { photoId, score, reason } = each
    const known = photos[photoId]
    const isKept = !known || (known.aiScore?.score === score && known.aiScore.reason === reason)
    return isKept ? [] : [[photoId, { aiScore: { score, reason } }] as const]
  })
  const tried = skipped.flatMap(({ id, reason }) =>
    reason !== 'unreadable' && photos[id] ? [[id, { aiTried: true }] as const] : [],
  )
  const changes = [...tried, ...fresh]
  if (changes.length) editor.changePhotosQuietly(Object.fromEntries(changes))
}

export function useScoring(editor: Editor, sessionId: Id): Scoring {
  const run = useRun()
  const found = run?.request.task.kind === 'pick' ? run.suggestions : null
  const keep = useEffectEvent((suggestions: Suggestion[]) => keepScores(editor, suggestions))
  useEffect(() => {
    if (found) keep(found)
  }, [found])
  return {
    estimate: async (request) => {
      await editor.flush()
      return window.ai.estimate(sessionId, request)
    },
    score: async (request) => {
      await editor.flush()
      try {
        const result = await startRun(sessionId, request, null)
        keepScores(editor, result.suggestions, result.skipped)
        return result
      } finally {
        dismissRun()
      }
    },
  }
}
