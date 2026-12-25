import { useEffect, useMemo, useState } from 'react'
import type { Id } from '@photobook/core'
import type { GoogleProblem, GoogleStage } from '../../shared/google.ts'
import type { Importer } from '../book/useImport.ts'

export type Google = {
  stage: GoogleStage | null
  problem: GoogleProblem | null
  isSettingUp: boolean
  add: () => Promise<void>
  setUp: (isOpen: boolean) => void
  dismiss: () => void
}

export function useGoogle({ run }: Importer, sessionId: Id): Google {
  const [stage, setStage] = useState<GoogleStage | null>(null)
  const [problem, setProblem] = useState<GoogleProblem | null>(null)
  const [isSettingUp, setSettingUp] = useState(false)

  const actions = useMemo(
    () => ({
      setUp: setSettingUp,
      dismiss: () => setProblem(null),
      add: async () => {
        setProblem(null)
        const { idEnd, hasSecret } = await window.google.state()
        setSettingUp(!idEnd || !hasSecret)
        if (!idEnd || !hasSecret) return
        setStage('signIn')
        try {
          await run(async () => {
            const result = await window.google.add(sessionId)
            setProblem(result.problem)
            const { photoIds, skipped, failure } = result.summary
            return photoIds.length || skipped.length || failure ? result.summary : null
          })
        } catch {
          setProblem('failed')
        } finally {
          setStage(null)
        }
      },
    }),
    [run, sessionId],
  )

  useEffect(() => window.google.onStage(setStage), [])

  return { ...actions, stage, problem, isSettingUp }
}
