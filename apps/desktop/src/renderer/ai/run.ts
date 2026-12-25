import { useSyncExternalStore } from 'react'
import type { Id } from '@photobook/core'
import type { RunEnding, Skipped, Suggestion } from '@photobook/ai'
import type { AiProgress, AiRequest, AiResult } from '../../shared/ai.ts'
import type { TextTarget } from './tasks.ts'

export type Run = {
  id: number
  request: AiRequest
  target: TextTarget | null
  progress: AiProgress | null
  suggestions: Suggestion[]
  ending: RunEnding | null
  skipped: Skipped[]
}

let current: Run | null = null
let runs = 0
const listeners = new Set<() => void>()

function show(next: Run | null): void {
  current = next
  for (const listener of listeners) listener()
}

export async function startRun(
  sessionId: Id,
  request: AiRequest,
  target: TextTarget | null,
): Promise<AiResult> {
  runs += 1
  const started: Run = {
    id: runs,
    request,
    target,
    progress: null,
    suggestions: [],
    ending: null,
    skipped: [],
  }
  show(started)
  const stop = window.ai.onProgress((progress) =>
    show({ ...started, progress, suggestions: progress.suggestions }),
  )
  try {
    const result = await window.ai.run(sessionId, request)
    show({ ...started, ...result })
    return result
  } catch (error) {
    show(null)
    throw error
  } finally {
    stop()
  }
}

export const dismissRun = (): void => show(null)

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useRun = (): Run | null => useSyncExternalStore(subscribe, () => current)
