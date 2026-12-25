import { CircleCheck, ListChecks, TriangleAlert } from 'lucide-react'
import { IconButton } from '../ui/IconButton.tsx'
import './tones.css'
import { checkText as text } from './text.ts'
import type { CheckState } from './useCheck.ts'

type Props = Omit<CheckState, 'busy'> & { isOpen: boolean; onToggle: () => void }

export function CheckButton({ warnings, failed, isOpen, onToggle }: Props) {
  const open = warnings?.filter(({ accepted, level }) => !accepted && level !== 'note')
  const amount = open?.length ?? 0
  return (
    <IconButton
      icon={amount ? TriangleAlert : open ? CircleCheck : ListChecks}
      label={text.check}
      words={text.checkWords(amount)}
      className={`icon-button with-words ${amount ? 'check-warn' : ''}`}
      aria-description={open ? text.count(amount) : failed ? text.notChecked : text.counting}
      aria-pressed={isOpen}
      onClick={onToggle}
    />
  )
}
