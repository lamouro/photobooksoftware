import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Id } from '@photobook/core'
import type { AiState } from '../../shared/ai.ts'
import { useSettings } from '../settings.ts'
import { words } from './words.ts'

function onConnection(listener: () => void): () => void {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

export function useAi(sessionId: Id | null): { state: AiState | null; blocked: string | null } {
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
  const blocked = offline ? words.problem('offline') : isConnected ? null : words.noInternet
  return { state, blocked }
}
