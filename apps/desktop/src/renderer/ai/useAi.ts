import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Id } from '@photobook/core'
import type { AiState } from '../../shared/ai.ts'
import { useSettings } from '../settings.ts'
import { localWords, words } from './words.ts'

function onConnection(listener: () => void): () => void {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

type Ai = {
  state: AiState | null
  blocked: string | null
  isLocal: boolean
  words: typeof words
}

export function useAi(sessionId: Id | null): Ai {
  const [state, setState] = useState<AiState | null>(null)
  const { offline } = useSettings()
  const isConnected = useSyncExternalStore(onConnection, () => navigator.onLine)
  useEffect(() => {
    let isGone = false
    const read = () =>
      void window.ai.state(sessionId).then((next) => {
        if (!isGone) setState(next)
      })
    read()
    const stop = window.ai.onChange(read)
    return () => {
      isGone = true
      stop()
    }
  }, [sessionId])
  const isLocal = state?.service === 'ollama'
  const hasWay = isConnected || isLocal
  const blocked = offline ? words.problem('offline') : hasWay ? null : words.noInternet
  return { state, blocked, isLocal, words: isLocal ? localWords : words }
}
