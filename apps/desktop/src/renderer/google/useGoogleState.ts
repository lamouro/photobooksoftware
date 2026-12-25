import { useEffect, useState } from 'react'
import type { GoogleState } from '../../shared/google.ts'

export function useGoogleState(): GoogleState | null {
  const [state, setState] = useState<GoogleState | null>(null)
  useEffect(() => {
    let isGone = false
    const read = () =>
      void window.google.state().then((next) => {
        if (!isGone) setState(next)
      })
    read()
    const stop = window.google.onChange(read)
    return () => {
      isGone = true
      stop()
    }
  }, [])
  return state
}
