import type { AiEstimate } from '../../shared/ai.ts'
import type { Task } from '@photobook/ai'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { sentParts, type words } from './words.ts'

type Props = {
  step: 'consent' | 'dear'
  words: typeof words
  task: Task
  estimate: AiEstimate
  isKept: boolean
  onClose: () => void
  onAgree: () => void
}

export function SendDialog(props: Props) {
  const { step, words, task, estimate, isKept, onClose, onAgree } = props
  const isFirst = step === 'consent'
  return (
    <Dialog
      key={step}
      title={isFirst ? words.consentTitle : words.dearTitle(estimate.cost)}
      message={isFirst ? words.consentMessage : words.dearMessage}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          <Button kind="primary" onClick={onAgree}>
            {isFirst ? words.send : words.goOn}
          </Button>
        </>
      }
    >
      {isFirst && (
        <>
          <ul>
            {sentParts(task, estimate).map((part) => (
              <li key={part}>{part}</li>
            ))}
          </ul>
          <p>{words.consentCost(estimate.cost)}</p>
          {isKept && <p>{words.consentKeeps}</p>}
          <p>{words.consentNothing}</p>
        </>
      )}
    </Dialog>
  )
}
