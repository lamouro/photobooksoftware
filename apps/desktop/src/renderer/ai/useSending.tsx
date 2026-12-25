import { useState } from 'react'
import { models, type Task, usualPickModel } from '@photobook/ai'
import type { AiEstimate, AiState } from '../../shared/ai.ts'
import { SendDialog } from './SendDialog.tsx'
import type { words as Words } from './words.ts'

type Sending = {
  state: AiState | null
  isLocal: boolean
  words: typeof Words
  plan: { task: Task; estimate: AiEstimate } | null
  onSend: () => void
}

const dearAbove = 1

export function useSending({ state, isLocal, words, plan, onSend }: Sending) {
  const [step, setStep] = useState<'consent' | 'dear' | null>(null)
  const hasAgreed = isLocal ? state?.hasAgreedLocally : state?.hasAgreed
  const isDear = (plan?.estimate.cost ?? 0) > dearAbove
  const model =
    plan?.task.kind === 'pick' ? (state?.pickModel ?? usualPickModel) : (state?.model ?? null)

  function send(): void {
    setStep(null)
    onSend()
  }

  function ask(): void {
    const isSending = plan && (plan.estimate.photos > 0 || !plan.estimate.saved)
    if (isSending && !hasAgreed) setStep('consent')
    else if (isDear) setStep('dear')
    else send()
  }

  function agree(): void {
    if (step === 'consent') {
      void window.ai.change(isLocal ? { hasAgreedLocally: true } : { hasAgreed: true })
      if (isDear) {
        setStep('dear')
        return
      }
    }
    send()
  }

  return {
    ask,
    dialog: step && plan && (
      <SendDialog
        step={step}
        words={words}
        task={plan.task}
        estimate={plan.estimate}
        isKept={isLocal || (model !== null && models[model].needsRetention)}
        onClose={() => setStep(null)}
        onAgree={agree}
      />
    ),
  }
}
